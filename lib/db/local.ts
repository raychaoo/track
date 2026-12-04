import fs from "node:fs";
import path from "node:path";
import { describeRoute } from "@/lib/geo/regions";
import { overviewPoints } from "@/lib/map/simplify";
import { encodePolyline } from "@/lib/map/polyline";
import { compactPreview } from "@/lib/map/preview";
import { encodeCells, gridCells } from "@/lib/geo/cells";
import { normalizePrivacyMeters } from "@/lib/privacy";
import { hrZoneSeconds } from "@/lib/data/insights";
import { computeSplitGroups } from "@/lib/data/splits";
import type { Activity, ActivitySummary, Photo, RouteBounds, TrackPoint } from "@/lib/types";
import type { ActivityStore, RouteCard, RouteHead } from "./store";

/**
 * 本地开发用的只读适配器：读 data/seed.json + data/local-activities.json。
 * 生产环境走 D1（见 d1.ts），所以这里允许用 node:fs。
 *
 * 本地文件里保留着完整点集（生产是放 R2 的），所以「派生字段」在读取时补一次：
 * 分段 / 区间 / 轮廓 / 网格都按导入时的同一套纯函数算，保证本地与线上口径一致。
 */
interface LocalRoute {
  points: TrackPoint[];
  bounds: RouteBounds | null;
  preview: string;
}

interface LocalActivity extends Omit<Activity, "route" | "hasPoints"> {
  route: LocalRoute;
}

let cache: LocalActivity[] | null = null;
let cacheStamp = "";

const SEED_FILE = path.join(process.cwd(), "data", "seed.json");
const LOCAL_FILE = path.join(process.cwd(), "data", "local-activities.json");
const PHOTOS_FILE = path.join(process.cwd(), "data", "local-photos.json");
/** 本地开发没有 D1 时，站长的可见性 / 隐私裁剪设置记录在这里 */
const PRIVACY_FILE = path.join(process.cwd(), "data", "local-privacy.json");

interface LocalPrivacyEntry {
  visible?: boolean;
  hideStartM?: number;
  hideEndM?: number;
  commentsEnabled?: boolean;
}
type LocalPrivacyMap = Record<string, boolean | LocalPrivacyEntry>;

/** 兼容旧的布尔写法（只存可见性），并补齐裁剪 / 评论开关字段 */
function privacyOf(
  activity: LocalActivity,
  overrides: LocalPrivacyMap
): {
  visible: boolean;
  hideStartM: number;
  hideEndM: number;
  commentsEnabled: boolean;
} {
  const raw = overrides[activity.slug];
  const entry: LocalPrivacyEntry =
    typeof raw === "boolean" ? { visible: raw } : (raw ?? {});
  return {
    visible: entry.visible ?? activity.visible !== false,
    hideStartM: normalizePrivacyMeters(entry.hideStartM ?? activity.hideStartM ?? 0),
    hideEndM: normalizePrivacyMeters(entry.hideEndM ?? activity.hideEndM ?? 0),
    // seed.json 里没有这一列：本地默认开启，线上读 D1 的 comments_enabled
    commentsEnabled: entry.commentsEnabled ?? activity.commentsEnabled !== false,
  };
}

function stampOf(file: string): string {
  try {
    return `${fs.statSync(file).mtimeMs}`;
  } catch {
    return "0";
  }
}

function load(): LocalActivity[] {
  // 本地导入 / 可见性切换都会写文件，用 mtime 做缓存键，改完刷新页面即可看到
  const stamp = `${stampOf(SEED_FILE)}:${stampOf(LOCAL_FILE)}:${stampOf(PHOTOS_FILE)}:${stampOf(
    PRIVACY_FILE
  )}`;
  if (cache && cacheStamp === stamp) return cache;

  const parsed = JSON.parse(fs.readFileSync(SEED_FILE, "utf8")) as { activities: LocalActivity[] };
  let local: LocalActivity[] = [];
  try {
    const stored = JSON.parse(fs.readFileSync(LOCAL_FILE, "utf8")) as {
      activities?: LocalActivity[];
    };
    local = Array.isArray(stored.activities) ? stored.activities : [];
  } catch {
    /* 还没本地导入过 */
  }

  let photoOverrides: Record<string, Photo[]> = {};
  try {
    const stored = JSON.parse(fs.readFileSync(PHOTOS_FILE, "utf8")) as Record<string, Photo[]>;
    if (stored && typeof stored === "object") photoOverrides = stored;
  } catch {
    /* 还没给 seed 活动补过图 */
  }

  let privacy: LocalPrivacyMap = {};
  try {
    const stored = JSON.parse(fs.readFileSync(PRIVACY_FILE, "utf8")) as LocalPrivacyMap;
    if (stored && typeof stored === "object") privacy = stored;
  } catch {
    /* 没有手动改过可见性 / 裁剪 */
  }

  cache = [...local, ...parsed.activities]
    .map((activity) => {
      const settings = privacyOf(activity, privacy);
      const extra = photoOverrides[activity.slug];
      if (!extra?.length) return { ...activity, ...settings };
      // 按 id 去重：seed 里已带的照片与本地覆盖表可能指向同一张，
      // 直接拼接会让详情页把同一张图渲染多次。
      const seen = new Set<string>();
      const photos = [...(activity.photos ?? []), ...extra].filter((photo) => {
        if (seen.has(photo.id)) return false;
        seen.add(photo.id);
        return true;
      });
      return { ...activity, ...settings, photos };
    })
    .map(derive)
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  // 数据变了，派生几何缓存一起重建
  geometry.clear();
  cacheStamp = stamp;
  return cache;
}

/**
 * 导入时才有的派生字段在本地补一次（生产读的就是导入时写好的列）。
 */
function derive(activity: LocalActivity): LocalActivity {
  if (activity.splits && activity.hrZoneSeconds) return activity;
  const points = activity.route.points ?? [];
  return {
    ...activity,
    splits: activity.splits ?? computeSplitGroups(points),
    hrZoneSeconds: activity.hrZoneSeconds ?? hrZoneSeconds(points, activity.durationSec),
  };
}

interface CardGeometry {
  outline: string;
  cells: string;
  preview: string;
}

/**
 * 列表页那三份紧凑几何在本地也按「导入时算好」的语义走：
 * 首次读取时算一次并挂在模块缓存里，mtime 变了整体重建。
 */
const geometry = new Map<string, CardGeometry>();

function geometryOf(activity: LocalActivity): CardGeometry {
  const hit = geometry.get(activity.slug);
  if (hit) return hit;
  const points = activity.route.points ?? [];
  const value: CardGeometry = {
    outline: encodePolyline(overviewPoints(points, 0.03, 300)),
    cells: encodeCells(gridCells(points)),
    preview: compactPreview(activity.route.preview ?? "", 160),
  };
  geometry.set(activity.slug, value);
  return value;
}

/** 本地记录 → 线上形状（点集被挪到 R2，这里只在内存里留一份） */
function toActivity(local: LocalActivity): Activity {
  const { route, ...rest } = local;
  return {
    ...rest,
    route: {
      bounds: route.bounds ?? null,
      preview: route.preview ?? "",
      outline: geometryOf(local).outline,
    },
    hasPoints: (route.points?.length ?? 0) > 1,
  };
}

function firstPoint(activity: LocalActivity): TrackPoint | undefined {
  return activity.route.points?.[0];
}

export function createLocalStore(): ActivityStore {
  // 生产环境读 D1 里导入时算好的列；只有本地开发会走这里，实时算一次无妨。
  // describeRoute 是异步的（城市边界数据按需加载），所以这里也跟着 await。
  const withRegion = async (activity: LocalActivity): Promise<LocalActivity> =>
    activity.region !== undefined
      ? activity
      : { ...activity, region: await describeRoute(activity.route.points ?? []) };

  return {
    async listSummaries(): Promise<ActivitySummary[]> {
      return Promise.all(
        load().map(async (activity) => {
          const { route, photos, splits, hrZoneSeconds, commentsEnabled, ...rest } =
            await withRegion(activity);
          void route;
          void splits;
          void hrZoneSeconds;
          // 评论开关只在详情页用，列表投影不带（避免每行多一个没用的布尔）
          void commentsEnabled;
          return {
            ...rest,
            preview: geometryOf(activity).preview,
            photoCount: photos.length,
          };
        })
      );
    },

    async getBySlug(slug: string): Promise<Activity | null> {
      const found = load().find((a) => a.slug === slug);
      return found ? toActivity(await withRegion(found)) : null;
    },

    async getPoints(slug: string): Promise<TrackPoint[] | null> {
      const found = load().find((a) => a.slug === slug);
      const points = found?.route.points;
      return points && points.length ? points : null;
    },

    async listCards(): Promise<RouteCard[]> {
      return Promise.all(
        load().map(async (a) => {
          const geo = geometryOf(a);
          return {
            slug: a.slug,
            sport: a.sport,
            title: a.title,
            startedAt: a.startedAt,
            distanceKm: a.distanceKm,
            durationSec: a.durationSec,
            pointCount: a.route.points?.length ?? 0,
            hrZoneSeconds: a.hrZoneSeconds ?? [],
            region: (await withRegion(a)).region ?? null,
            visible: a.visible !== false,
            hideStartM: a.hideStartM ?? 0,
            hideEndM: a.hideEndM ?? 0,
            outline: geo.outline,
            cells: geo.cells,
          };
        })
      );
    },

    async listHeads(): Promise<RouteHead[]> {
      return load().map((a) => {
        const first = firstPoint(a);
        return {
          slug: a.slug,
          sport: a.sport,
          title: a.title,
          startedAt: a.startedAt,
          distanceKm: a.distanceKm,
          durationSec: a.durationSec,
          avgHr: a.avgHr,
          startLat: first?.[0] ?? null,
          startLon: first?.[1] ?? null,
          routeGroup: null,
          visible: a.visible !== false,
          hideStartM: a.hideStartM ?? 0,
          hideEndM: a.hideEndM ?? 0,
        };
      });
    },

    async listGroup(): Promise<RouteHead[]> {
      // 本地开发没有归组数据，同路线列表为空
      return [];
    },
  };
}

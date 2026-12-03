import fs from "node:fs";
import path from "node:path";
import { describeRoute } from "@/lib/geo/regions";
import { overviewPoints } from "@/lib/map/simplify";
import { normalizePrivacyMeters } from "@/lib/privacy";
import type { Activity, ActivitySummary, Photo } from "@/lib/types";
import type { ActivityStore, RouteCard, RouteHead } from "./store";

/**
 * 本地开发用的只读适配器：直接读 data/seed.json。
 * 生产环境走 D1（见 d1.ts），所以这里允许用 node:fs。
 */
let cache: Activity[] | null = null;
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
}
type LocalPrivacyMap = Record<string, boolean | LocalPrivacyEntry>;

/** 兼容旧的布尔写法（只存可见性），并补齐裁剪字段 */
function privacyOf(
  activity: Activity,
  overrides: LocalPrivacyMap
): { visible: boolean; hideStartM: number; hideEndM: number } {
  const raw = overrides[activity.slug];
  const entry: LocalPrivacyEntry =
    typeof raw === "boolean" ? { visible: raw } : (raw ?? {});
  return {
    visible: entry.visible ?? activity.visible !== false,
    hideStartM: normalizePrivacyMeters(entry.hideStartM ?? activity.hideStartM ?? 0),
    hideEndM: normalizePrivacyMeters(entry.hideEndM ?? activity.hideEndM ?? 0),
  };
}

function stampOf(file: string): string {
  try {
    return `${fs.statSync(file).mtimeMs}`;
  } catch {
    return "0";
  }
}

function load(): Activity[] {
  // 本地导入 / 可见性切换都会写文件，用 mtime 做缓存键，改完刷新页面即可看到
  const stamp = `${stampOf(SEED_FILE)}:${stampOf(LOCAL_FILE)}:${stampOf(PHOTOS_FILE)}:${stampOf(PRIVACY_FILE)}`;
  if (cache && cacheStamp === stamp) return cache;

  const parsed = JSON.parse(fs.readFileSync(SEED_FILE, "utf8")) as { activities: Activity[] };
  let local: Activity[] = [];
  try {
    const stored = JSON.parse(fs.readFileSync(LOCAL_FILE, "utf8")) as { activities?: Activity[] };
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
      const extra = photoOverrides[activity.slug];
      const settings = privacyOf(activity, privacy);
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
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  cacheStamp = stamp;
  return cache;
}

export function createLocalStore(): ActivityStore {
  // 生产环境读 D1 里导入时算好的列；只有本地开发会走这里，实时算一次无妨
  const withRegion = (activity: Activity): Activity =>
    activity.region !== undefined
      ? activity
      : { ...activity, region: describeRoute(activity.route.points) };

  return {
    async listSummaries(): Promise<ActivitySummary[]> {
      return load().map((activity) => {
        const { route, photos, ...rest } = withRegion(activity);
        return { ...rest, preview: route.preview, photoCount: photos.length };
      });
    },

    async getBySlug(slug: string): Promise<Activity | null> {
      const found = load().find((a) => a.slug === slug);
      return found ? withRegion(found) : null;
    },

    async listRoutes() {
      return load().map((a) => ({
        slug: a.slug,
        sport: a.sport,
        title: a.title,
        startedAt: a.startedAt,
        distanceKm: a.distanceKm,
        durationSec: a.durationSec,
        visible: a.visible,
        hideStartM: a.hideStartM,
        hideEndM: a.hideEndM,
        points: a.route.points,
        bounds: a.route.bounds,
      }));
    },

    async listCards(): Promise<RouteCard[]> {
      return load().map((a) => ({
        slug: a.slug,
        sport: a.sport,
        title: a.title,
        startedAt: a.startedAt,
        distanceKm: a.distanceKm,
        durationSec: a.durationSec,
        pointCount: a.route.points.length,
        hrZoneSeconds: [],
        region: withRegion(a).region ?? null,
        visible: a.visible,
        hideStartM: a.hideStartM,
        hideEndM: a.hideEndM,
        points: overviewPoints(a.route.points),
      }));
    },

    async listHeads(): Promise<RouteHead[]> {
      return load().map((a) => {
        const first = a.route.points[0];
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
          visible: a.visible,
          hideStartM: a.hideStartM,
          hideEndM: a.hideEndM,
        };
      });
    },

    async listGroup(): Promise<RouteHead[]> {
      // 本地开发没有归组数据，同路线列表为空
      return [];
    },
  };
}

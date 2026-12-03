import fs from "node:fs";
import path from "node:path";
import { describeRoute } from "@/lib/geo/regions";
import { overviewPoints } from "@/lib/map/simplify";
import { encodePolyline } from "@/lib/map/polyline";
import { compactPreview } from "@/lib/map/preview";
import { encodeCells, gridCells } from "@/lib/geo/cells";
import { hrZoneSeconds } from "@/lib/data/insights";
import { computeSplitGroups } from "@/lib/data/splits";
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

function stampOf(file: string): string {
  try {
    return `${fs.statSync(file).mtimeMs}`;
  } catch {
    return "0";
  }
}

function load(): Activity[] {
  // 本地导入会写 local-activities.json，用 mtime 做缓存键，导入后刷新页面即可看到
  const stamp = `${stampOf(SEED_FILE)}:${stampOf(LOCAL_FILE)}:${stampOf(PHOTOS_FILE)}`;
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

  cache = [...local, ...parsed.activities]
    .map((activity) => {
      const extra = photoOverrides[activity.slug];
      if (!extra?.length) return activity;
      // 按 id 去重：seed 里已带的照片与本地覆盖表可能指向同一张，
      // 直接拼接会让详情页把同一张图渲染多次。
      const seen = new Set<string>();
      const photos = [...(activity.photos ?? []), ...extra].filter((photo) => {
        if (seen.has(photo.id)) return false;
        seen.add(photo.id);
        return true;
      });
      return { ...activity, photos };
    })
    .map(derive)
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  // 数据变了，派生几何缓存一起重建
  geometry.clear();
  cacheStamp = stamp;
  return cache;
}

/**
 * 本地开发专用：seed.json 只存轨迹点，分段 / 区间这些「导入时预计算」的字段
 * 在读取时补一次（生产走 D1，读的就是导入时写好的列）。
 */
function derive(activity: Activity): Activity {
  if (activity.splits && activity.hrZoneSeconds) return activity;
  const points = activity.route.points;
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

function geometryOf(activity: Activity): CardGeometry {
  const hit = geometry.get(activity.slug);
  if (hit) return hit;
  const points = activity.route.points;
  const value: CardGeometry = {
    outline: encodePolyline(overviewPoints(points, 0.03, 300)),
    cells: encodeCells(gridCells(points)),
    preview: compactPreview(activity.route.preview, 160),
  };
  geometry.set(activity.slug, value);
  return value;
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
        const { route, photos, splits, hrZoneSeconds, ...rest } = withRegion(activity);
        void splits;
        void hrZoneSeconds;
        return {
          ...rest,
          preview: geometryOf(activity).preview,
          photoCount: photos.length,
        };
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
        points: a.route.points,
        bounds: a.route.bounds,
      }));
    },

    async listCards(): Promise<RouteCard[]> {
      return load().map((a) => {
        const geo = geometryOf(a);
        return {
          slug: a.slug,
          sport: a.sport,
          title: a.title,
          startedAt: a.startedAt,
          distanceKm: a.distanceKm,
          durationSec: a.durationSec,
          pointCount: a.route.points.length,
          hrZoneSeconds: a.hrZoneSeconds ?? [],
          region: withRegion(a).region ?? null,
          outline: geo.outline,
          cells: geo.cells,
        };
      });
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
        };
      });
    },

    async listGroup(): Promise<RouteHead[]> {
      // 本地开发没有归组数据，同路线列表为空
      return [];
    },
  };
}

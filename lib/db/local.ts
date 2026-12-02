import fs from "node:fs";
import path from "node:path";
import type { Activity, ActivitySummary } from "@/lib/types";
import type { ActivityStore, RouteSummary } from "./store";

/**
 * 本地开发用的只读适配器：直接读 data/seed.json。
 * 生产环境走 D1（见 d1.ts），所以这里允许用 node:fs。
 */
let cache: Activity[] | null = null;

function load(): Activity[] {
  if (cache) return cache;
  const file = path.join(process.cwd(), "data", "seed.json");
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { activities: Activity[] };
  cache = parsed.activities;
  return cache;
}

export function createLocalStore(): ActivityStore {
  return {
    async listSummaries(): Promise<ActivitySummary[]> {
      return load().map(({ route, photos, ...rest }) => ({
        ...rest,
        preview: route.preview,
        photoCount: photos.length,
      }));
    },

    async getBySlug(slug: string): Promise<Activity | null> {
      return load().find((a) => a.slug === slug) ?? null;
    },

    async listRoutes(): Promise<RouteSummary[]> {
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
  };
}

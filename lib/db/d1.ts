import type { Activity, ActivitySummary } from "@/lib/types";
import { rowToActivity, rowToSummary, type ActivityRow, type PhotoRow } from "./map";
import type { ActivityStore, RouteSummary } from "./store";

/* 只声明用到的 D1 子集，免得为了运行时类型再拖一个 workers-types 依赖 */
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = unknown>(): Promise<{ results: T[] }>;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

const SUMMARY_COLUMNS = `id, slug, title, sport, started_at, location, distance_km,
  duration_sec, elapsed_sec, elevation_gain_m, max_altitude_m, avg_speed_kmh,
  max_speed_kmh, avg_hr, max_hr, calories, source, notes, preview,
  (SELECT COUNT(*) FROM activity_photos p WHERE p.activity_id = activities.id) AS photo_count`;

export function createD1Store(db: D1Database): ActivityStore {
  return {
    async listSummaries(): Promise<ActivitySummary[]> {
      const { results } = await db
        .prepare(
          `SELECT ${SUMMARY_COLUMNS} FROM activities ORDER BY started_at DESC`
        )
        .all<ActivityRow>();
      return results.map(rowToSummary);
    },

    async getBySlug(slug: string): Promise<Activity | null> {
      const row = await db
        .prepare(`SELECT * FROM activities WHERE slug = ?`)
        .bind(slug)
        .first<ActivityRow>();
      if (!row) return null;

      const { results: photos } = await db
        .prepare(
          `SELECT id, r2_key, caption, width, height, taken_at
             FROM activity_photos WHERE activity_id = ? ORDER BY sort, id`
        )
        .bind(row.id)
        .all<PhotoRow>();
      return rowToActivity(row, photos);
    },

    async listRoutes(): Promise<RouteSummary[]> {
      const { results } = await db
        .prepare(
          `SELECT slug, sport, title, started_at, distance_km, duration_sec, route_json, bounds_json
             FROM activities ORDER BY started_at DESC`
        )
        .all<{
          slug: string;
          sport: string;
          title: string;
          started_at: string;
          distance_km: number;
          duration_sec: number;
          route_json: string;
          bounds_json: string;
        }>();

      return results.map((r) => ({
        slug: r.slug,
        sport: r.sport,
        title: r.title,
        startedAt: r.started_at,
        distanceKm: r.distance_km,
        durationSec: r.duration_sec,
        points: safeParse(r.route_json, []),
        bounds: safeParse(r.bounds_json, {
          minLat: 0,
          minLon: 0,
          maxLat: 0,
          maxLon: 0,
        }),
      }));
    },
  };
}

function safeParse<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

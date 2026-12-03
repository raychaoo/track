import type { Activity, ActivitySummary, TrackPoint } from "@/lib/types";
import { rowToActivity, parseRegion, rowToSummary, type ActivityRow, type PhotoRow } from "./map";
import type { ActivityStore, RouteCard, RouteHead, RouteSummary } from "./store";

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
  max_speed_kmh, avg_hr, max_hr, calories, source, notes, preview, region_json,
  visible, hide_start_m, hide_end_m,
  (SELECT COUNT(*) FROM activity_photos p WHERE p.activity_id = activities.id) AS photo_count`;

interface CardRow {
  slug: string;
  sport: string;
  title: string;
  started_at: string;
  distance_km: number;
  duration_sec: number;
  point_count: number | null;
  hr_zones_json: string | null;
  region_json: string | null;
  overview_json: string | null;
  visible: number | null;
  hide_start_m: number | null;
  hide_end_m: number | null;
}

interface HeadRow {
  slug: string;
  sport: string;
  title: string;
  started_at: string;
  distance_km: number;
  duration_sec: number;
  avg_hr: number | null;
  start_lat: number | null;
  start_lon: number | null;
  route_group: string | null;
  visible: number | null;
  hide_start_m: number | null;
  hide_end_m: number | null;
}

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
          `SELECT slug, sport, title, started_at, distance_km, duration_sec, route_json, bounds_json,
                  visible, hide_start_m, hide_end_m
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
          visible: number | null;
          hide_start_m: number | null;
          hide_end_m: number | null;
        }>();

      return results.map((r) => ({
        slug: r.slug,
        sport: r.sport,
        title: r.title,
        startedAt: r.started_at,
        distanceKm: r.distance_km,
        durationSec: r.duration_sec,
        visible: r.visible !== 0,
        hideStartM: r.hide_start_m ?? 0,
        hideEndM: r.hide_end_m ?? 0,
        points: safeParse(r.route_json, [] as TrackPoint[]),
        bounds: safeParse(r.bounds_json, null),
      }));
    },

    /**
     * 列表页专用：只取导入时算好的抽稀几何与派生字段。
     * 不碰 route_json（那是 30 倍体积，解析本身也要 10~20ms CPU）。
     */
    async listCards(): Promise<RouteCard[]> {
      const { results } = await db
        .prepare(
          `SELECT slug, sport, title, started_at, distance_km, duration_sec,
                  point_count, region_json, overview_json, hr_zones_json,
                  visible, hide_start_m, hide_end_m
             FROM activities ORDER BY started_at DESC`
        )
        .all<CardRow>();

      return results.map((r) => ({
        slug: r.slug,
        sport: r.sport,
        title: r.title,
        startedAt: r.started_at,
        distanceKm: r.distance_km,
        durationSec: r.duration_sec,
        pointCount: r.point_count ?? 0,
        hrZoneSeconds: safeParse(r.hr_zones_json, [] as number[]),
        region: parseRegion(r.region_json),
        visible: r.visible !== 0,
        hideStartM: r.hide_start_m ?? 0,
        hideEndM: r.hide_end_m ?? 0,
        points: safeParse(r.overview_json, [] as TrackPoint[]),
      }));
    },

    async listHeads(): Promise<RouteHead[]> {
      const { results } = await db
        .prepare(
          `SELECT slug, sport, title, started_at, distance_km, duration_sec,
                  avg_hr, start_lat, start_lon, route_group,
                  visible, hide_start_m, hide_end_m
             FROM activities ORDER BY started_at DESC`
        )
        .all<HeadRow>();

      return results.map((r) => ({
        slug: r.slug,
        sport: r.sport as RouteHead["sport"],
        title: r.title,
        startedAt: r.started_at,
        distanceKm: r.distance_km,
        durationSec: r.duration_sec,
        avgHr: r.avg_hr,
        startLat: r.start_lat,
        startLon: r.start_lon,
        routeGroup: r.route_group ?? null,
        visible: r.visible !== 0,
        hideStartM: r.hide_start_m ?? 0,
        hideEndM: r.hide_end_m ?? 0,
      }));
    },
    async listGroup(group: string): Promise<RouteHead[]> {
      const { results } = await db
        .prepare(
          `SELECT slug, sport, title, started_at, distance_km, duration_sec,
                  avg_hr, start_lat, start_lon, route_group,
                  visible, hide_start_m, hide_end_m
             FROM activities WHERE route_group = ? ORDER BY started_at DESC`
        )
        .bind(group)
        .all<HeadRow>();

      return results.map((r) => ({
        slug: r.slug,
        sport: r.sport as RouteHead["sport"],
        title: r.title,
        startedAt: r.started_at,
        distanceKm: r.distance_km,
        durationSec: r.duration_sec,
        avgHr: r.avg_hr,
        startLat: r.start_lat,
        startLon: r.start_lon,
        routeGroup: r.route_group ?? null,
        visible: r.visible !== 0,
        hideStartM: r.hide_start_m ?? 0,
        hideEndM: r.hide_end_m ?? 0,
      }));
    },
  };
}

function safeParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return (Array.isArray(parsed) ? parsed : fallback) as T;
  } catch {
    return fallback;
  }
}

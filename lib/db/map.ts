import type {
  Activity,
  ActivitySummary,
  RouteBounds,
  TrackPoint,
} from "@/lib/types";

export interface ActivityRow {
  id: string;
  slug: string;
  title: string;
  sport: string;
  started_at: string;
  location: string | null;
  distance_km: number;
  duration_sec: number;
  elapsed_sec: number | null;
  elevation_gain_m: number | null;
  max_altitude_m: number | null;
  avg_speed_kmh: number | null;
  max_speed_kmh: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  calories: number | null;
  source: string;
  notes: string | null;
  route_json: string;
  bounds_json: string;
  preview: string;
}

export function rowToSummary(row: ActivityRow): ActivitySummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    sport: (row.sport as ActivitySummary["sport"]) ?? "other",
    startedAt: row.started_at,
    location: row.location,
    distanceKm: row.distance_km,
    durationSec: row.duration_sec,
    elapsedSec: row.elapsed_sec,
    elevationGainM: row.elevation_gain_m,
    maxAltitudeM: row.max_altitude_m,
    avgSpeedKmh: row.avg_speed_kmh,
    maxSpeedKmh: row.max_speed_kmh,
    avgHr: row.avg_hr,
    maxHr: row.max_hr,
    calories: row.calories,
    source: row.source,
    notes: row.notes,
    weather: null,
    preview: row.preview,
    photoCount: 0,
  };
}

export function rowToActivity(row: ActivityRow): Activity {
  let points: TrackPoint[] = [];
  let bounds: RouteBounds = { minLat: 0, minLon: 0, maxLat: 0, maxLon: 0 };
  try {
    points = JSON.parse(row.route_json) as TrackPoint[];
    bounds = JSON.parse(row.bounds_json) as RouteBounds;
  } catch {
    /* 轨迹坏了也不该让详情页 500，降级成空路线 */
  }
  return {
    ...rowToSummary(row),
    route: { points, bounds, preview: row.preview },
    photos: [],
  };
}

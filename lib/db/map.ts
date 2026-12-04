import type {
  Activity,
  ActivitySummary,
  Photo,
  RouteBounds,
  TrackPoint,
} from "@/lib/types";
import { decodeSplits, type EncodedSplits } from "@/lib/data/splits";

export interface ActivityRow {
  id: string;
  slug: string;
  title: string;
  sport: string;
  started_at: string;
  ended_at?: string | null;
  location: string | null;
  distance_km: number;
  duration_sec: number;
  elapsed_sec: number | null;
  elevation_gain_m: number | null;
  descent_m?: number | null;
  max_altitude_m: number | null;
  min_altitude_m?: number | null;
  avg_speed_kmh: number | null;
  max_speed_kmh: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  avg_temp_c?: number | null;
  min_temp_c?: number | null;
  max_temp_c?: number | null;
  avg_cadence?: number | null;
  max_cadence?: number | null;
  avg_power?: number | null;
  max_power?: number | null;
  gpx_creator?: string | null;
  gpx_name?: string | null;
  gpx_type?: string | null;
  calories: number | null;
  source: string;
  notes: string | null;
  bounds_json: string;
  preview: string;
  /** 地图轮廓（polyline），海报在访客视角下要按隐私裁剪重画 */
  outline?: string | null;
  region_json?: string | null;
  route_group?: string | null;
  /** 全量点在 R2 的 key；为空表示没留存（室内活动 / 老数据） */
  points_key?: string | null;
  /** 0 = 站长已隐藏，不进入统计也不对访客展示 */
  visible?: number | null;
  /** 访客视角起 / 终点裁剪距离（米） */
  hide_start_m?: number | null;
  hide_end_m?: number | null;
  /** 0 = 这条活动关闭评论（全站总开关在 settings 表里） */
  comments_enabled?: number | null;
  /** 导入时预计算的分段（紧凑数组）与心率区间秒数 */
  splits_json?: string | null;
  hr_zones_json?: string | null;
  /** 列表查询用子查询带出来的图片数量 */
  photo_count?: number;
}

export interface PhotoRow {
  id: string;
  r2_key: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  taken_at: string | null;
}

export function parseRegion(raw: string | null | undefined): ActivitySummary["region"] {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ActivitySummary["region"];
  } catch {
    return null;
  }
}

export function rowToSummary(row: ActivityRow): ActivitySummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    sport: (row.sport as ActivitySummary["sport"]) ?? "other",
    startedAt: row.started_at,
    endedAt: row.ended_at ?? null,
    location: row.location,
    distanceKm: row.distance_km,
    durationSec: row.duration_sec,
    elapsedSec: row.elapsed_sec,
    elevationGainM: row.elevation_gain_m,
    descentM: row.descent_m ?? null,
    maxAltitudeM: row.max_altitude_m,
    minAltitudeM: row.min_altitude_m ?? null,
    avgSpeedKmh: row.avg_speed_kmh,
    maxSpeedKmh: row.max_speed_kmh,
    avgHr: row.avg_hr,
    maxHr: row.max_hr,
    avgTempC: row.avg_temp_c ?? null,
    minTempC: row.min_temp_c ?? null,
    maxTempC: row.max_temp_c ?? null,
    avgCadence: row.avg_cadence ?? null,
    maxCadence: row.max_cadence ?? null,
    avgPower: row.avg_power ?? null,
    maxPower: row.max_power ?? null,
    gpxCreator: row.gpx_creator ?? null,
    gpxName: row.gpx_name ?? null,
    gpxType: row.gpx_type ?? null,
    calories: row.calories,
    source: row.source,
    notes: row.notes,
    weather: null,
    region: parseRegion(row.region_json),
    routeGroup: row.route_group ?? null,
    visible: row.visible !== 0,
    hideStartM: row.hide_start_m ?? 0,
    hideEndM: row.hide_end_m ?? 0,
    preview: row.preview,
    photoCount: row.photo_count ?? 0,
  };
}

export function rowToActivity(row: ActivityRow, photoRows: PhotoRow[] = []): Activity {
  const photos: Photo[] = photoRows.map((p) => ({
    id: p.id,
    key: p.r2_key,
    caption: p.caption,
    width: p.width,
    height: p.height,
    takenAt: p.taken_at,
  }));
  return {
    ...rowToSummary(row),
    // 详情页不再携带点集：几何在浏览器里按 points_key 从 R2 取
    route: {
      bounds: parseBounds(row.bounds_json),
      preview: row.preview,
      outline: row.outline ?? "",
    },
    hasPoints: Boolean(row.points_key),
    // 评论开关只在详情页用，列表投影里不带
    commentsEnabled: row.comments_enabled !== 0,
    // 分段 / 区间都是导入时算好的，这里只解码，不再逐点遍历
    splits: decodeSplits(parseSplits(row.splits_json)),
    hrZoneSeconds: parseSeconds(row.hr_zones_json),
    photos,
  };
}

/** 室内活动没有轨迹点，边界一律视为无，避免地图缩放到 0,0 */
export function parseBounds(raw: string | null | undefined): RouteBounds | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as RouteBounds | null;
    if (!parsed || typeof parsed.minLat !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseSplits(raw: string | null | undefined): EncodedSplits | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as EncodedSplits;
  } catch {
    return null;
  }
}

/** 心率区间秒数：只能是 5 个有限非负数，脏数据直接当没有 */
export function parseSeconds(raw: string | null | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 5) return [];
    return parsed.map((value) => (typeof value === "number" && Number.isFinite(value) ? value : 0));
  } catch {
    return [];
  }
}

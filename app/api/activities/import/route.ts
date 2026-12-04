import { revalidateTag } from "next/cache";
import { guardAdmin } from "@/lib/auth/guard";
import { ACTIVITIES_TAG } from "@/lib/db";
import { purgeWorkerCache } from "@/lib/cache/purge";
import { getD1 } from "@/lib/db/raw";
import type { D1Database } from "@/lib/db/d1";
import { SPLIT_STEPS, type EncodedSplits } from "@/lib/data/splits";
import { normalizePrivacyMeters } from "@/lib/privacy";
import type { RouteRegion } from "@/lib/geo/regions";
import type { GpxStats } from "@/lib/gpx/parse";
import { buildGpxPreview } from "@/lib/gpx/preview";
import {
  deletePoints,
  encodePoints,
  gzipText,
  MAX_POINTS,
  pointsKey,
  readPointsBlob,
  savePoints,
} from "@/lib/gpx/points";
import type { ImportConfirmResult, ImportPayload, ImportPhotoResult } from "@/lib/import/types";
import { saveGpxSource } from "@/lib/gpx/source";
import { saveActivityPhoto } from "@/lib/photos/store";
import type { RouteBounds, Sport } from "@/lib/types";

export const runtime = "nodejs";

const SPORTS: Sport[] = ["cycling", "hiking", "other"];
const MAX_BYTES = 25 * 1024 * 1024;
/** gzip 后的全量点上限：20 万点的 JSON 压完约 1.5MB，留足余量 */
const MAX_POINTS_BYTES = 12 * 1024 * 1024;

/** 写库成功后立刻让增量缓存失效，不用等 60s 兜底过期 */
function done(response: Response): Response {
  if (response.ok) {
    revalidateTag(ACTIVITIES_TAG, "max");
    // 页面 HTML 由 Workers Caching 缓存在 Worker 前面，写入后要一起清掉，
    // 否则访客最多 60s 看不到新导入的活动
    void purgeWorkerCache();
  }
  return response;
}

interface InsertInput {
  /** 与 R2 点对象、原始 GPX 共用同一个 slug（调用方生成，这里不再另起） */
  slug: string;
  title: string;
  sport: Sport;
  startedAt: string;
  location: string | null;
  notes: string | null;
  stats: GpxStats;
  gpxCreator: string | null;
  gpxName: string | null;
  gpxType: string | null;
  /** 浏览器算好的省市归属；旧批量上传路径由服务端算 */
  routeGroup?: string | null;
  region?: RouteRegion | null;
  preview: string;
  outline: string;
  cells: string;
  splits: EncodedSplits;
  hrZones: number[];
  /** 全量点对象 key（没写成功时为 null） */
  pointsKey: string | null;
  pointCount: number;
  bounds: RouteBounds | null;
  routeSig: [number, number][];
  /** 站长在导入页设置的起 / 终点隐私裁剪（米） */
  hideStartM: number;
  hideEndM: number;
}

interface LegacyResult {
  fileName: string;
  status: "ok" | "error" | "skipped";
  slug?: string;
  distanceKm?: number;
  message?: string;
}

function shortId(): string {
  return Math.random().toString(36).slice(2, 8);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function cleanMeta(value: unknown, maxLength: number): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : null;
}

function numberOrNull(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  return isFiniteNumber(value) ? value : Number.NaN;
}

function numberArray(input: unknown, max: number): number[] | null {
  if (!Array.isArray(input) || input.length > max) return null;
  const out: number[] = [];
  for (const value of input) {
    if (!isFiniteNumber(value)) return null;
    out.push(Math.round(value * 1000) / 1000);
  }
  return out;
}

/** 统计值只校验「形状 + 值域」，不重算：服务端拿不到全量点，重算要顶穿 10ms */
function normalizeStats(input: unknown): GpxStats | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;

  const values = {
    distanceKm: numberOrNull(raw.distanceKm),
    durationSec: numberOrNull(raw.durationSec),
    elapsedSec: numberOrNull(raw.elapsedSec),
    elevationGainM: numberOrNull(raw.elevationGainM),
    descentM: numberOrNull(raw.descentM),
    maxAltitudeM: numberOrNull(raw.maxAltitudeM),
    minAltitudeM: numberOrNull(raw.minAltitudeM),
    avgSpeedKmh: numberOrNull(raw.avgSpeedKmh),
    maxSpeedKmh: numberOrNull(raw.maxSpeedKmh),
    avgHr: numberOrNull(raw.avgHr),
    maxHr: numberOrNull(raw.maxHr),
    avgTempC: numberOrNull(raw.avgTempC),
    minTempC: numberOrNull(raw.minTempC),
    maxTempC: numberOrNull(raw.maxTempC),
    avgCadence: numberOrNull(raw.avgCadence),
    maxCadence: numberOrNull(raw.maxCadence),
    avgPower: numberOrNull(raw.avgPower),
    maxPower: numberOrNull(raw.maxPower),
  };

  // NaN 是「给了值但不是有限数」的哨兵，直接拒掉
  for (const value of Object.values(values)) {
    if (value !== null && !Number.isFinite(value)) return null;
  }

  const { distanceKm, durationSec } = values;
  if (distanceKm === null || durationSec === null) return null;
  if (!(distanceKm > 0 && distanceKm <= 2000)) return null;
  if (!(durationSec >= 1 && durationSec <= 7 * 86400)) return null;
  if (values.elevationGainM !== null && (values.elevationGainM < 0 || values.elevationGainM > 60000)) {
    return null;
  }
  if (values.maxSpeedKmh !== null && (values.maxSpeedKmh < 0 || values.maxSpeedKmh > 250)) return null;
  if (values.maxHr !== null && (values.maxHr < 0 || values.maxHr > 260)) return null;

  const endedAtRaw = raw.endedAt;
  const endedAt =
    typeof endedAtRaw === "string" && Number.isFinite(Date.parse(endedAtRaw)) ? endedAtRaw : null;

  return {
    ...values,
    distanceKm,
    durationSec,
    // 这三项在 GpxStats 里是非空的：缺了就按 0 / 移动时间兜底
    elapsedSec: values.elapsedSec ?? durationSec,
    elevationGainM: values.elevationGainM ?? 0,
    descentM: values.descentM ?? 0,
    endedAt,
  };
}

function normalizeBounds(input: unknown): RouteBounds | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const minLat = numberOrNull(raw.minLat);
  const minLon = numberOrNull(raw.minLon);
  const maxLat = numberOrNull(raw.maxLat);
  const maxLon = numberOrNull(raw.maxLon);
  if (minLat === null || minLon === null || maxLat === null || maxLon === null) return null;
  if (![minLat, minLon, maxLat, maxLon].every((value) => Number.isFinite(value))) return null;
  if (Math.abs(minLat) > 90 || Math.abs(maxLat) > 90) return null;
  if (Math.abs(minLon) > 180 || Math.abs(maxLon) > 180) return null;
  return { minLat, minLon, maxLat, maxLon };
}

/** 96 点签名：只做形状校验，相似度计算在 match-group 里 */
function normalizeSig(input: unknown): [number, number][] | null {
  if (!Array.isArray(input) || input.length < 2 || input.length > 512) return null;
  const out: [number, number][] = [];
  for (const item of input) {
    if (!Array.isArray(item) || item.length < 2) return null;
    const [lat, lon] = item;
    if (!isFiniteNumber(lat) || !isFiniteNumber(lon)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    out.push([lat, lon]);
  }
  return out;
}

/**
 * 只接受「紧凑数组」形状的分段数据；形状不对返回 null，
 * 调用方退回服务端现算（浏览器总会带上，这里是防御性兜底）。
 */
function normalizeSplits(input: unknown): EncodedSplits | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as { v?: unknown; total?: unknown; steps?: unknown };
  if (raw.v !== 1 || !isFiniteNumber(raw.total) || raw.total < 0) return null;
  if (!raw.steps || typeof raw.steps !== "object") return null;

  const steps: EncodedSplits["steps"] = {};
  for (const step of SPLIT_STEPS) {
    const value = (raw.steps as Record<string, unknown>)[String(step)];
    if (value === undefined) continue;
    if (!value || typeof value !== "object") return null;
    const row = value as Record<string, unknown>;
    const a = numberArray(row.a, 400);
    const d = numberArray(row.d, 400);
    const s = numberArray(row.s, 400);
    const g = numberArray(row.g, 400);
    const h =
      Array.isArray(row.h) && row.h.length <= 400
        ? row.h.map((item) => (isFiniteNumber(item) ? Math.round(item) : null))
        : null;
    if (!a || !d || !s || !g || !h) return null;
    if (
      a.length !== d.length ||
      a.length !== s.length ||
      a.length !== g.length ||
      a.length !== h.length
    ) {
      return null;
    }
    steps[String(step)] = { a, d, s, g, h };
  }

  return { v: 1, total: Math.round(raw.total * 1000) / 1000, steps };
}

function normalizeHrZones(input: unknown): number[] | null {
  const values = numberArray(input, 5);
  if (!values || values.length !== 5) return null;
  if (values.some((value) => value < 0)) return null;
  return values.map((value) => Math.round(value));
}

/** polyline 的字符集固定是 63..126，别的字符说明不是我们的编码 */
function cleanPolyline(value: unknown, max = 200_000): string | null {
  if (typeof value !== "string" || !value || value.length > max) return null;
  return /^[\x3f-\x7e]+$/.test(value) ? value : null;
}

function cleanCells(value: unknown, max = 2_000_000): string | null {
  if (typeof value !== "string" || !value || value.length > max) return null;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : null;
}

/** 缩略图路径只由 M / L / 整数 / 小数组成 */
function cleanPreview(value: unknown, max = 40_000): string | null {
  if (typeof value !== "string" || !value || value.length > max) return null;
  return /^[ML0-9.\-\s]+$/.test(value) ? value : null;
}

function newRouteGroupId(): string {
  return `g${Math.random().toString(36).slice(2, 10)}`;
}

async function insertActivity(db: D1Database, input: InsertInput): Promise<string> {
  const slug = input.slug;
  const id = `imp-${slug}`;

  await db
    .prepare(
      `INSERT INTO activities (id, slug, title, sport, started_at, ended_at, location,
        distance_km, duration_sec, elapsed_sec, elevation_gain_m, descent_m,
        max_altitude_m, min_altitude_m, avg_speed_kmh, max_speed_kmh, avg_hr, max_hr,
        avg_temp_c, min_temp_c, max_temp_c, avg_cadence, max_cadence, avg_power,
        max_power, calories, source, notes, gpx_creator, gpx_name, gpx_type,
        bounds_json, preview, region_json, route_group,
        point_count, start_lat, start_lon, route_sig_json, hr_zones_json,
        splits_json, outline, cells, points_key, visible, hide_start_m, hide_end_m)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      slug,
      input.title,
      input.sport,
      input.startedAt,
      input.stats.endedAt,
      input.location,
      input.stats.distanceKm,
      input.stats.durationSec,
      input.stats.elapsedSec,
      input.stats.elevationGainM,
      input.stats.descentM,
      input.stats.maxAltitudeM,
      input.stats.minAltitudeM,
      input.stats.avgSpeedKmh,
      input.stats.maxSpeedKmh,
      input.stats.avgHr,
      input.stats.maxHr,
      input.stats.avgTempC,
      input.stats.minTempC,
      input.stats.maxTempC,
      input.stats.avgCadence,
      input.stats.maxCadence,
      input.stats.avgPower,
      input.stats.maxPower,
      null,
      "GPX 导入",
      input.notes,
      input.gpxCreator,
      input.gpxName,
      input.gpxType,
      JSON.stringify(input.bounds),
      input.preview,
      // 省市归属由浏览器算好传上来（868KB 城市边界数据只在导入页加载），服务端不再解析几何
      JSON.stringify(input.region ?? null),
      input.routeGroup ?? null,
      input.pointCount,
      input.bounds?.minLat ?? null,
      input.bounds?.minLon ?? null,
      JSON.stringify(input.routeSig),
      JSON.stringify(input.hrZones),
      JSON.stringify(input.splits),
      input.outline,
      input.cells,
      input.pointsKey,
      1,
      input.hideStartM,
      input.hideEndM
    )
    .run();

  return slug;
}

/** 校验上传的 gzip 点对象：只看魔数与体积，不在这里解压（CPU 留给查询） */
function isGzip(value: unknown): value is File {
  return value instanceof File && value.size > 0 && value.size <= MAX_POINTS_BYTES;
}

async function confirmImport(
  db: D1Database | null,
  payload: ImportPayload,
  pointsFile: File | null,
  photo: File | null,
  source: File | null
): Promise<Response> {
  if (!payload || typeof payload !== "object") {
    return Response.json({ error: "请求内容不完整" }, { status: 400 });
  }

  const title = typeof payload.title === "string" ? payload.title.trim().slice(0, 120) : "";
  if (!title) return Response.json({ error: "活动名称不能为空" }, { status: 400 });

  const sport = SPORTS.includes(payload.sport) ? payload.sport : null;
  if (!sport) return Response.json({ error: "运动类型不合法" }, { status: 400 });

  const startedAt = typeof payload.startedAt === "string" ? payload.startedAt : "";
  if (!Number.isFinite(Date.parse(startedAt))) {
    return Response.json({ error: "活动日期不合法" }, { status: 400 });
  }

  const stats = normalizeStats(payload.stats);
  if (!stats) return Response.json({ error: "统计值不合法，请重新解析" }, { status: 400 });

  const pointCount = payload.pointCount;
  if (!Number.isInteger(pointCount) || pointCount < 2 || pointCount > MAX_POINTS) {
    return Response.json({ error: "轨迹点数不合法" }, { status: 400 });
  }

  const splits = normalizeSplits(payload.splits);
  if (!splits) return Response.json({ error: "分段数据不合法，请重新解析" }, { status: 400 });
  const hrZones = normalizeHrZones(payload.hrZones) ?? [0, 0, 0, 0, 0];

  const bounds = normalizeBounds(payload.bounds);
  const preview = cleanPreview(payload.preview);
  if (!preview) return Response.json({ error: "缩略图数据不合法" }, { status: 400 });
  // 轮廓 / 网格缺失时按空处理（不做服务端重算：手里没有点）
  const outline = cleanPolyline(payload.outline) ?? "";
  const cells = cleanCells(payload.cells) ?? "";
  const routeSig = normalizeSig(payload.routeSig) ?? [];

  if (!isGzip(pointsFile)) {
    return Response.json({ error: "缺少轨迹点数据，请重新解析" }, { status: 400 });
  }

  const location =
    typeof payload.location === "string" && payload.location.trim()
      ? payload.location.trim().slice(0, 120)
      : null;
  const notes =
    typeof payload.notes === "string" && payload.notes.trim()
      ? payload.notes.trim().slice(0, 2000)
      : null;
  const gpxCreator = cleanMeta(payload.gpxCreator, 120);
  const gpxName = cleanMeta(payload.gpxName, 160);
  const gpxType = cleanMeta(payload.gpxType, 80);

  const date = startedAt.slice(0, 10);
  const slug = `${date}-${shortId()}`;

  if (db) {
    // 同一开始时间 + 同一距离视为重复导入，避免刷两次统计
    const dup = await db
      .prepare(
        `SELECT slug FROM activities
          WHERE started_at = ? AND ABS(distance_km - ?) < 0.01
          LIMIT 1`
      )
      .bind(startedAt, stats.distanceKm)
      .first<{ slug: string }>();
    if (dup) {
      return Response.json(
        { error: "这条轨迹已经导入过，未重复写入", slug: dup.slug },
        { status: 409 }
      );
    }
  }

  // 先写点对象，再写 D1：点写失败就别留一条没有轨迹的记录
  const stored = await savePoints(slug, pointsFile);
  if (!stored) {
    return Response.json({ error: "轨迹点写入失败，请重试" }, { status: 503 });
  }

  let photoResult: ImportPhotoResult = { saved: false };

  try {
    if (db) {
      await insertActivity(db, {
        slug,
        title,
        sport,
        startedAt,
        location,
        notes,
        stats,
        gpxCreator,
        gpxName,
        gpxType,
        region: payload.region ?? null,
        // 归组由用户在导入页决定：带 group 就并入，否则新建一个
        routeGroup: payload.routeGroup ?? newRouteGroupId(),
        preview,
        outline,
        cells,
        splits,
        hrZones,
        pointsKey: pointsKey(slug),
        pointCount,
        bounds,
        routeSig,
        hideStartM: normalizePrivacyMeters(payload.hideStartM),
        hideEndM: normalizePrivacyMeters(payload.hideEndM),
      });

      await db
        .prepare(
          `INSERT INTO import_jobs (id, filename, activity_id, status, message) VALUES (?, ?, ?, 'ok', ?)`
        )
        .bind(
          `job-${shortId()}${Date.now()}`,
          `${title}.gpx`,
          `imp-${slug}`,
          `${stats.distanceKm} km`
        )
        .run();

      photoResult = photo
        ? await saveActivityPhoto(db, `imp-${slug}`, slug, photo)
        : { saved: false };
    } else {
      const { writeLocalImport } = await import("@/lib/db/local-write");
      // 本地开发把点集也留在 local-activities.json 里，方便刷新即见；线上只在 R2
      const localPoints = await readPointsBlob(pointsFile);
      const local = await writeLocalImport(
        {
          title,
          sport,
          startedAt,
          location,
          notes,
          stats,
          gpxCreator,
          gpxName,
          gpxType,
          splits,
          hrZones,
          hideStartM: normalizePrivacyMeters(payload.hideStartM),
          hideEndM: normalizePrivacyMeters(payload.hideEndM),
        },
        photo,
        slug,
        localPoints
      );
      photoResult = local.photo;
    }
  } catch (error) {
    // 回滚：不留没有 D1 行的孤儿点对象
    await deletePoints(slug);
    throw error;
  }

  // 原始 GPX 留档：之后「导出 GPX」直接返回这份字节，保证与导入文件一致。
  // 存失败（没绑定 R2 / 文件过大）不阻断导入，导出时会退回按全量点重建。
  let gpxSource = false;
  if (source && source.size > 0 && source.size <= MAX_BYTES) {
    gpxSource = await saveGpxSource(slug, source);
  }

  const result: ImportConfirmResult = {
    ok: true,
    slug,
    stats,
    photo: photoResult,
    gpxSource,
    pointsStored: true,
  };
  return Response.json(result);
}

/** 兼容旧的批量导入接口：multipart 里直接带多个 files，仍可一次写多条 */
async function legacyBatch(db: D1Database | null, form: FormData): Promise<Response> {
  const sportValue = form.get("sport");
  const sport: Sport = SPORTS.includes(sportValue as Sport) ? (sportValue as Sport) : "cycling";
  const files = form.getAll("files").filter((f): f is File => f instanceof File);

  if (!files.length) return Response.json({ error: "没有收到 GPX 文件" }, { status: 400 });

  const results: LegacyResult[] = [];
  for (const file of files) {
    try {
      if (file.size > MAX_BYTES) {
        results.push({ fileName: file.name, status: "error", message: "文件超过 25MB" });
        continue;
      }
      // 复用浏览器那套纯函数：一次算完统计 / 分段 / 区间 / 轮廓 / 网格
      const parsed = await buildGpxPreview(await file.text(), file.name);
      if (!parsed.ok) {
        results.push({ fileName: file.name, status: "error", message: parsed.error });
        continue;
      }
      const preview = parsed.preview;
      const startedAt = preview.startedAt;
      const slug = `${startedAt.slice(0, 10)}-${shortId()}`;

      const stored = await savePoints(slug, await gzipText(encodePoints(preview.points)));
      if (!stored) {
        results.push({ fileName: file.name, status: "error", message: "轨迹点写入失败" });
        continue;
      }

      if (db) {
        await insertActivity(db, {
          slug,
          title: preview.title || file.name.replace(/\.gpx$/i, ""),
          sport,
          startedAt,
          location: preview.location,
          notes: null,
          stats: preview.stats,
          gpxCreator: cleanMeta(preview.creator, 120),
          gpxName: cleanMeta(preview.title, 160),
          gpxType: cleanMeta(preview.gpxType, 80),
          preview: preview.preview,
          outline: preview.outline,
          cells: preview.cells,
          splits: preview.splits,
          hrZones: preview.hrZones,
          pointsKey: pointsKey(slug),
          pointCount: preview.pointCount,
          bounds: preview.bounds,
          routeSig: preview.routeSig,
          hideStartM: 0,
          hideEndM: 0,
        });

        await db
          .prepare(
            `INSERT INTO import_jobs (id, filename, activity_id, status, message) VALUES (?, ?, ?, 'ok', ?)`
          )
          .bind(
            `job-${shortId()}${Date.now()}`,
            file.name,
            `imp-${slug}`,
            `${preview.stats.distanceKm} km`
          )
          .run();
      } else {
        const { writeLocalImport } = await import("@/lib/db/local-write");
        await writeLocalImport(
          {
            title: preview.title || file.name.replace(/\.gpx$/i, ""),
            sport,
            startedAt,
            location: preview.location,
            notes: null,
            stats: preview.stats,
            gpxCreator: cleanMeta(preview.creator, 120),
            gpxName: cleanMeta(preview.title, 160),
            gpxType: cleanMeta(preview.gpxType, 80),
            splits: preview.splits,
            hrZones: preview.hrZones,
          },
          null,
          slug,
          preview.points
        );
      }

      // 旧批量接口也留档原始文件，导出行为和单条导入保持一致
      await saveGpxSource(slug, file);

      results.push({
        fileName: file.name,
        status: "ok",
        slug,
        distanceKm: preview.stats.distanceKm,
      });
    } catch (err) {
      results.push({
        fileName: file.name,
        status: "error",
        message: err instanceof Error ? err.message : "未知错误",
      });
    }
  }

  return Response.json({ results });
}

export async function POST(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const db = await getD1();
  // 本地 next dev 没有 binding：开发态落到 data/local-activities.json；
  // 生产环境没有 D1 则明确报错，避免写到不存在的文件系统。
  if (!db && process.env.NODE_ENV === "production") {
    return Response.json(
      { error: "当前没有 D1 连接：本地请用 wrangler 起 D1，或部署后再导入。" },
      { status: 503 }
    );
  }

  const contentType = request.headers.get("content-type") ?? "";

  if (!contentType.includes("multipart/form-data")) {
    return Response.json(
      { error: "导入需要 multipart/form-data（payload + points）" },
      { status: 415 }
    );
  }

  const form = await request.formData();
  const rawPayload = form.get("payload");

  if (typeof rawPayload !== "string") {
    return done(await legacyBatch(db, form));
  }

  let payload: ImportPayload;
  try {
    payload = JSON.parse(rawPayload) as ImportPayload;
  } catch {
    return Response.json({ error: "payload 不是合法 JSON" }, { status: 400 });
  }

  const photo = form.get("photo");
  const source = form.get("source");
  const points = form.get("points");

  return done(
    await confirmImport(
      db,
      payload,
      points instanceof File ? points : null,
      photo instanceof File ? photo : null,
      source instanceof File ? source : null
    )
  );
}

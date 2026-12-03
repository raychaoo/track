import { revalidateTag } from "next/cache";
import { guardAdmin } from "@/lib/auth/guard";
import { ACTIVITIES_TAG } from "@/lib/db";
import { getD1 } from "@/lib/db/raw";
import type { D1Database } from "@/lib/db/d1";
import { resolveLocation } from "@/lib/geo/regions";
import { resampleTrack } from "@/lib/geo/similarity";
import { encodeCells, gridCells } from "@/lib/geo/cells";
import { encodePolyline } from "@/lib/map/polyline";
import { compactPreview } from "@/lib/map/preview";
import { overviewPoints } from "@/lib/map/simplify";
import { hrZoneSeconds } from "@/lib/data/insights";
import { encodeSplits, SPLIT_STEPS, type EncodedSplits } from "@/lib/data/splits";
import type { RouteRegion } from "@/lib/geo/regions";
import {
  boundsOf,
  decimateWithin,
  parseGpx,
  previewPath,
  summarize,
  type GpxStats,
} from "@/lib/gpx/parse";
import type { ImportConfirmResult, ImportPayload, ImportPhotoResult } from "@/lib/import/types";
import { saveGpxSource } from "@/lib/gpx/source";
import { saveActivityPhoto } from "@/lib/photos/store";
import type { Sport, TrackPoint } from "@/lib/types";

export const runtime = "nodejs";

const SPORTS: Sport[] = ["cycling", "hiking", "other"];
const MAX_BYTES = 25 * 1024 * 1024;

/** 写库成功后立刻让增量缓存失效，不用等 60s 兜底过期 */
function done(response: Response): Response {
  if (response.ok) revalidateTag(ACTIVITIES_TAG, "max");
  return response;
}

interface InsertInput {
  title: string;
  sport: Sport;
  startedAt: string;
  location: string | null;
  notes: string | null;
  points: TrackPoint[];
  stats: GpxStats;
  gpxCreator: string | null;
  gpxName: string | null;
  gpxType: string | null;
  /** 浏览器算好的省市归属；旧批量上传路径没有，写 null */
  routeGroup?: string | null;
  region?: RouteRegion | null;
  /** 列表页要的三份紧凑几何：缩略图路径 / 地图轮廓 / 探索网格 */
  preview: string;
  outline: string;
  cells: string;
  /** 浏览器算好的分段与心率区间；旧批量路径由服务端现场算 */
  splits: EncodedSplits;
  hrZones: number[];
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

function optionalNumber(value: unknown): number | null {
  return isFiniteNumber(value) ? value : null;
}

function cleanMeta(value: unknown, maxLength: number): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : null;
}

/** 客户端传来的点只接受有限数字，避免把 NaN / 超长数组写进 D1 */
function normalizePoints(input: unknown): TrackPoint[] | null {
  if (!Array.isArray(input) || input.length < 2 || input.length > 20000) return null;
  const out: TrackPoint[] = [];
  for (const item of input) {
    if (!Array.isArray(item) || item.length < 6) return null;
    const lat = item[0];
    const lon = item[1];
    if (!isFiniteNumber(lat) || !isFiniteNumber(lon)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;

    const point: TrackPoint = [
      Math.round(lat * 1e5) / 1e5,
      Math.round(lon * 1e5) / 1e5,
      optionalNumber(item[2]),
      optionalNumber(item[3]),
      optionalNumber(item[4]),
      optionalNumber(item[5]),
    ];
    if (item.length > 6) {
      point.push(optionalNumber(item[6]));
      if (item.length > 7) {
        point.push(optionalNumber(item[7]));
        if (item.length > 8) point.push(optionalNumber(item[8]));
      }
    }
    out.push(point);
  }
  return out;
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

function endTimeFromPoints(startedAt: string, points: TrackPoint[]): string | null {
  const secs = points
    .map((p) => p[5])
    .filter((s): s is number => typeof s === "number" && s >= 0);
  const startMs = Date.parse(startedAt);
  if (!secs.length || !Number.isFinite(startMs)) return null;
  const span = Math.max(...secs) - Math.min(...secs);
  return new Date(startMs + span * 1000).toISOString();
}

function newRouteGroupId(): string {
  return `g${Math.random().toString(36).slice(2, 10)}`;
}

async function insertActivity(db: D1Database, input: InsertInput): Promise<string> {
  const date = input.startedAt.slice(0, 10);
  const slug = `${date}-${shortId()}`;
  const id = `imp-${slug}`;

  await db
    .prepare(
      `INSERT INTO activities (id, slug, title, sport, started_at, ended_at, location,
        distance_km, duration_sec, elapsed_sec, elevation_gain_m, descent_m,
        max_altitude_m, min_altitude_m, avg_speed_kmh, max_speed_kmh, avg_hr, max_hr,
        avg_temp_c, min_temp_c, max_temp_c, avg_cadence, max_cadence, avg_power,
        max_power, calories, source, notes, gpx_creator, gpx_name, gpx_type,
        route_json, bounds_json, preview, region_json, route_group,
        point_count, start_lat, start_lon, route_sig_json, hr_zones_json,
        splits_json, outline, cells)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
      JSON.stringify(input.points),
      JSON.stringify(boundsOf(input.points)),
      input.preview,
      // 省市归属由浏览器算好传上来（868KB 城市边界数据只在导入页加载），服务端不再解析几何
      JSON.stringify(input.region ?? null),
      input.routeGroup ?? null,
      input.points.length,
      input.points[0]?.[0] ?? null,
      input.points[0]?.[1] ?? null,
      JSON.stringify(resampleTrack(input.points)),
      JSON.stringify(input.hrZones),
      JSON.stringify(input.splits),
      input.outline,
      input.cells
    )
    .run();

  return slug;
}

async function confirmImport(
  db: D1Database | null,
  payload: ImportPayload,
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

  const points = normalizePoints(payload.points);
  if (!points) return Response.json({ error: "轨迹点数据不完整，请重新解析" }, { status: 400 });

  const distanceKm = points.at(-1)?.[4] ?? 0;
  if (!distanceKm || distanceKm <= 0) {
    return Response.json({ error: "轨迹距离为 0，无法写入" }, { status: 400 });
  }

  const endTime = endTimeFromPoints(startedAt, points);
  const stats = summarize(points, startedAt, endTime);
  // 分段 / 心率区间由浏览器算好；缺失或形状不对时退回服务端现算
  const splits = normalizeSplits(payload.splits) ?? encodeSplits(points);
  const hrZones =
    normalizeHrZones(payload.hrZones) ?? hrZoneSeconds(points, stats.durationSec);
  // 列表页的三份紧凑几何同样由浏览器算好，服务端只校验形状
  const preview = cleanPreview(payload.preview) ?? compactPreview(previewPath(points), 160);
  const outline =
    cleanPolyline(payload.outline) ?? encodePolyline(overviewPoints(points, 0.03, 300));
  const cells = cleanCells(payload.cells) ?? encodeCells(gridCells(points));

  const location = resolveLocation(
    typeof payload.location === "string" ? payload.location : null,
    points
  )?.slice(0, 120) ?? null;
  const notes =
    typeof payload.notes === "string" && payload.notes.trim()
      ? payload.notes.trim().slice(0, 2000)
      : null;
  const gpxCreator = cleanMeta(payload.gpxCreator, 120);
  const gpxName = cleanMeta(payload.gpxName, 160);
  const gpxType = cleanMeta(payload.gpxType, 80);

  let slug: string;
  let photoResult: ImportPhotoResult;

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

    slug = await insertActivity(db, {
      title,
      sport,
      startedAt,
      location,
      notes,
      points,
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
    const local = await writeLocalImport(
      {
        title,
        sport,
        startedAt,
        location,
        notes,
        points,
        stats,
        gpxCreator,
        gpxName,
        gpxType,
        splits,
        hrZones,
      },
      photo
    );
    slug = local.slug;
    photoResult = local.photo;
  }

  // 原始 GPX 留档：之后「导出 GPX」直接返回这份字节，保证与导入文件一致。
  // 存失败（没绑定 R2 / 文件过大）不阻断导入，导出时会退回按轨迹重建。
  // 传 File 而不是 ArrayBuffer：写入路径在 source.ts 里流式交给 R2，避免整份复制。
  let gpxSource = false;
  if (source && source.size > 0 && source.size <= MAX_BYTES) {
    gpxSource = await saveGpxSource(slug, source);
  }

  const result: ImportConfirmResult = { ok: true, slug, stats, photo: photoResult, gpxSource };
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
      const buffer = await file.arrayBuffer();
      const parsed = parseGpx(new TextDecoder().decode(buffer), file.name);
      if (parsed.points.length < 2) {
        results.push({ fileName: file.name, status: "error", message: "解析不到轨迹点" });
        continue;
      }

      const points = decimateWithin(parsed.points);
      const stats = summarize(points, parsed.startTime, parsed.endTime);
      // 旧批量路径没有浏览器算好的派生数据，服务端现算一次（主理人手动触发，CPU 不是瓶颈）
      const splits = encodeSplits(points);
      const hrZones = hrZoneSeconds(points, stats.durationSec);
      const preview = compactPreview(previewPath(points), 160);
      const outline = encodePolyline(overviewPoints(points, 0.03, 300));
      const cells = encodeCells(gridCells(points));
      const startedAt =
        parsed.startTime && Number.isFinite(Date.parse(parsed.startTime))
          ? parsed.startTime
          : new Date().toISOString();

      let slug: string;
      if (db) {
        slug = await insertActivity(db, {
          title: parsed.name || file.name.replace(/\.gpx$/i, ""),
          sport,
          startedAt,
          location: resolveLocation(null, points)?.slice(0, 120) ?? null,
          notes: null,
          points,
          stats,
          gpxCreator: cleanMeta(parsed.creator, 120),
          gpxName: cleanMeta(parsed.name, 160),
          gpxType: cleanMeta(parsed.gpxType, 80),
          preview,
          outline,
          cells,
          splits,
          hrZones,
        });

        await db
          .prepare(
            `INSERT INTO import_jobs (id, filename, activity_id, status, message) VALUES (?, ?, ?, 'ok', ?)`
          )
          .bind(`job-${shortId()}${Date.now()}`, file.name, `imp-${slug}`, `${stats.distanceKm} km`)
          .run();
      } else {
        const { writeLocalImport } = await import("@/lib/db/local-write");
        const local = await writeLocalImport(
          {
            title: parsed.name || file.name.replace(/\.gpx$/i, ""),
            sport,
            startedAt,
            location: resolveLocation(null, points)?.slice(0, 120) ?? null,
            notes: null,
            points,
            stats,
            gpxCreator: cleanMeta(parsed.creator, 120),
            gpxName: cleanMeta(parsed.name, 160),
            gpxType: cleanMeta(parsed.gpxType, 80),
            splits,
            hrZones,
          },
          null
        );
        slug = local.slug;
      }

      // 旧批量接口也留档原始文件，导出行为和单条导入保持一致
      await saveGpxSource(slug, file);

      results.push({
        fileName: file.name,
        status: "ok",
        slug,
        distanceKm: stats.distanceKm,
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

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const rawPayload = form.get("payload");

    if (typeof rawPayload === "string") {
      let payload: ImportPayload;
      try {
        payload = JSON.parse(rawPayload) as ImportPayload;
      } catch {
        return Response.json({ error: "payload 不是合法 JSON" }, { status: 400 });
      }
      const photo = form.get("photo");
      const source = form.get("source");
      return done(
        await confirmImport(
          db,
          payload,
          photo instanceof File ? photo : null,
          source instanceof File ? source : null
        )
      );
    }

    return done(await legacyBatch(db, form));
  }

  let payload: ImportPayload;
  try {
    payload = (await request.json()) as ImportPayload;
  } catch {
    return Response.json({ error: "请求不是合法 JSON" }, { status: 400 });
  }
  return done(await confirmImport(db, payload, null, null));
}

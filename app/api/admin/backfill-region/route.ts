import { revalidateTag } from "next/cache";
import { guardAdmin } from "@/lib/auth/guard";
import { ACTIVITIES_TAG } from "@/lib/db";
import { getD1 } from "@/lib/db/raw";
import { resampleTrack } from "@/lib/geo/similarity";
import { hrZoneSeconds } from "@/lib/data/insights";
import { describeRoute } from "@/lib/geo/regions";
import { haversineKm } from "@/lib/map/geo";

export const runtime = "nodejs";

/**
 * 给存量活动补齐派生列（一次性维护接口，配合 scripts/backfill-region.mjs）：
 * region_json / overview_json / point_count / start_lat / start_lon / route_group。
 *
 * 新数据在导入时由浏览器算好；这个接口只处理历史行。
 * 每批几条：describeRoute 单条约 0.5-1ms CPU，免费版单请求只有 10ms 额度。
 * 鉴权用独立的一次性 BACKFILL_TOKEN，用完即删，不动站点的 ADMIN_TOKEN。
 */

/** D1 里老的 route_json 有的被存成 BLOB，直接 JSON.parse 会抛错 */
function toText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof ArrayBuffer) return new TextDecoder().decode(value);
  if (Array.isArray(value)) return new TextDecoder().decode(new Uint8Array(value as number[]));
  return "";
}

interface GroupRow {
  route_group: string;
  sport: string;
  distance_km: number;
  start_lat: number;
  start_lon: number;
}

export async function POST(request: Request) {
  const denied = await guardAdmin();
  const token = request.headers.get("x-backfill-token");
  const expected = process.env.BACKFILL_TOKEN;

  if (denied && !(expected && token === expected)) {
    return Response.json({ error: "没有权限" }, { status: 401 });
  }

  const db = await getD1();
  if (!db) return Response.json({ error: "当前没有 D1 绑定" }, { status: 503 });

  const url = new URL(request.url);
  const limit = Math.min(20, Math.max(1, Number(url.searchParams.get("limit") ?? 5)));

  const { results: rows } = await db
    .prepare(
      `SELECT id, sport, distance_km, duration_sec AS durationSec, route_json FROM activities
        WHERE overview_json IS NULL OR region_json IS NULL OR route_group IS NULL
           OR route_sig_json IS NULL OR hr_zones_json IS NULL
        ORDER BY started_at ASC LIMIT ?`
    )
    .bind(limit)
    .all<{ id: string; sport: string; distance_km: number; durationSec: number; route_json: unknown }>();

  // 已有的分组（按时间顺序处理，所以后面导入的能并入前面的组）
  const { results: groups } = await db
    .prepare(
      `SELECT route_group, sport, distance_km, start_lat, start_lon FROM activities
        WHERE route_group IS NOT NULL AND start_lat IS NOT NULL`
    )
    .all<GroupRow>();
  const pool: GroupRow[] = [...groups];

  let updated = 0;
  for (const row of rows) {
    const durationSec = Number(row.durationSec) || 0;
    let points: unknown = null;
    try {
      points = JSON.parse(toText(row.route_json));
    } catch {
      points = null;
    }
    const list = Array.isArray(points) ? (points as [number, number][]) : [];
    const start = list[0];
    const group = start
      ? pickGroup(pool, row.sport, row.distance_km, start[0], start[1])
      : `g${Math.random().toString(36).slice(2, 10)}`;

    if (start) {
      pool.push({
        route_group: group,
        sport: row.sport,
        distance_km: row.distance_km,
        start_lat: start[0],
        start_lon: start[1],
      });
    }

    await db
      .prepare(
        `UPDATE activities SET region_json = ?, overview_json = ?, point_count = ?,
           start_lat = ?, start_lon = ?, route_group = ?, route_sig_json = ?,
           hr_zones_json = ? WHERE id = ?`
      )
      .bind(
        JSON.stringify(list.length ? describeRoute(list as never) : null),
        // 存原始经纬度，不做任何抽稀或取整
        JSON.stringify(list.map((point) => [point[0], point[1]])),
        list.length,
        start?.[0] ?? null,
        start?.[1] ?? null,
        group,
        JSON.stringify(resampleTrack(list as never)),
        JSON.stringify(hrZoneSeconds(list as never, durationSec)),
        row.id
      )
      .run();
    updated += 1;
  }

  const { results: left } = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM activities
        WHERE overview_json IS NULL OR region_json IS NULL OR route_group IS NULL
           OR route_sig_json IS NULL OR hr_zones_json IS NULL`
    )
    .all<{ n: number }>();

  if (updated > 0) revalidateTag(ACTIVITIES_TAG, "max");

  return Response.json({ updated, remaining: left[0]?.n ?? 0 });
}

function pickGroup(
  pool: GroupRow[],
  sport: string,
  distanceKm: number,
  lat: number,
  lon: number
): string {
  let best: { group: string; km: number } | null = null;
  for (const row of pool) {
    if (row.sport !== sport) continue;
    const delta = Math.abs(row.distance_km - distanceKm) / Math.max(1, distanceKm);
    if (delta > 0.15) continue;
    const km = haversineKm(lat, lon, row.start_lat, row.start_lon);
    if (km > 0.6) continue;
    if (!best || km < best.km) best = { group: row.route_group, km };
  }
  return best?.group ?? `g${Math.random().toString(36).slice(2, 10)}`;
}

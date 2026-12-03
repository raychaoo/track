import { getD1 } from "@/lib/db/raw";
import { SAME_ROUTE_THRESHOLD, trackSimilarity } from "@/lib/geo/similarity";
import type { TrackPoint } from "@/lib/types";

export const runtime = "nodejs";

/**
 * 导入前查一下「这条轨迹像不像已有的某条路线」。
 *
 * 只读 96 点的签名（约 1.5KB/条，82 条合计 ~123KB），按运动类型 + 距离 ±25%
 * 先粗筛，再逐点算相似度。整个过程约 1-2ms CPU，不会碰到免费版的 10ms 上限。
 * 归组与否最终由用户在导入页决定，这里只给建议。
 */
export async function POST(request: Request) {
  const db = await getD1();
  if (!db) return Response.json({ match: null });

  interface MatchBody {
    sport?: string;
    distanceKm?: number;
    points?: TrackPoint[];
  }
  let body: MatchBody | null = null;
  try {
    body = (await request.json()) as MatchBody;
  } catch {
    return Response.json({ error: "请求不是合法 JSON" }, { status: 400 });
  }

  const points = body?.points;
  const sport = body?.sport;
  const distanceKm = body?.distanceKm;
  if (!Array.isArray(points) || points.length < 2 || !sport) {
    return Response.json({ match: null });
  }

  const { results } = await db
    .prepare(
      `SELECT route_group, sport, distance_km, route_sig_json
         FROM activities
        WHERE route_group IS NOT NULL AND route_sig_json IS NOT NULL`
    )
    .all<{
      route_group: string;
      sport: string;
      distance_km: number;
      route_sig_json: string;
    }>();

  const candidates = results.filter((row) => {
    if (row.sport !== sport) return false;
    const base = Math.max(1, Number(distanceKm) || row.distance_km);
    return Math.abs(row.distance_km - (Number(distanceKm) || row.distance_km)) / base <= 0.25;
  });

  let best: { group: string; similarity: number } | null = null;
  for (const row of candidates) {
    let sig: [number, number][] | null = null;
    try {
      sig = JSON.parse(row.route_sig_json);
    } catch {
      continue;
    }
    if (!sig?.length) continue;
    const similarity = trackSimilarity(points, sig);
    if (similarity >= SAME_ROUTE_THRESHOLD && (!best || similarity > best.similarity)) {
      best = { group: row.route_group, similarity };
    }
  }

  if (!best) return Response.json({ match: null });

  const count = results.filter((row) => row.route_group === best!.group).length;
  return Response.json({ match: { group: best.group, count, similarity: best.similarity } });
}

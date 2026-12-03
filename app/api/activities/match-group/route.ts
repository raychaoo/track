import { getD1 } from "@/lib/db/raw";
import { SAME_ROUTE_THRESHOLD, trackSimilarity } from "@/lib/geo/similarity";

export const runtime = "nodejs";

/**
 * 导入前查一下「这条轨迹像不像已有的某条路线」。
 *
 * 浏览器传上来的是**已经重采样好的 96 点签名**（约 1.5KB），服务端只读
 * `route_sig_json`（同样 96 点），按运动类型 + 距离 ±25% 粗筛后逐点比相似度。
 * 整个过程约 1-2ms CPU，而且不再需要把上万点传过来 / 解析一遍。
 * 归组与否最终由用户在导入页决定，这里只给建议。
 */
export async function POST(request: Request) {
  const db = await getD1();
  if (!db) return Response.json({ match: null });

  interface MatchBody {
    sport?: string;
    distanceKm?: number;
    /** 96 点等距签名 */
    sig?: [number, number][];
  }
  let body: MatchBody | null = null;
  try {
    body = (await request.json()) as MatchBody;
  } catch {
    return Response.json({ error: "请求不是合法 JSON" }, { status: 400 });
  }

  const sig = body?.sig;
  const sport = body?.sport;
  const distanceKm = Number(body?.distanceKm);

  if (!Array.isArray(sig) || sig.length < 2 || sig.length > 512 || !sport) {
    return Response.json({ match: null });
  }
  if (
    !sig.every(
      (point) =>
        Array.isArray(point) &&
        point.length >= 2 &&
        Number.isFinite(point[0]) &&
        Number.isFinite(point[1])
    )
  ) {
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
    const base = Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : row.distance_km;
    return Math.abs(row.distance_km - base) / Math.max(1, base) <= 0.25;
  });

  let best: { group: string; similarity: number } | null = null;
  for (const row of candidates) {
    let candidate: [number, number][] | null = null;
    try {
      candidate = JSON.parse(row.route_sig_json);
    } catch {
      continue;
    }
    if (!candidate?.length) continue;
    const similarity = trackSimilarity(sig, candidate);
    if (similarity >= SAME_ROUTE_THRESHOLD && (!best || similarity > best.similarity)) {
      best = { group: row.route_group, similarity };
    }
  }

  if (!best) return Response.json({ match: null });

  const count = results.filter((row) => row.route_group === best!.group).length;
  return Response.json({ match: { group: best.group, count, similarity: best.similarity } });
}

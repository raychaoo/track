import { haversineKm } from "@/lib/map/geo";

/** 相似度用固定采样数：样本点按里程等距分布，两条轨迹就能逐点对比 */
const SAMPLES = 96;

/**
 * 把一条轨迹按里程等距重采样成固定数量的经纬度点。
 *
 * 不做任何抽稀意义上的“丢点”：这里只是把「按时间采样的原始点」重排成
 * 「按里程等距的样本」，用于比较形状。样本落库成 route_sig_json（96 点，约 1.5KB），
 * 原始坐标仍在 R2 的全量点对象里。
 */
export function resampleTrack(
  points: readonly (readonly [number, number, ...unknown[]])[],
  samples = SAMPLES
): [number, number][] {
  if (points.length === 0) return [];
  if (points.length === 1) return [[points[0][0], points[0][1]]];

  // 先累计里程，拿到总长
  const cumulative: number[] = [0];
  let totalKm = 0;
  for (let i = 1; i < points.length; i += 1) {
    totalKm += haversineKm(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]);
    cumulative.push(totalKm);
  }
  if (totalKm <= 0) return [[points[0][0], points[0][1]]];

  const out: [number, number][] = [];
  let cursor = 1;
  for (let s = 0; s < samples; s += 1) {
    const target = (totalKm * s) / (samples - 1);
    while (cursor < cumulative.length - 1 && cumulative[cursor] < target) cursor += 1;
    const prev = cursor - 1;
    const span = cumulative[cursor] - cumulative[prev];
    const t = span > 0 ? (target - cumulative[prev]) / span : 0;
    out.push([
      points[prev][0] + (points[cursor][0] - points[prev][0]) * t,
      points[prev][1] + (points[cursor][1] - points[prev][1]) * t,
    ]);
  }
  return out;
}

/** A 的点有多少比例能在 B 的点集里找到容差内的对应点 */
function coverage(
  a: readonly (readonly [number, number])[],
  b: readonly (readonly [number, number])[],
  toleranceKm: number
): number {
  if (!a.length || !b.length) return 0;
  let hit = 0;
  for (const p of a) {
    let best = Infinity;
    for (const q of b) {
      const d = haversineKm(p[0], p[1], q[0], q[1]);
      if (d < best) {
        best = d;
        if (best <= toleranceKm) break;
      }
    }
    if (best <= toleranceKm) hit += 1;
  }
  return hit / a.length;
}

/**
 * 两条轨迹的相似度 = 双向覆盖度的较小值。
 *
 * 用「每个点能否在对方轨迹上找到 150m 内的对应点」而不是按下标对齐比较：
 * 同一条路线常常起点差几百米、终点多绕一段，按下标比会把它们判成两条。
 * 取双向最小，避免「短轨迹完全落在长轨迹上」也被当成同一条。
 */
export function trackSimilarity(
  a: readonly (readonly [number, number, ...unknown[]])[],
  b: readonly (readonly [number, number, ...unknown[]])[],
  toleranceKm = 0.3
): number {
  const sa = resampleTrack(a);
  const sb = resampleTrack(b);
  if (sa.length < 2 || sb.length < 2) return 0;
  return Math.min(coverage(sa, sb, toleranceKm), coverage(sb, sa, toleranceKm));
}

/** 判定同一条路线的阈值 */
export const SAME_ROUTE_THRESHOLD = 0.9;

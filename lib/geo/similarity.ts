import { haversineKm } from "@/lib/map/geo";

/** 相似度用固定采样数：样本点按里程等距分布，两条轨迹就能逐点对比 */
const SAMPLES = 96;

/**
 * 把一条轨迹按里程等距重采样成固定数量的经纬度点。
 *
 * 不做任何抽稀意义上的“丢点”：这里只是把「按时间采样的原始点」重排成
 * 「按里程等距的样本」，用于比较形状，原始坐标仍完整存在 overview_json 里。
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

/**
 * 两条轨迹的相似度：逐点比较两个等距采样序列，返回「落在容差内的比例」。
 * 反向也试一次，避免同一条路线反着骑被算成两条。
 */
export function trackSimilarity(
  a: readonly (readonly [number, number, ...unknown[]])[],
  b: readonly (readonly [number, number, ...unknown[]])[],
  toleranceKm = 0.15
): number {
  const sa = resampleTrack(a);
  const sb = resampleTrack(b);
  const n = Math.min(sa.length, sb.length);
  if (n < 2) return 0;

  let forward = 0;
  let backward = 0;
  for (let i = 0; i < n; i += 1) {
    if (haversineKm(sa[i][0], sa[i][1], sb[i][0], sb[i][1]) <= toleranceKm) forward += 1;
    const j = n - 1 - i;
    if (haversineKm(sa[i][0], sa[i][1], sb[j][0], sb[j][1]) <= toleranceKm) backward += 1;
  }
  return Math.max(forward, backward) / n;
}

/** 判定同一条路线的阈值 */
export const SAME_ROUTE_THRESHOLD = 0.95;

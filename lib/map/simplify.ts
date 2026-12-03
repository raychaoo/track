import type { TrackPoint } from "@/lib/types";
import { haversineKm } from "./geo";

/** 5 位小数 ≈ 1.1m，够地图叠线用；砍掉多余精度能实打实压小 RSC payload */
function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

/** 地图只需要经纬度，其它字段（海拔 / 心率 / 里程 / 时间）在这里丢掉 */
function toLatLon(point: TrackPoint): TrackPoint {
  return [round5(point[0]), round5(point[1])] as unknown as TrackPoint;
}

/**
 * 概览地图（variant="multi"）只画折线轮廓：按最小间距抽稀，再按上限等步长压缩。
 *
 * 首页把每条轨迹的完整点集塞进 RSC payload 时，HTML 会被撑到 3.8MB；
 * 抽稀后保持视觉形状不变，体积降到十分之一左右。
 *
 * @param minGapKm 相邻保留点之间的最小距离，30m 在概览缩放下约等于 1~2 像素
 * @param maxPoints 单条轨迹保留的最大点数（含首尾）
 */
export function overviewPoints(
  points: TrackPoint[],
  minGapKm = 0.03,
  maxPoints = 300
): TrackPoint[] {
  if (points.length <= 2) return points.map(toLatLon);

  const kept: TrackPoint[] = [toLatLon(points[0])];
  let anchor = points[0];

  for (let i = 1; i < points.length - 1; i += 1) {
    const point = points[i];
    if (haversineKm(anchor[0], anchor[1], point[0], point[1]) < minGapKm) continue;
    kept.push(toLatLon(point));
    anchor = point;
  }

  kept.push(toLatLon(points[points.length - 1]));

  if (kept.length <= maxPoints) return kept;

  // 仍然超标就等步长再压一次，首尾一定保留，保证线不断头
  const stride = (kept.length - 1) / (maxPoints - 1);
  const capped: TrackPoint[] = [];
  for (let i = 0; i < maxPoints; i += 1) {
    capped.push(kept[Math.round(i * stride)]);
  }
  return capped;
}

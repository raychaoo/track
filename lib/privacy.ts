import { haversineKm } from "@/lib/map/geo";
import type { TrackPoint } from "@/lib/types";

/** 站长配置的最小单位：100 米 */
export const PRIVACY_STEP_M = 100;
/** 距离上限，避免误操作把整条轨迹裁光（仍然可以手动调到 0） */
export const PRIVACY_MAX_M = 20000;

export interface PrivacyTrimConfig {
  hideStartM?: number | null;
  hideEndM?: number | null;
}

/** 把任意输入规整成 0 ~ 20000 之间、100m 倍数的整数 */
export function normalizePrivacyMeters(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const stepped = Math.round(num / PRIVACY_STEP_M) * PRIVACY_STEP_M;
  return Math.min(PRIVACY_MAX_M, Math.max(0, stepped));
}

/**
 * 访客看到轨迹时，按站长配置裁掉起点 / 终点周围的距离。
 *
 * - 距离按直线（Haversine）计算，不按累计里程；
 * - 起点和终点可同时开启，最小单位 100m，0 表示不裁剪；
 * - 如果轨迹末尾又绕回起点的保密圈，也会一并裁掉，避免从另一头反推；
 * - 只切首尾连续段：逐点过滤会在轨迹中途穿过保密圈时留下断点，
 *   折线会把断点直接连起来，反而在图上画出穿过保密圈的弦。
 *
 * 纯函数，调用方（客户端组件）自己决定是否对当前用户生效。
 */
export function maskRouteForVisitor(
  points: readonly TrackPoint[],
  config: PrivacyTrimConfig = {}
): TrackPoint[] {
  if (points.length < 2) return [...points];

  const startKm = normalizePrivacyMeters(config.hideStartM) / 1000;
  const endKm = normalizePrivacyMeters(config.hideEndM) / 1000;
  if (startKm <= 0 && endKm <= 0) return [...points];

  const start = points[0];
  const end = points[points.length - 1];
  const inside = (point: TrackPoint) =>
    (startKm > 0 && haversineKm(start[0], start[1], point[0], point[1]) < startKm) ||
    (endKm > 0 && haversineKm(end[0], end[1], point[0], point[1]) < endKm);

  const startIndex = points.findIndex((point) => !inside(point));
  if (startIndex < 0) return [];

  let endIndex = points.length - 1;
  while (endIndex >= 0 && inside(points[endIndex])) endIndex -= 1;
  if (endIndex < startIndex) return [];

  return points.slice(startIndex, endIndex + 1);
}

/** 站长可以看全部；访客只能看 visible !== false 的轨迹 */
export function isRouteVisible(visible: boolean | undefined, admin: boolean): boolean {
  return admin || visible !== false;
}

/** 统计口径：隐藏的轨迹对任何人都不可见（站长也一样），保证看到的是公开口径 */
export function statsRoutes<T extends { visible?: boolean }>(list: readonly T[]): T[] {
  return list.filter((item) => item.visible !== false);
}

/** 展示口径：站长仍能在列表 / 地图里看到隐藏项并管理它们 */
export function displayRoutes<T extends { visible?: boolean }>(
  list: readonly T[],
  admin: boolean
): T[] {
  return admin ? [...list] : statsRoutes(list);
}

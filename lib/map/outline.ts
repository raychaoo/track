import type { TrackPoint } from "@/lib/types";
import { compactPreview } from "./preview";
import { decodePolyline } from "./polyline";
import { routePreviewPath } from "./preview";
import { maskRouteForVisitor } from "@/lib/privacy";

/**
 * 地图组件的点集入口。
 *
 * 列表页（首页 / 轨迹库 / 足迹卡）传的是 polyline 轮廓字符串，详情页传的是
 * 真正的点集（带海拔 / 心率 / 里程，用于着色与回放）。这里统一在客户端解析：
 * 服务端只搬运字符串，不做任何几何运算。
 */
export function resolvePoints(
  points: TrackPoint[] | undefined,
  outline: string | undefined,
  hideStartM = 0,
  hideEndM = 0
): TrackPoint[] {
  const list =
    points && points.length
      ? points
      : outline
        ? (decodePolyline(outline) as unknown as TrackPoint[])
        : [];
  if (!list.length) return list;
  if (!hideStartM && !hideEndM) return list;
  // 访客视角：裁掉起点 / 终点附近，服务端传下来的 hide 值已经按角色决定是否带上
  return maskRouteForVisitor(list, { hideStartM, hideEndM });
}

/**
 * 访客视角：把轮廓按隐私配置裁掉首尾，再重新生成缩略图路径。
 * 服务端与客户端都能调用（都是纯函数），列表页缩略图用它在渲染时脱敏。
 */
export function maskedPreview(
  outline: string,
  hideStartM: number,
  hideEndM: number,
  maxPoints = 160
): string {
  if (!outline) return "";
  if (!hideStartM && !hideEndM) return "";
  const points = decodePolyline(outline) as unknown as TrackPoint[];
  if (points.length < 2) return "";
  const masked = maskRouteForVisitor(points, { hideStartM, hideEndM });
  if (masked.length < 2) return "";
  return compactPreview(routePreviewPath(masked), maxPoints);
}

import type { TrackPoint } from "@/lib/types";
import { decodePolyline } from "./polyline";

/**
 * 地图组件的点集入口。
 *
 * 列表页（首页 / 轨迹库 / 足迹卡）传的是 polyline 轮廓字符串，详情页传的是
 * 真正的点集（带海拔 / 心率 / 里程，用于着色与回放）。这里统一在客户端解析：
 * 服务端只搬运字符串，不做任何几何运算。
 */
export function resolvePoints(
  points: TrackPoint[] | undefined,
  outline: string | undefined
): TrackPoint[] {
  if (points && points.length) return points;
  if (!outline) return [];
  // polyline 只承载经纬度，其余字段留空（轮廓不参与着色 / 回放）
  return decodePolyline(outline) as unknown as TrackPoint[];
}

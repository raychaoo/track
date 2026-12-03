import { resampleTrack } from "@/lib/geo/similarity";
import { encodeSplits, type EncodedSplits } from "@/lib/data/splits";
import { hrZoneSeconds } from "@/lib/data/insights";
import { encodeCells, gridCells } from "@/lib/geo/cells";
import { encodePolyline } from "@/lib/map/polyline";
import { compactPreview } from "@/lib/map/preview";
import { overviewPoints } from "@/lib/map/simplify";
import type { RouteBounds, TrackPoint } from "@/lib/types";
import { boundsOf, previewPath } from "./parse";

/**
 * 由「全量点」一次算出列表页与详情页需要的所有派生数据。
 *
 * 导入页（浏览器）和重建脚本（Node）共用这一份实现，保证：
 * - 地图轮廓 / 缩略图 / 探索网格 / 分段 / 心率区间同源；
 * - 未来改抽稀规则或编码格式，只需要动这一个文件。
 */
export interface DerivedGeometry {
  /** 列表缩略图路径（≤160 点、整数坐标） */
  preview: string;
  /** 列表地图轮廓，polyline 编码（30m 间距 / ≤300 点） */
  outline: string;
  /** 100m 探索网格，base64(Int32 对) */
  cells: string;
  /** 1/5/10km 分段 */
  splits: EncodedSplits;
  /** Z1–Z5 区间秒数 */
  hrZones: number[];
  /** 96 点等距签名（同路线匹配） */
  routeSig: [number, number][];
  /** 室内活动没有 GPS 时为 null */
  bounds: RouteBounds | null;
  pointCount: number;
}

export function deriveGeometry(points: TrackPoint[], durationSec: number): DerivedGeometry {
  return {
    preview: compactPreview(previewPath(points), 160),
    outline: encodePolyline(overviewPoints(points, 0.03, 300)),
    cells: encodeCells(gridCells(points)),
    splits: encodeSplits(points),
    hrZones: hrZoneSeconds(points, durationSec),
    routeSig: resampleTrack(points),
    // 空点集时 Math.min(...[]) 会得到 Infinity，必须显式降级
    bounds: points.length ? boundsOf(points) : null,
    pointCount: points.length,
  };
}

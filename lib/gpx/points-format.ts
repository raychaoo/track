import type { TrackPoint } from "@/lib/types";

/**
 * 全量点的序列化格式（纯函数，浏览器与服务端共用）。
 *
 * 存储侧（R2 / 本地文件）见 lib/gpx/points.ts；这里只负责「点集 ↔ JSON 文本」，
 * 导入页要在浏览器里压好再上传，所以不能把 R2 相关代码拖进客户端包。
 */

export interface PointsFile {
  /** 编码版本，格式变化时升版本 */
  v: 1;
  /** 点数，解码时可做一次快校验 */
  n: number;
  points: TrackPoint[];
}

/** 单条活动的点数上限，超出按步长采样（正常骑行 / 徒步远达不到） */
export const MAX_POINTS = 200_000;

export function encodePoints(points: TrackPoint[]): string {
  return JSON.stringify({ v: 1, n: points.length, points } satisfies PointsFile);
}

export function decodePoints(text: string): TrackPoint[] {
  try {
    const parsed = JSON.parse(text) as PointsFile;
    if (!parsed || parsed.v !== 1) return [];
    return Array.isArray(parsed.points) ? parsed.points : [];
  } catch {
    return [];
  }
}

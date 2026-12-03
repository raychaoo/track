import type { GpxPreview } from "@/lib/import/types";
import type { Sport, TrackPoint } from "@/lib/types";
import { describeRoute } from "@/lib/geo/regions";
import { resampleTrack } from "@/lib/geo/similarity";
import { encodeSplits } from "@/lib/data/splits";
import { hrZoneSeconds } from "@/lib/data/insights";
import { gridCells, encodeCells } from "@/lib/geo/cells";
import { encodePolyline } from "@/lib/map/polyline";
import { compactPreview } from "@/lib/map/preview";
import { overviewPoints } from "@/lib/map/simplify";
import { MAX_POINTS } from "./points";
import { boundsOf, parseGpx, previewPath, summarize } from "./parse";

/**
 * 解析 GPX → 预览数据。
 *
 * 纯函数，浏览器和服务端共用：
 * - 导入页**在浏览器里直接解析**，Worker 不再为一次导入跑几十毫秒的 XML 解析
 *   （免费套餐 10ms CPU/请求，这是唯一可能超限的一次性操作）；
 * - 统计、分段、区间、轮廓、网格全部由这一份全量点算出，服务端只校验与落库；
 * - `/api/activities/preview` 仍保留给脚本 / 外部工具用，内部调同一份实现。
 */

export type GpxPreviewResult =
  | { ok: true; preview: GpxPreview }
  | { ok: false; error: string };

function todayInShanghai(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
}

function sportFromGpx(type: string | null): Sport {
  const value = (type ?? "").toLowerCase();
  if (/hik|walk/.test(value)) return "hiking";
  if (/run|trail|other/.test(value)) return "other";
  return "cycling";
}

/**
 * 超出单活动上限时按步长等距采样，首尾必留。
 * 正常骑行 / 徒步（每秒 1 点、单次 10 小时）也就 3.6 万点，远达不到 20 万。
 */
function capPoints(points: TrackPoint[]): TrackPoint[] {
  if (points.length <= MAX_POINTS) return points;
  const stride = Math.ceil(points.length / MAX_POINTS);
  const out: TrackPoint[] = [];
  for (let i = 0; i < points.length; i += stride) out.push(points[i]);
  const last = points[points.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

export function buildGpxPreview(xml: string, fileName: string): GpxPreviewResult {
  const parsed = parseGpx(xml, fileName);
  if (parsed.points.length < 2) {
    return { ok: false, error: "解析不到轨迹点，确认导出的是 GPX 1.1 文件" };
  }

  // 全量点：指标、分段、网格、轮廓都由这一份算，图上和数字对不上是不可能发生的
  const points = capPoints(parsed.points);
  if (points.length < 2) {
    return { ok: false, error: "有效轨迹点太少，无法生成预览" };
  }

  const startedAt =
    parsed.startTime && Number.isFinite(Date.parse(parsed.startTime))
      ? parsed.startTime
      : `${todayInShanghai()}T08:00:00+08:00`;

  const stats = summarize(points, parsed.startTime, parsed.endTime);

  return {
    ok: true,
    preview: {
      fileName,
      title: parsed.name || fileName.replace(/\.gpx$/i, ""),
      startedAt,
      suggestedSport: sportFromGpx(parsed.gpxType),
      creator: parsed.creator,
      gpxType: parsed.gpxType,
      metadataTime: parsed.metadataTime,
      location: describeRoute(points)?.label ?? null,
      points,
      routeSig: resampleTrack(points),
      bounds: boundsOf(points),
      // 列表页要的三份紧凑几何：缩略图路径 / 地图轮廓 / 探索网格
      preview: compactPreview(previewPath(points), 160),
      outline: encodePolyline(overviewPoints(points, 0.03, 300)),
      cells: encodeCells(gridCells(points)),
      // 分段与区间在导入侧一次算好，详情页只解码
      splits: encodeSplits(points),
      hrZones: hrZoneSeconds(points, stats.durationSec),
      pointCount: points.length,
      rawPointCount: parsed.points.length,
      stats,
    },
  };
}

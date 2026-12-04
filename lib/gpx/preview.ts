import type { GpxPreview } from "@/lib/import/types";
import type { Sport, TrackPoint } from "@/lib/types";
import { deriveGeometry } from "./derive";
import { MAX_POINTS } from "./points-format";
import { parseGpx, boundsOf, summarize } from "./parse";
import { describeRoute } from "@/lib/geo/regions";

/**
 * 解析 GPX → 预览数据。
 *
 * 纯函数，浏览器和服务端共用：
 * - 导入页**在浏览器里直接解析**，Worker 不再为一次导入跑几十毫秒的 XML 解析
 *   （免费套餐 10ms CPU/请求，这是唯一可能超限的一次性操作）；
 * - 统计、分段、区间、轮廓、网格全部由这一份全量点算出（见 derive.ts），
 *   服务端只校验与落库；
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

export async function buildGpxPreview(xml: string, fileName: string): Promise<GpxPreviewResult> {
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
  const geometry = deriveGeometry(points, stats.durationSec);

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
      location: (await describeRoute(points))?.label ?? null,
      points,
      ...geometry,
      // 预览一定有 ≥2 个点，这里只是把 deriveGeometry 的可空类型收窄
      bounds: geometry.bounds ?? boundsOf(points),
      rawPointCount: parsed.points.length,
      stats,
    },
  };
}

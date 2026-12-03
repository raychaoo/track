import { guardAdmin } from "@/lib/auth/guard";
import { describeRoute } from "@/lib/geo/regions";
import { boundsOf, decimateWithin, parseGpx, previewPath, summarize } from "@/lib/gpx/parse";
import type { GpxPreview } from "@/lib/import/types";
import type { Sport } from "@/lib/types";

export const runtime = "nodejs";

const MAX_BYTES = 25 * 1024 * 1024;

function todayInShanghai(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
}

function sportFromGpx(type: string | null): Sport {
  const value = (type ?? "").toLowerCase();
  if (/hik|walk/.test(value)) return "hiking";
  if (/run|trail|other/.test(value)) return "other";
  return "cycling";
}

export async function POST(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "请求格式不对，需要 multipart/form-data" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "没有收到 GPX 文件" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "GPX 文件不能超过 25MB" }, { status: 413 });
  }
  if (!file.name.toLowerCase().endsWith(".gpx")) {
    return Response.json({ error: "只接受 .gpx 文件" }, { status: 415 });
  }

  const xml = await file.text();
  const parsed = parseGpx(xml, file.name);
  if (parsed.points.length < 2) {
    return Response.json({ error: "解析不到轨迹点，确认导出的是 GPX 1.1 文件" }, { status: 422 });
  }

  const points = decimateWithin(parsed.points);
  if (points.length < 2) {
    return Response.json({ error: "有效轨迹点太少，无法生成预览" }, { status: 422 });
  }

  const startedAt =
    parsed.startTime && Number.isFinite(Date.parse(parsed.startTime))
      ? parsed.startTime
      : `${todayInShanghai()}T08:00:00+08:00`;

  const preview: GpxPreview = {
    fileName: file.name,
    title: parsed.name || file.name.replace(/\.gpx$/i, ""),
    startedAt,
    suggestedSport: sportFromGpx(parsed.gpxType),
    creator: parsed.creator,
    gpxType: parsed.gpxType,
    metadataTime: parsed.metadataTime,
    location: describeRoute(points)?.label ?? null,
    points,
    bounds: boundsOf(points),
    preview: previewPath(points),
    pointCount: points.length,
    rawPointCount: parsed.points.length,
    stats: summarize(points, parsed.startTime, parsed.endTime),
  };

  return Response.json(preview);
}

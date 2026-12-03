import type { Activity, TrackPoint } from "@/lib/types";

/**
 * 用全量点重建 GPX。
 *
 * 只在「没有留存原始文件」的活动上兜底（历史数据 / R2 里 original.gpx 丢了）。
 * 与旧实现的区别：时间轴优先用点自带的 `sec`（源数据的真实采样时刻），
 * 只有整条轨迹没有时间时，才退回「按总时长均分」的近似。
 */
export interface BuildGpxOptions {
  hr: boolean;
  time: boolean;
  /** 各裁掉 200m 起终点（隐私模式，批量导出默认关） */
  fuzz: boolean;
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildGpx(
  activity: Activity,
  sourcePoints: TrackPoint[],
  opts: BuildGpxOptions
): string {
  let points = sourcePoints;
  if (opts.fuzz && points.length > 4) {
    const total = points.at(-1)?.[4] ?? 0;
    const margin = 0.2; // 起终点各裁掉 200m
    points = points.filter((point) => {
      const km = point[4];
      return km !== null && km >= margin && km <= total - margin;
    });
    if (points.length < 2) points = sourcePoints;
  }

  const startMs = Date.parse(activity.startedAt);
  const stepMs = points.length > 1 ? (activity.durationSec * 1000) / (points.length - 1) : 0;
  const hasRealTime = points.some((point) => typeof point[5] === "number");

  const trkpts = points
    .map((point, index) => {
      const [lat, lon, ele, hr] = point;
      const power = point[6] ?? null;
      const cadence = point[7] ?? null;
      const temperature = point[8] ?? null;
      const parts = [`<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}">`];
      if (ele !== null) parts.push(`<ele>${ele}</ele>`);
      if (opts.time && Number.isFinite(startMs)) {
        // 有 sec 用真实采样时刻，没有才按均分近似
        const offset = hasRealTime && typeof point[5] === "number" ? point[5] * 1000 : stepMs * index;
        parts.push(`<time>${new Date(startMs + offset).toISOString()}</time>`);
      }
      const trackPointExt: string[] = [];
      if (opts.hr && hr !== null) trackPointExt.push(`<gpxtpx:hr>${hr}</gpxtpx:hr>`);
      if (cadence !== null) trackPointExt.push(`<gpxtpx:cad>${cadence}</gpxtpx:cad>`);
      if (temperature !== null) trackPointExt.push(`<gpxtpx:atemp>${temperature}</gpxtpx:atemp>`);
      const extensions = [
        trackPointExt.length
          ? `<gpxtpx:TrackPointExtension>${trackPointExt.join("")}</gpxtpx:TrackPointExtension>`
          : "",
        power !== null ? `<power>${power}</power>` : "",
      ]
        .filter(Boolean)
        .join("");
      if (extensions) parts.push(`<extensions>${extensions}</extensions>`);
      parts.push("</trkpt>");
      return `      ${parts.join("")}`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Track" xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata>
    <name>${esc(activity.title)}</name>
${opts.time ? `    <time>${new Date(activity.startedAt).toISOString()}</time>\n` : ""}  </metadata>
  <trk>
    <name>${esc(activity.title)}</name>
    <type>${activity.sport}</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

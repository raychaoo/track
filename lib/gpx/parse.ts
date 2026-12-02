import type { TrackPoint } from "@/lib/types";

export interface ParsedGpx {
  name: string;
  points: TrackPoint[];
  startTime: string | null;
  endTime: string | null;
  /** 用户可能只上传文件名，标题由调用方决定 */
  fileName?: string;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function firstTag(block: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i");
  const m = block.match(re);
  return m ? m[1].trim() : null;
}

/**
 * 极简 GPX 解析：只取 trkpt 的经纬度 / 海拔 / 时间 / 心率。
 * 不用 DOMParser —— Workers 上没有，正则对 GPX 这种结构完全够用。
 */
export function parseGpx(xml: string, fileName = "track.gpx"): ParsedGpx {
  const nameMatch = xml.match(/<trk>[\s\S]*?<name>([\s\S]*?)<\/name>/i);
  const name = nameMatch ? nameMatch[1].trim() : fileName.replace(/\.gpx$/i, "");

  const pointRe = /<trkpt\b[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi;
  const raw: { lat: number; lon: number; ele: number | null; time: string | null; hr: number | null }[] = [];

  let match: RegExpExecArray | null;
  while ((match = pointRe.exec(xml)) !== null) {
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const block = match[3] ?? "";
    const eleRaw = firstTag(block, "ele");
    const timeRaw = firstTag(block, "time");
    const hrRaw =
      firstTag(block, "gpxtpx:hr") ?? firstTag(block, "ns3:hr") ?? firstTag(block, "hr");

    raw.push({
      lat,
      lon,
      ele: eleRaw !== null && eleRaw !== "" ? Number(eleRaw) : null,
      time: timeRaw,
      hr: hrRaw !== null && hrRaw !== "" ? Math.round(Number(hrRaw)) : null,
    });
  }

  const points: TrackPoint[] = [];
  let km = 0;
  const t0 = raw.find((r) => r.time)?.time ? new Date(raw.find((r) => r.time)!.time!).getTime() : null;
  for (let i = 0; i < raw.length; i += 1) {
    if (i > 0) km += haversineKm(raw[i - 1].lat, raw[i - 1].lon, raw[i].lat, raw[i].lon);
    const ele = raw[i].ele;
    const t = raw[i].time ? new Date(raw[i].time!).getTime() : null;
    const sec = t0 !== null && t !== null ? Math.max(0, Math.round((t - t0) / 1000)) : null;
    points.push([
      Math.round(raw[i].lat * 1e5) / 1e5,
      Math.round(raw[i].lon * 1e5) / 1e5,
      ele === null ? null : Math.round(ele),
      raw[i].hr,
      Math.round(km * 1000) / 1000,
      sec,
    ]);
  }

  return {
    name,
    points,
    startTime: raw.find((p) => p.time)?.time ?? null,
    endTime: [...raw].reverse().find((p) => p.time)?.time ?? null,
    fileName,
  };
}

/** 抽稀：累计距离每 15m 保留一个点，首尾必留 */
export function decimate(points: TrackPoint[], minMeters = 15): TrackPoint[] {
  if (points.length <= 2) return points;
  const out: TrackPoint[] = [points[0]];
  let lastKm = points[0][4] ?? 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const km = points[i][4];
    if (km === null) continue;
    if ((km - lastKm) * 1000 >= minMeters) {
      out.push(points[i]);
      lastKm = km;
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** 5 点中值滤波后累计爬升，抑制气压/GPS 抖动 */
export function elevationGain(points: TrackPoint[]): number {
  const eles: number[] = points.map((p) => p[2] ?? 0).filter((e) => e > 0);
  if (eles.length < 5) return 0;
  let gain = 0;
  for (let i = 2; i < eles.length - 2; i += 1) {
    const window = [eles[i - 2], eles[i - 1], eles[i], eles[i + 1], eles[i + 2]].sort(
      (a, b) => a - b
    );
    const smooth = window[2];
    const prevWindow = [eles[i - 3] ?? eles[i - 2], eles[i - 2], eles[i - 1], eles[i], eles[i + 1]].sort(
      (a, b) => a - b
    );
    const diff = smooth - prevWindow[2];
    if (diff > 1) gain += diff;
  }
  return Math.round(gain);
}

export function boundsOf(points: TrackPoint[]) {
  const lats = points.map((p) => p[0]);
  const lons = points.map((p) => p[1]);
  return {
    minLat: Math.min(...lats),
    minLon: Math.min(...lons),
    maxLat: Math.max(...lats),
    maxLon: Math.max(...lons),
  };
}

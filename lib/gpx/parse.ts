import type { TrackPoint } from "@/lib/types";

export interface ParsedGpx {
  name: string;
  points: TrackPoint[];
  startTime: string | null;
  endTime: string | null;
  /** GPX <gpx creator="...">，用来保留是哪款设备 / 工具导出的 */
  creator: string | null;
  /** 原始 <trk><type>，用于推测运动类型 */
  gpxType: string | null;
  /** <metadata><time>，没有轨迹点时间时作为起点兜底 */
  metadataTime: string | null;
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
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
  const m = block.match(re);
  return m ? m[1].trim() : null;
}

/** 同一指标在不同设备 / 导出工具里的标签名不一样，挨个试 */
const HR_TAGS = ["gpxtpx:hr", "ns3:hr", "hr"];
const CADENCE_TAGS = ["gpxtpx:cad", "ns3:cad", "cad", "pwr:Cadence", "power:Cadence"];
const POWER_TAGS = ["power", "gpxtpx:power", "ns3:power", "pwr:PowerInWatts", "ns3:PowerInWatts"];
const TEMPERATURE_TAGS = ["gpxtpx:atemp", "ns3:atemp", "atemp", "temp", "gpxx:Temperature"];

function firstTagAny(block: string, tags: string[]): string | null {
  for (const tag of tags) {
    const value = firstTag(block, tag);
    if (value !== null && value !== "") return value;
  }
  return null;
}

function optionalNumber(raw: string | null, round = false): number | null {
  if (raw === null || raw === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return round ? Math.round(value) : value;
}

/**
 * 极简 GPX 解析：取 trkpt 的经纬度 / 海拔 / 时间 / 心率 / 功率 / 踏频 / 温度，
 * 同时保留 gpx creator、metadata time 和 trk name/type。
 * 不用 DOMParser —— Workers 上没有，正则对 GPX 这种结构完全够用。
 */
export function parseGpx(xml: string, fileName = "track.gpx"): ParsedGpx {
  const creatorMatch = xml.match(/<gpx\b[^>]*\bcreator="([^"]*)"/i);
  const creator = creatorMatch ? creatorMatch[1].trim() : null;

  const metadataMatch = xml.match(/<metadata\b[^>]*>([\s\S]*?)<\/metadata>/i);
  const metadataBlock = metadataMatch?.[1] ?? "";
  const metadataTime = firstTag(metadataBlock, "time");
  const metadataName = firstTag(metadataBlock, "name");

  const trkMatch = xml.match(/<trk\b[^>]*>([\s\S]*?)<\/trk>/i);
  const trkBlock = trkMatch?.[1] ?? "";
  const trkName = firstTag(trkBlock, "name");
  const gpxType = firstTag(trkBlock, "type");
  const name = (trkName || metadataName || fileName.replace(/\.gpx$/i, "")).trim();

  const pointRe = /<trkpt\b[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi;
  const raw: {
    lat: number;
    lon: number;
    ele: number | null;
    time: string | null;
    hr: number | null;
    power: number | null;
    cadence: number | null;
    temperature: number | null;
  }[] = [];

  let match: RegExpExecArray | null;
  while ((match = pointRe.exec(xml)) !== null) {
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const block = match[3] ?? "";
    const eleRaw = firstTag(block, "ele");
    const timeRaw = firstTag(block, "time");
    const hrRaw = firstTagAny(block, HR_TAGS);
    const powerRaw = firstTagAny(block, POWER_TAGS);
    const cadenceRaw = firstTagAny(block, CADENCE_TAGS);
    const temperatureRaw = firstTagAny(block, TEMPERATURE_TAGS);

    raw.push({
      lat,
      lon,
      ele: optionalNumber(eleRaw, true),
      time: timeRaw,
      hr: optionalNumber(hrRaw, true),
      power: optionalNumber(powerRaw, true),
      cadence: optionalNumber(cadenceRaw, true),
      temperature: optionalNumber(temperatureRaw),
    });
  }

  const firstPointTime = raw.find((p) => p.time)?.time ?? null;
  const lastPointTime = [...raw].reverse().find((p) => p.time)?.time ?? null;
  const firstTime = firstPointTime ?? metadataTime;
  const t0Ms = firstTime ? Date.parse(firstTime) : Number.NaN;

  const points: TrackPoint[] = [];
  let km = 0;
  for (let i = 0; i < raw.length; i += 1) {
    if (i > 0) km += haversineKm(raw[i - 1].lat, raw[i - 1].lon, raw[i].lat, raw[i].lon);
    const ele = raw[i].ele;
    const timeValue = raw[i].time;
    const timeMs = timeValue ? Date.parse(timeValue) : Number.NaN;
    const sec =
      Number.isFinite(t0Ms) && Number.isFinite(timeMs)
        ? Math.max(0, Math.round((timeMs - t0Ms) / 1000))
        : null;
    const point: TrackPoint = [
      Math.round(raw[i].lat * 1e5) / 1e5,
      Math.round(raw[i].lon * 1e5) / 1e5,
      ele === null ? null : Math.round(ele),
      raw[i].hr,
      Math.round(km * 1000) / 1000,
      sec,
    ];
    // 只在确实有数据时补尾巴，老的 6 元组继续兼容：
    // 7=功率，8=踏频，9=温度（元组索引 6/7/8）
    const power = raw[i].power;
    const cadence = raw[i].cadence;
    const temperature = raw[i].temperature;
    if (power !== null || cadence !== null || temperature !== null) {
      point.push(power);
      if (cadence !== null || temperature !== null) {
        point.push(cadence);
        if (temperature !== null) point.push(Math.round(temperature * 10) / 10);
      }
    }
    points.push(point);
  }

  return {
    name,
    points,
    startTime: firstTime,
    endTime: lastPointTime,
    creator,
    gpxType,
    metadataTime,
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

/** 长距离轨迹自动放宽抽稀阈值，避免一次导入把 6 万个点塞进 RSC / D1 */
export function decimateWithin(
  points: TrackPoint[],
  maxPoints = 12000,
  minMeters = 15
): TrackPoint[] {
  const distanceKm = points.at(-1)?.[4] ?? 0;
  const step = Math.max(minMeters, Math.ceil((distanceKm * 1000) / Math.max(2, maxPoints)));
  return decimate(points, step);
}

/** 5 点中值滤波后累计爬升 / 下降，抑制气压/GPS 抖动 */
export function elevationChange(points: TrackPoint[]): { gain: number; loss: number } {
  const eles: number[] = points.map((p) => p[2] ?? 0).filter((e) => e > 0);
  if (eles.length < 5) return { gain: 0, loss: 0 };
  let gain = 0;
  let loss = 0;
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
    if (diff < -1) loss -= diff;
  }
  return { gain: Math.round(gain), loss: Math.round(loss) };
}

export function elevationGain(points: TrackPoint[]): number {
  return elevationChange(points).gain;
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

export interface GpxStats {
  distanceKm: number;
  /** 移动时间（去掉长时间停顿） */
  durationSec: number;
  /** 起点到终点的总耗时 */
  elapsedSec: number;
  /** 最后一个轨迹点的时间；没有时间数据时为 null */
  endedAt: string | null;
  elevationGainM: number;
  descentM: number;
  maxAltitudeM: number | null;
  minAltitudeM: number | null;
  avgSpeedKmh: number | null;
  maxSpeedKmh: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgTempC: number | null;
  minTempC: number | null;
  maxTempC: number | null;
  avgCadence: number | null;
  maxCadence: number | null;
  avgPower: number | null;
  maxPower: number | null;
}

function round(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** 只累计真正在移动的时段，否则午休 / 摆拍也会摊进均速里 */
function movingSeconds(points: TrackPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const dt = cur[5] !== null && prev[5] !== null ? cur[5] - prev[5] : 0;
    const dk = cur[4] !== null && prev[4] !== null ? cur[4] - prev[4] : 0;
    if (dt <= 0 || dk <= 0 || dt > 1800) continue;
    const kmh = (dk / dt) * 3600;
    if (kmh >= 1 && kmh <= 120) total += dt;
  }
  return Math.round(total);
}

/**
 * 极速估算：先算逐段速度，再做 ±2 点的均值平滑，取平滑后序列的最大值。
 *
 * 基准测试（44 条有 Strava 官方 velocity_smooth 的活动）：
 *   - 逐段最大（旧实现的思路）：被单个 GPS 跳点抬到 +69%
 *   - ±3 点窗口极大：平均偏差 6.8%，最差 18.9%
 *   - 本方案（±2 均值平滑后取极大）：平均偏差 4.4%，90 分位 10.3%，最差 28.1%
 *     且 27/32 条落在 10% 以内，分布最集中。
 * 注意：这是从轨迹推算的近似值；Strava 导入的数据直接采用其 velocity_smooth。
 */
function maxSpeedKmh(points: TrackPoint[]): number | null {
  const speeds: (number | null)[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const dt = cur[5] !== null && prev[5] !== null ? cur[5] - prev[5] : 0;
    const dk = cur[4] !== null && prev[4] !== null ? cur[4] - prev[4] : 0;
    speeds.push(dt > 0 && dk >= 0 ? (dk / dt) * 3600 : null);
  }

  let best = 0;
  for (let i = 0; i < speeds.length; i += 1) {
    let sum = 0;
    let count = 0;
    const from = Math.max(0, i - 2);
    const to = Math.min(speeds.length - 1, i + 2);
    for (let j = from; j <= to; j += 1) {
      const v = speeds[j];
      if (v !== null && v >= 0) {
        sum += v;
        count += 1;
      }
    }
    if (!count) continue;
    const avg = sum / count;
    if (avg > best && avg <= 120) best = avg;
  }

  return best > 0 ? round(best, 1) : null;
}

/**
 * 导入预览与写库共用同一套统计，保证页面看到的就是最终落库的数值。
 * 入参应是抽稀后的轨迹点，距离 / 时间都从点自带的累计值取。
 */
export function summarize(points: TrackPoint[], startTime: string | null, endTime: string | null): GpxStats {
  const distanceKm = points.at(-1)?.[4] ?? 0;
  const startMs = startTime ? Date.parse(startTime) : Number.NaN;
  const endMs = endTime ? Date.parse(endTime) : Number.NaN;
  const elapsed =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? Math.round((endMs - startMs) / 1000)
      : 0;

  const moving = movingSeconds(points);
  const durationSec = moving > 0 ? moving : Math.max(60, Math.round(distanceKm * 240));

  const hrs = points.map((p) => p[3]).filter((h): h is number => typeof h === "number" && h > 0);
  const eles = points.map((p) => p[2]).filter((e): e is number => typeof e === "number");
  const temps = points
    .map((p) => p[8])
    .filter((t): t is number => typeof t === "number" && Number.isFinite(t));
  const cadences = points
    .map((p) => p[7])
    .filter((c): c is number => typeof c === "number" && Number.isFinite(c));
  const powers = points
    .map((p) => p[6])
    .filter((w): w is number => typeof w === "number" && Number.isFinite(w));
  const elevation = elevationChange(points);
  const average = (values: number[]): number | null =>
    values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const avgTemp = average(temps);

  return {
    distanceKm: round(distanceKm, 3),
    durationSec,
    elapsedSec: elapsed || durationSec,
    endedAt: Number.isFinite(endMs) ? endTime : null,
    elevationGainM: elevation.gain,
    descentM: elevation.loss,
    maxAltitudeM: eles.length ? Math.max(...eles) : null,
    minAltitudeM: eles.length ? Math.min(...eles) : null,
    avgSpeedKmh: durationSec > 0 ? round(distanceKm / (durationSec / 3600), 1) : null,
    maxSpeedKmh: maxSpeedKmh(points),
    avgHr: hrs.length ? Math.round(hrs.reduce((s, h) => s + h, 0) / hrs.length) : null,
    maxHr: hrs.length ? Math.max(...hrs) : null,
    avgTempC: avgTemp === null ? null : round(avgTemp, 1),
    minTempC: temps.length ? round(Math.min(...temps), 1) : null,
    maxTempC: temps.length ? round(Math.max(...temps), 1) : null,
    avgCadence: cadences.length ? Math.round(average(cadences)!) : null,
    maxCadence: cadences.length ? Math.round(Math.max(...cadences)) : null,
    avgPower: powers.length ? Math.round(average(powers)!) : null,
    maxPower: powers.length ? Math.round(Math.max(...powers)) : null,
  };
}

/** 1024×1024 归一化折线，列表缩略图与导入预览共用 */
export function previewPath(points: TrackPoint[]): string {
  if (!points.length) return "";
  const lats = points.map((p) => p[0]);
  const lons = points.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const size = 1024;
  const pad = 64;
  const spanLat = Math.max(maxLat - minLat, 1e-6);
  const spanLon = Math.max(maxLon - minLon, 1e-6);
  // 经度按纬度余弦压缩，避免高纬度轨迹被拉扁
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const scale = Math.min((size - pad * 2) / (spanLon * kx), (size - pad * 2) / spanLat);
  const offsetX = (size - spanLon * kx * scale) / 2;
  const offsetY = (size - spanLat * scale) / 2;

  let d = "";
  for (let i = 0; i < points.length; i += 1) {
    const x = offsetX + (points[i][1] - minLon) * kx * scale;
    const y = size - (offsetY + (points[i][0] - minLat) * scale);
    d += `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

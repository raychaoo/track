import type { TrackPoint } from "@/lib/types";

export interface Split {
  index: number;
  /** 该段起始公里数（含） */
  startKm: number;
  /** 该段结束公里数（按实际距离收敛，不含） */
  endKm: number;
  /** 展示用区间，如 0–10 km */
  label: string;
  /** 该段实际距离，km */
  km: number;
  seconds: number;
  elevGain: number;
  avgHr: number | null;
  /** km/h */
  speed: number;
}

/** 距离小于这个值的末尾碎片不单独成段 */
const MIN_SEGMENT_KM = 0.05;

function formatKm(km: number): string {
  return Number.isInteger(km) ? String(km) : km.toFixed(1);
}

/**
 * 按距离切片：每 stepKm 公里一段。
 * 逐点累加段内距离 / 时间 / 爬升，比“翻整公里数”更贴近真实采样，
 * 也支持 1 / 5 / 10 公里等不同粒度。
 */
export function computeSplits(points: TrackPoint[], stepKm = 1): Split[] {
  const step = Math.max(0.2, stepKm);
  const timed = points.filter((p) => p[4] !== null && p[5] !== null);
  if (timed.length < 3) return [];

  const lastKm = timed[timed.length - 1][4] as number;
  const firstKm = timed[0][4] as number;
  const firstSec = timed[0][5] as number;
  const lastSec = timed[timed.length - 1][5] as number;
  const overallKmh =
    lastSec > firstSec && lastKm > firstKm
      ? (lastKm - firstKm) / ((lastSec - firstSec) / 3600)
      : null;

  interface Bucket {
    dist: number;
    time: number;
    gain: number;
    hrWeighted: number;
    hrWeight: number;
  }
  const buckets = new Map<number, Bucket>();

  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    if (prev[4] === null || cur[4] === null) continue;

    const segKm = cur[4] - prev[4];
    if (!(segKm > 0)) continue;

    const prevSec = prev[5];
    const curSec = cur[5];
    const segSec =
      prevSec !== null && curSec !== null && curSec > prevSec
        ? curSec - prevSec
        : overallKmh
          ? (segKm / overallKmh) * 3600
          : 0;

    const gain = Math.max(0, (cur[2] ?? 0) - (prev[2] ?? 0));
    const idx = Math.floor(((prev[4] + cur[4]) / 2) / step);
    const bucket = buckets.get(idx) ?? {
      dist: 0,
      time: 0,
      gain: 0,
      hrWeighted: 0,
      hrWeight: 0,
    };
    bucket.dist += segKm;
    bucket.time += segSec;
    bucket.gain += gain;
    if (cur[3] !== null) {
      // 心率按距离加权，比按点数平均更接近真实体验
      bucket.hrWeighted += cur[3] * segKm;
      bucket.hrWeight += segKm;
    }
    buckets.set(idx, bucket);
  }

  const rows = [...buckets.entries()]
    .filter(([, b]) => b.dist >= MIN_SEGMENT_KM)
    .sort((a, b) => a[0] - b[0]);

  return rows.map(([idx, b], position) => {
    const startKm = idx * step;
    const endKm = Math.min(lastKm, startKm + step);
    const seconds = Math.round(b.time);
    return {
      index: position + 1,
      startKm,
      endKm,
      label: `${formatKm(startKm)}–${formatKm(endKm)} km`,
      km: b.dist,
      seconds,
      elevGain: Math.round(b.gain),
      avgHr: b.hrWeight > 0 ? Math.round(b.hrWeighted / b.hrWeight) : null,
      speed: seconds > 0 ? b.dist / (seconds / 3600) : 0,
    };
  });
}

export function formatSplitTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

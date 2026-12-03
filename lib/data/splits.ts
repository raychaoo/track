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

/**
 * 分段预计算：导入时算一次，详情页只做解码。
 *
 * 之前详情页对 1/5/10km 各跑一遍 computeSplits（三条轨迹共 4 次全量遍历），
 * 每次请求都要重算。落库改成「只存数组」的形式：label / speed 这类展示文案
 * 由 decodeSplits 现场推导，字段一改也不会和历史数据打架。
 */
export const SPLIT_STEPS = [1, 5, 10] as const;

/** 单个步长的分段数组：a=段起点km，d=段内实际距离km，s=用时秒，g=爬升m，h=均心率 */
export interface EncodedSplitStep {
  a: number[];
  d: number[];
  s: number[];
  g: number[];
  h: (number | null)[];
}

export interface EncodedSplits {
  /** 编码版本：分段规则或心率配置变化时升版本，解码侧按版本降级 */
  v: 1;
  /** 末点累计公里数，用来收敛最后一段的 endKm */
  total: number;
  /** key 是步长（"1" / "5" / "10"） */
  steps: Record<string, EncodedSplitStep>;
}

const roundTo = (value: number, digits: number): number => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

/** 一次算出多种步长的分段（本地开发 / 脚本用，正式路径是导入时 encode） */
export function computeSplitGroups(
  points: TrackPoint[],
  steps: readonly number[] = SPLIT_STEPS
): Record<number, Split[]> {
  const out: Record<number, Split[]> = {};
  for (const step of steps) out[step] = computeSplits(points, step);
  return out;
}

/** 由全量 / 抽稀点算三种步长的分段，压成纯数组 */
export function encodeSplits(
  points: TrackPoint[],
  steps: readonly number[] = SPLIT_STEPS
): EncodedSplits {
  const total = points.at(-1)?.[4] ?? 0;
  const out: Record<string, EncodedSplitStep> = {};

  for (const [key, rows] of Object.entries(computeSplitGroups(points, steps))) {
    out[key] = {
      a: rows.map((row) => roundTo(row.startKm, 3)),
      d: rows.map((row) => roundTo(row.km, 3)),
      s: rows.map((row) => row.seconds),
      g: rows.map((row) => row.elevGain),
      h: rows.map((row) => row.avgHr),
    };
  }

  return { v: 1, total: roundTo(total, 3), steps: out };
}

/** 还原成 SplitsPanel 直接能用的结构；数据不合法时返回空对象而不是抛错 */
export function decodeSplits(
  encoded: EncodedSplits | null | undefined
): Record<number, Split[]> {
  if (!encoded || encoded.v !== 1 || !encoded.steps) return {};

  const total = Number(encoded.total) || 0;
  const out: Record<number, Split[]> = {};

  for (const [key, raw] of Object.entries(encoded.steps)) {
    const step = Number(key);
    if (!Number.isFinite(step) || step <= 0) continue;
    if (!raw || !Array.isArray(raw.a)) continue;

    const count = raw.a.length;
    if (!count) {
      out[step] = [];
      continue;
    }

    out[step] = raw.a.map((startKm, i) => {
      const seconds = Math.round(Number(raw.s[i]) || 0);
      const dist = Number(raw.d[i]) || 0;
      const endKm = Math.min(total, startKm + step);
      return {
        index: i + 1,
        startKm,
        endKm,
        label: `${formatKm(startKm)}–${formatKm(endKm)} km`,
        km: dist,
        seconds,
        elevGain: Math.round(Number(raw.g[i]) || 0),
        avgHr: typeof raw.h[i] === "number" ? raw.h[i] : null,
        speed: seconds > 0 ? dist / (seconds / 3600) : 0,
      };
    });
  }

  return out;
}

export function formatSplitTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

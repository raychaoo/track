import type { TrackPoint } from "@/lib/types";

/**
 * 详情页「轨迹数据剖面」的数据层。
 * 原始 TrackPoint 只有海拔 / 心率，速度和坡度由 km + sec / ele 推导；
 * 功率 / 踏频来自 GPX extensions（老数据没有就不出这一项）。
 */

export type ProfileKey = "speed" | "power" | "cadence" | "temp" | "hr" | "grad" | "ele";

interface ProfileMeta {
  label: string;
  unit: string;
  /** 用 CSS 变量，深浅色主题各有一套色值 */
  color: string;
  digits: number;
}

export const PROFILE_ORDER: ProfileKey[] = [
  "speed",
  "power",
  "cadence",
  "temp",
  "hr",
  "grad",
  "ele",
];

export const PROFILE_META: Record<ProfileKey, ProfileMeta> = {
  speed: { label: "速度", unit: "km/h", color: "var(--series-speed, #fc4c02)", digits: 1 },
  power: { label: "功率", unit: "W", color: "var(--series-power, #7c5cf0)", digits: 0 },
  cadence: { label: "踏频", unit: "rpm", color: "var(--series-cadence, #0f8b7e)", digits: 0 },
  temp: { label: "温度", unit: "°C", color: "var(--series-temp, #e0a11b)", digits: 1 },
  hr: { label: "心率", unit: "bpm", color: "var(--series-hr, #d9264a)", digits: 0 },
  grad: { label: "坡度", unit: "%", color: "var(--series-grad, #7d8f6d)", digits: 1 },
  ele: { label: "海拔", unit: "m", color: "var(--series-ele, #2d6cdf)", digits: 0 },
};

export interface ProfileSeries extends ProfileMeta {
  key: ProfileKey;
  /** 与 points 等长，缺测处为 null */
  values: (number | null)[];
  min: number;
  max: number;
  avg: number;
  /** 画图时的纵轴范围：速度 / 功率从 0 起，坡度以 0 对称且至少 ±5%，避免把噪声拉满整高 */
  domain: [number, number];
}

export interface DistanceAxis {
  /** 每个点的累计公里数，缺测时沿用上一个值 */
  kms: number[];
  totalKm: number;
}

function isNum(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 沿距离整理横轴；没有累计里程时退化成按点均分 */
export function distanceAxis(points: TrackPoint[], distanceKm: number): DistanceAxis {
  let last = 0;
  const kms: number[] = new Array(points.length);
  for (let i = 0; i < points.length; i += 1) {
    const km = points[i][4];
    if (isNum(km)) last = km;
    kms[i] = last;
  }
  let totalKm = points.length ? kms[points.length - 1] : 0;
  if (!(totalKm > 0.001) && distanceKm > 0.001) {
    const span = Math.max(1, points.length - 1);
    for (let i = 0; i < points.length; i += 1) kms[i] = (i / span) * distanceKm;
    totalKm = distanceKm;
  }
  return { kms, totalKm: totalKm > 0.001 ? totalKm : 1 };
}

/** 3 点滑动平均，跳过缺测，压掉单点毛刺 */
function smooth(values: (number | null)[]): (number | null)[] {
  return values.map((value, i) => {
    if (!isNum(value)) return null;
    let sum = 0;
    let count = 0;
    for (let j = i - 1; j <= i + 1; j += 1) {
      const v = values[j];
      if (isNum(v)) {
        sum += v;
        count += 1;
      }
    }
    return count ? sum / count : null;
  });
}

/**
 * 每点速度：以该点为中心取前后各 ~60m 的窗口算平均速度，
 * 比相邻两点直接相除稳得多，也不会被一次 GPS 漂移带飞。
 * 抽稀过的轨迹点距可能几百米，窗口至少覆盖 1.5 个点距。
 */
function deriveSpeed(points: TrackPoint[], kms: number[], spacingKm: number): (number | null)[] {
  const n = points.length;
  const halfKm = Math.max(0.06, spacingKm * 1.5);
  const out: (number | null)[] = new Array(n).fill(null);

  for (let i = 0; i < n; i += 1) {
    if (!isNum(points[i][5])) continue;
    let a = i;
    while (a > 0 && (kms[i] - kms[a] < halfKm || !isNum(points[a][5]))) a -= 1;
    let b = i;
    while (b < n - 1 && (kms[b] - kms[i] < halfKm || !isNum(points[b][5]))) b += 1;

    const secA = points[a][5];
    const secB = points[b][5];
    const dist = kms[b] - kms[a];
    if (!isNum(secA) || !isNum(secB) || b <= a || dist <= 0.001) continue;
    const dt = secB - secA;
    if (dt <= 0) continue;
    out[i] = clamp((dist / dt) * 3600, 0, 120);
  }

  return smooth(smooth(out)).map((v) => (v === null ? null : Math.round(v * 10) / 10));
}

/** 海拔先做距离窗平均，避免单点气压 / GPS 抖动制造假峰（稀疏点同样自适应） */
function smoothElevation(
  points: TrackPoint[],
  kms: number[],
  spacingKm: number
): (number | null)[] {
  const n = points.length;
  const halfKm = Math.max(0.03, spacingKm * 1.25);
  const out: (number | null)[] = new Array(n).fill(null);

  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    let count = 0;
    for (let j = i; j >= 0 && kms[i] - kms[j] <= halfKm; j -= 1) {
      const ele = points[j][2];
      if (isNum(ele)) {
        sum += ele;
        count += 1;
      }
    }
    for (let j = i + 1; j < n && kms[j] - kms[i] <= halfKm; j += 1) {
      const ele = points[j][2];
      if (isNum(ele)) {
        sum += ele;
        count += 1;
      }
    }
    if (count) out[i] = sum / count;
  }
  return out;
}

/** 坡度：前后各取 ~100m 的平滑海拔差，短距离会自动收窄窗口 */
function deriveGrade(
  points: TrackPoint[],
  kms: number[],
  eles: (number | null)[],
  spacingKm: number
): (number | null)[] {
  const n = points.length;
  const out: (number | null)[] = new Array(n).fill(null);
  const halfKm = Math.max(0.1, spacingKm * 2);
  const minSpan = halfKm * 1.2;

  for (let i = 0; i < n; i += 1) {
    if (!isNum(eles[i]) || !isNum(points[i][2])) continue;
    let a = i;
    while (a > 0 && (kms[i] - kms[a] < halfKm || !isNum(eles[a]))) a -= 1;
    let b = i;
    while (b < n - 1 && (kms[b] - kms[i] < halfKm || !isNum(eles[b]))) b += 1;

    const eleA = eles[a];
    const eleB = eles[b];
    const span = kms[b] - kms[a];
    if (!isNum(eleA) || !isNum(eleB) || span < minSpan) continue;
    out[i] = clamp(((eleB - eleA) / (span * 1000)) * 100, -30, 30);
  }

  return smooth(smooth(out)).map((v) => (v === null ? null : Math.round(v * 10) / 10));
}

function numericSeries(values: (number | null)[], digits: number, smoothIt = true) {
  const base = values.map((v) => (isNum(v) ? v : null));
  const result = smoothIt ? smooth(base) : base;
  const factor = 10 ** digits;
  return result.map((v) => (v === null ? null : Math.round(v * factor) / factor));
}

function buildSeries(key: ProfileKey, values: (number | null)[]): ProfileSeries | null {
  const finite = values.filter(isNum);
  if (finite.length < 2) return null;

  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const v of finite) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }

  // 全 0 的心率 / 功率 / 踏频视作未记录；坡度需要有起伏才值得画
  if (key === "grad") {
    if (max - min < 0.5) return null;
  } else if (key === "speed") {
    if (max <= 0.5) return null;
  } else if (key === "power" || key === "cadence" || key === "hr") {
    if (max <= 0) return null;
  }

  const meta = PROFILE_META[key];
  const span = max - min;
  let domain: [number, number];
  if (key === "grad") {
    const reach = Math.max(5, Math.abs(min), Math.abs(max)) * 1.05;
    domain = [-reach, reach];
  } else if (key === "speed" || key === "power" || key === "cadence") {
    domain = [0, Math.max(1, max * 1.08)];
  } else if (key === "ele") {
    const pad = Math.max(1, span * 0.04);
    domain = [min - pad, max + pad];
  } else {
    const pad = Math.max(3, span * 0.06);
    domain = [min - pad, max + pad];
  }

  return {
    key,
    ...meta,
    values,
    min,
    max,
    avg: sum / finite.length,
    domain,
  };
}

export function buildProfileSeries(points: TrackPoint[], distanceKm: number): ProfileSeries[] {
  if (points.length < 2) return [];
  const { kms, totalKm } = distanceAxis(points, distanceKm);
  const spacingKm = totalKm / Math.max(1, points.length - 1);
  const eles = smoothElevation(points, kms, spacingKm);

  const candidates: Record<ProfileKey, (number | null)[]> = {
    speed: deriveSpeed(points, kms, spacingKm),
    power: numericSeries(
      points.map((p) => (isNum(p[6]) ? p[6] : null)),
      0
    ),
    cadence: numericSeries(
      points.map((p) => (isNum(p[7]) ? p[7] : null)),
      0
    ),
    temp: numericSeries(
      points.map((p) => (isNum(p[8]) ? p[8] : null)),
      1
    ),
    hr: numericSeries(
      points.map((p) => (isNum(p[3]) && p[3] > 0 ? p[3] : null)),
      0,
      false
    ),
    grad: deriveGrade(points, kms, eles, spacingKm),
    // 海拔展示用原始值，保证最高点与「最高海拔」指标一致；平滑值只给坡度用
    ele: numericSeries(
      points.map((p) => (isNum(p[2]) ? p[2] : null)),
      0,
      false
    ),
  };

  return PROFILE_ORDER.map((key) => buildSeries(key, candidates[key])).filter(
    (s): s is ProfileSeries => s !== null
  );
}

import type { TrackPoint } from "@/lib/types";

export type ColorMode = "sport" | "ele" | "hr" | "speed";

export const SPORT_COLOR: Record<string, string> = {
  cycling: "#c0674a",
  hiking: "#6e7a55",
  other: "#5e7480",
};

/** 海拔：低处绿 → 中段沙 → 高处珊瑚 */
const ELE_STOPS = ["#6e7a55", "#b08a4f", "#dd7454"];
/** 心率：低心率冷灰 → 中段蓝 → 高心率红 */
const HR_STOPS = ["#9b9588", "#5e7480", "#c0674a"];
/** 速度：慢 → 快 */
const SPEED_STOPS = ["#8ca3b0", "#b08a4f", "#dd7454"];

function lerp(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const mix = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `#${mix.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function ramp(stops: string[], t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  return lerp(stops[idx], stops[idx + 1], scaled - idx);
}

export interface ColorRange {
  min: number;
  max: number;
}

/** 由相邻点的 km / sec 推每点速度（km/h），再做 3 点滑动平均压毛刺 */
export function speedSeries(points: TrackPoint[]): (number | null)[] {
  const raw: (number | null)[] = new Array(points.length).fill(null);
  for (let i = 1; i < points.length; i += 1) {
    const km0 = points[i - 1][4];
    const km1 = points[i][4];
    const s0 = points[i - 1][5];
    const s1 = points[i][5];
    if (km0 === null || km1 === null || s0 === null || s1 === null) continue;
    const dt = s1 - s0;
    const dk = km1 - km0;
    if (dt <= 0 || dk <= 0) continue;
    raw[i] = (dk / dt) * 3600;
  }

  return raw.map((value, i) => {
    if (value === null) return null;
    const window = [raw[i - 1], raw[i], raw[i + 1]].filter(
      (v): v is number => v !== null && Number.isFinite(v)
    );
    if (!window.length) return null;
    return window.reduce((s, v) => s + v, 0) / window.length;
  });
}

/** 每种模式对应的数值序列（用于取范围 / 取色） */
export function valueSeries(points: TrackPoint[], mode: ColorMode): (number | null)[] {
  if (mode === "ele") return points.map((p) => p[2]);
  if (mode === "hr") return points.map((p) => p[3]);
  if (mode === "speed") return speedSeries(points);
  return points.map(() => null);
}

export function rangeOf(values: (number | null)[]): ColorRange {
  const nums = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (!nums.length) return { min: 0, max: 0 };
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

export function colorForValue(
  mode: ColorMode,
  value: number | null,
  range: ColorRange,
  sport: string
): string {
  if (mode === "sport" || value === null || !Number.isFinite(value)) {
    return SPORT_COLOR[sport] ?? SPORT_COLOR.other;
  }
  const span = range.max - range.min || 1;
  const stops = mode === "ele" ? ELE_STOPS : mode === "hr" ? HR_STOPS : SPEED_STOPS;
  return ramp(stops, (value - range.min) / span);
}

export { ELE_STOPS, HR_STOPS, SPEED_STOPS };

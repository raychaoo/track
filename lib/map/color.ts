import type { TrackPoint } from "@/lib/types";

export type ColorMode = "sport" | "ele" | "hr";

const SPORT_COLOR: Record<string, string> = {
  cycling: "#c0674a",
  hiking: "#6e7a55",
  other: "#5e7480",
};

/** 海拔渐变：低处绿 → 中段沙 → 高处珊瑚 */
const ELE_STOPS = ["#6e7a55", "#b08a4f", "#dd7454"];
/** 心率渐变：低心率冷灰 → 中段蓝 → 高心率红 */
const HR_STOPS = ["#9b9588", "#5e7480", "#c0674a"];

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

export function valueRange(points: TrackPoint[], mode: ColorMode): ColorRange {
  const idx = mode === "ele" ? 2 : 3;
  const values = points
    .map((p) => p[idx])
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!values.length) return { min: 0, max: 0 };
  return { min: Math.min(...values), max: Math.max(...values) };
}

export function segmentColor(
  point: TrackPoint,
  mode: ColorMode,
  range: ColorRange,
  sport: string
): string {
  if (mode === "sport") return SPORT_COLOR[sport] ?? SPORT_COLOR.other;
  const idx = mode === "ele" ? 2 : 3;
  const value = point[idx];
  if (typeof value !== "number") return SPORT_COLOR[sport] ?? SPORT_COLOR.other;
  const span = range.max - range.min || 1;
  return ramp(mode === "ele" ? ELE_STOPS : HR_STOPS, (value - range.min) / span);
}

export { SPORT_COLOR, ELE_STOPS, HR_STOPS };

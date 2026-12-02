import type { TrackPoint } from "@/lib/types";

export interface Split {
  index: number;
  label: string;
  km: number;
  seconds: number;
  elevGain: number;
  avgHr: number | null;
  /** km/h */
  speed: number;
}

/** 按整公里切分段：时间差来自点上的 sec，爬升用相邻点的正增量累加 */
export function computeSplits(points: TrackPoint[]): Split[] {
  const withTime = points.filter((p) => p[4] !== null);
  if (withTime.length < 3) return [];

  const splits: Split[] = [];
  let startSec: number | null = null;
  let kmStart = 0;
  let elev = 0;
  let hrSum = 0;
  let hrCount = 0;
  let index = 1;

  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const km = cur[4];
    if (km === null) continue;

    if (startSec === null && cur[5] !== null) startSec = cur[5];
    const dEle = (cur[2] ?? 0) - (prev[2] ?? 0);
    if (dEle > 0) elev += dEle;
    if (cur[3] !== null) {
      hrSum += cur[3];
      hrCount += 1;
    }

    if (km >= index) {
      const seconds = cur[5] !== null && startSec !== null ? Math.max(1, cur[5] - startSec) : 0;
      splits.push({
        index,
        label: `${index} km`,
        km: 1,
        seconds,
        elevGain: Math.round(elev),
        avgHr: hrCount ? Math.round(hrSum / hrCount) : null,
        speed: seconds > 0 ? 3600 / seconds : 0,
      });
      index += 1;
      startSec = cur[5];
      kmStart = km;
      elev = 0;
      hrSum = 0;
      hrCount = 0;
    }

    // 收尾：最后一段不足 1km 也要显示
    if (i === points.length - 1 && km > kmStart) {
      const seconds = cur[5] !== null && startSec !== null ? Math.max(1, cur[5] - startSec) : 0;
      const partial = km - kmStart;
      splits.push({
        index,
        label: `${partial.toFixed(1)} km`,
        km: partial,
        seconds,
        elevGain: Math.round(elev),
        avgHr: hrCount ? Math.round(hrSum / hrCount) : null,
        speed: seconds > 0 ? (partial * 3600) / seconds : 0,
      });
    }
  }

  return splits;
}

export function formatSplitTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

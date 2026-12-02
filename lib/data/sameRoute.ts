import { haversineKm } from "@/lib/map/geo";
import type { TrackPoint } from "@/lib/types";

export interface RouteLike {
  slug: string;
  title: string;
  sport: string;
  startedAt: string;
  distanceKm: number;
  points: TrackPoint[];
}

export interface SameRouteMatch {
  slug: string;
  title: string;
  date: string;
  distanceKm: number;
  durationSec: number;
  avgSpeed: number;
  avgHr: number | null;
}

function startOf(route: RouteLike): [number, number] | null {
  const p = route.points[0];
  return p ? [p[0], p[1]] : null;
}

function avgSpeedOf(route: RouteLike): number {
  const pts = route.points;
  const dist = pts.at(-1)?.[4] ?? 0;
  const sec = pts.at(-1)?.[5] ?? 0;
  return sec > 0 ? (dist / sec) * 3600 : 0;
}

function avgHrOf(route: RouteLike): number | null {
  const hrs = route.points.map((p) => p[3]).filter((h): h is number => typeof h === "number");
  if (!hrs.length) return null;
  return Math.round(hrs.reduce((s, h) => s + h, 0) / hrs.length);
}

/**
 * 同路线匹配：起点 ≤ 600m、距离误差 ±15%、同运动类型。
 * 用起点而不是整条轨迹，是为了容忍同一条路线的早晚差异（绕路、红绿灯）。
 */
export function findSameRoute(
  routes: RouteLike[],
  current: RouteLike,
  opts: { startToleranceKm?: number; distanceTolerance?: number } = {}
): SameRouteMatch[] {
  const startTolerance = opts.startToleranceKm ?? 0.6;
  const tolerance = opts.distanceTolerance ?? 0.15;
  const start = startOf(current);
  if (!start) return [];

  return routes
    .filter((r) => r.slug !== current.slug && r.sport === current.sport)
    .filter((r) => {
      const s = startOf(r);
      if (!s) return false;
      if (haversineKm(start[0], start[1], s[0], s[1]) > startTolerance) return false;
      const delta = Math.abs(r.distanceKm - current.distanceKm) / Math.max(1, current.distanceKm);
      return delta <= tolerance;
    })
    .map((r) => ({
      slug: r.slug,
      title: r.title,
      date: r.startedAt.slice(0, 10),
      distanceKm: (r.points.at(-1)?.[4] ?? r.distanceKm) as number,
      durationSec: (r.points.at(-1)?.[5] ?? 0) as number,
      avgSpeed: avgSpeedOf(r),
      avgHr: avgHrOf(r),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** 把两条轨迹按公里刻度对齐，返回每个刻度的用时差（负数 = 当前更快） */
export function compareAtKm(
  current: TrackPoint[],
  ghost: TrackPoint[],
  stepKm = 5
): { km: number; currentSec: number | null; ghostSec: number | null; deltaSec: number | null }[] {
  const total = Math.min(
    current.at(-1)?.[4] ?? 0,
    ghost.at(-1)?.[4] ?? 0
  );
  if (total <= 0) return [];

  const timeAt = (points: TrackPoint[], km: number): number | null => {
    for (let i = 1; i < points.length; i += 1) {
      const prev = points[i - 1];
      const cur = points[i];
      const dk0 = prev[4];
      const dk1 = cur[4];
      const s0 = prev[5];
      const s1 = cur[5];
      if (dk0 === null || dk1 === null || s0 === null || s1 === null) continue;
      if (dk0 <= km && dk1 >= km) {
        const t = (km - dk0) / Math.max(1e-6, dk1 - dk0);
        return s0 + (s1 - s0) * t;
      }
    }
    return null;
  };

  const marks: { km: number; currentSec: number | null; ghostSec: number | null; deltaSec: number | null }[] = [];
  for (let km = stepKm; km <= total; km += stepKm) {
    const a = timeAt(current, km);
    const b = timeAt(ghost, km);
    marks.push({
      km,
      currentSec: a,
      ghostSec: b,
      deltaSec: a !== null && b !== null ? a - b : null,
    });
  }
  return marks;
}

/** 同路线 cohort：用于 EF 这类“同一条路线上比”的指标 */
export function sameRouteKey(route: { location?: string | null; distanceKm: number }): string {
  return `${route.location ?? "?"}|${Math.round(route.distanceKm)}`;
}

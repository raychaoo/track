import type { ActivitySummary, OverviewStats, Sport } from "@/lib/types";

export interface Filters {
  year?: string | null;
  sport?: Sport | "all";
}

export function filterActivities(
  list: ActivitySummary[],
  { year, sport }: Filters
): ActivitySummary[] {
  return list.filter((a) => {
    if (year && !a.startedAt.startsWith(year)) return false;
    if (sport && sport !== "all" && a.sport !== sport) return false;
    return true;
  });
}

export function listYears(list: ActivitySummary[]): string[] {
  const years = new Set(list.map((a) => a.startedAt.slice(0, 4)));
  return [...years].sort((a, b) => Number(b) - Number(a));
}

export function computeOverview(list: ActivitySummary[]): OverviewStats {
  let totalDistance = 0;
  let totalDuration = 0;
  let totalElevation = 0;
  let hrWeighted = 0;
  let hrDuration = 0;

  let longest: ActivitySummary | null = null;
  let fastest: ActivitySummary | null = null;
  let highestHr: ActivitySummary | null = null;
  let highestAltitude: ActivitySummary | null = null;

  for (const a of list) {
    totalDistance += a.distanceKm;
    totalDuration += a.durationSec;
    totalElevation += a.elevationGainM ?? 0;
    if (a.avgHr != null && a.durationSec > 0) {
      hrWeighted += a.avgHr * a.durationSec;
      hrDuration += a.durationSec;
    }
    if (!longest || a.distanceKm > longest.distanceKm) longest = a;
    if (!fastest || (a.maxSpeedKmh ?? 0) > (fastest.maxSpeedKmh ?? 0)) fastest = a;
    if (!highestHr || (a.maxHr ?? 0) > (highestHr.maxHr ?? 0)) highestHr = a;
    if (!highestAltitude || (a.maxAltitudeM ?? 0) > (highestAltitude.maxAltitudeM ?? 0)) {
      highestAltitude = a;
    }
  }

  return {
    count: list.length,
    totalDistance,
    totalDuration,
    totalElevation,
    avgHr: hrDuration > 0 ? Math.round(hrWeighted / hrDuration) : 0,
    longest,
    fastest,
    highestHr,
    highestAltitude,
  };
}

export interface MonthSeries {
  values: number[];
  labels: string[];
  keys: string[];
  max: number;
  caption: string;
}

/**
 * 月度里程序列。
 * - 全部年份：取「最近 12 个完整自然月」，当月只跑几天会砸出假低谷，所以不计入。
 * - 指定年份：固定 1–12 月。
 */
export function buildMonthSeries(
  list: ActivitySummary[],
  year?: string | null
): MonthSeries {
  const keys: string[] = [];

  if (!year) {
    const latest = list.reduce((m, a) => (a.startedAt > m ? a.startedAt : m), "");
    const base = latest ? new Date(latest) : new Date();
    const y = base.getUTCFullYear();
    const m = base.getUTCMonth() + 1;
    for (let i = 12; i >= 1; i -= 1) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
    }
  } else {
    for (let m = 1; m <= 12; m += 1) {
      keys.push(`${year}-${String(m).padStart(2, "0")}`);
    }
  }

  const values = keys.map((k) =>
    list
      .filter((a) => a.startedAt.startsWith(k))
      .reduce((s, a) => s + a.distanceKm, 0)
  );

  return {
    values,
    keys,
    labels: keys.map((k) => `${k.slice(2, 4)}.${k.slice(5, 7)}`),
    max: Math.max(0, ...values),
    caption: year ? `${year} 年 · 月度里程` : "月度里程 · 近 12 个月",
  };
}

/** 分类展示顺序：骑行 → 徒步 → 其它 */
const SPORT_ORDER: Sport[] = ["cycling", "hiking", "other"];

/** 只保留真正有数据的运动类型，顺序固定；筛选与图例据此隐藏空分类 */
export function sportsWithData(list: { sport: string }[]): Sport[] {
  const present = new Set(list.map((a) => a.sport));
  return SPORT_ORDER.filter((sport) => present.has(sport));
}

export interface SportShare {
  sport: Sport;
  count: number;
  distanceKm: number;
  elevationGainM: number;
  share: number;
}

export function computeSportBreakdown(list: ActivitySummary[]): SportShare[] {
  const total = list.reduce((s, a) => s + a.distanceKm, 0) || 1;
  const map = new Map<Sport, SportShare>();
  for (const a of list) {
    const cur =
      map.get(a.sport) ??
      { sport: a.sport, count: 0, distanceKm: 0, elevationGainM: 0, share: 0 };
    cur.count += 1;
    cur.distanceKm += a.distanceKm;
    cur.elevationGainM += a.elevationGainM ?? 0;
    map.set(a.sport, cur);
  }
  return [...map.values()]
    .map((s) => ({ ...s, share: s.distanceKm / total }))
    .sort((a, b) => b.distanceKm - a.distanceKm);
}

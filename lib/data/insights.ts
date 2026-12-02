import { HR_CONFIG } from "@/lib/config";
import { computeEf, computeTrimp } from "@/lib/data/metrics";
import type { ActivitySummary } from "@/lib/types";

export interface EfPoint {
  key: string;
  label: string;
  ef: number;
  count: number;
}

/** 按月聚合的效率因子（只算骑行，跑步/徒步的 EF 不可比） */
export function efSeries(list: ActivitySummary[], months = 12): EfPoint[] {
  const cycling = list.filter((a) => a.sport === "cycling" && (a.avgHr ?? 0) > 0);
  if (!cycling.length) return [];

  const keys = [...new Set(cycling.map((a) => a.startedAt.slice(0, 7)))].sort().slice(-months);

  return keys.map((key) => {
    const sub = cycling.filter((a) => a.startedAt.startsWith(key));
    const ef = sub.reduce((s, a) => s + computeEf(a), 0) / sub.length;
    return { key, label: `${Number(key.slice(5, 7))}月`, ef, count: sub.length };
  });
}

export interface LoadWeek {
  key: string;
  label: string;
  load: number;
}

/** 最近 12 周的 TRIMP 负荷（按 ISO 周聚合） */
export function weeklyLoad(list: ActivitySummary[], weeks = 12): LoadWeek[] {
  const latest = list.reduce((m, a) => (a.startedAt > m ? a.startedAt : m), "");
  if (!latest) return [];

  const end = new Date(`${latest.slice(0, 10)}T00:00:00Z`);
  const endMonday = new Date(end.getTime() - ((end.getUTCDay() + 6) % 7) * 86400000);

  const buckets: LoadWeek[] = [];
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const start = new Date(endMonday.getTime() - i * 7 * 86400000);
    buckets.push({
      key: start.toISOString().slice(0, 10),
      label: `${start.getUTCMonth() + 1}/${start.getUTCDate()}`,
      load: 0,
    });
  }

  for (const activity of list) {
    const d = new Date(`${activity.startedAt.slice(0, 10)}T00:00:00Z`);
    const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000);
    const bucket = buckets.find((b) => b.key === monday.toISOString().slice(0, 10));
    if (bucket) bucket.load += computeTrimp(activity);
  }

  return buckets;
}

export interface HrZone {
  name: string;
  range: string;
  min: number;
  max: number;
  seconds: number;
  pct: number;
  color: string;
}

const ZONE_DEFS = [
  { name: "Z1", range: "< 60%", lo: 0.5, hi: 0.6, color: "var(--hiking)" },
  { name: "Z2", range: "60–70%", lo: 0.6, hi: 0.7, color: "#9aa87f" },
  { name: "Z3", range: "70–80%", lo: 0.7, hi: 0.8, color: "var(--ochre)" },
  { name: "Z4", range: "80–90%", lo: 0.8, hi: 0.9, color: "var(--cycling)" },
  { name: "Z5", range: "> 90%", lo: 0.9, hi: 1.2, color: "var(--hr)" },
];

/**
 * 心率区间分布。按点位心率占比折算时长（GPX 没有逐秒采样，
 * 用「该点时长 = 总时长 / 点数」是一个够用的近似）。
 */
export function hrZones(
  routes: { points: [number, number, number | null, number | null, number | null][]; durationSec: number }[]
): HrZone[] {
  const { maxHr } = HR_CONFIG;
  const secs = ZONE_DEFS.map(() => 0);

  for (const route of routes) {
    if (!route.points.length) continue;
    const per = route.durationSec / route.points.length;
    for (const point of route.points) {
      const hr = point[3];
      if (!hr) continue;
      const ratio = hr / maxHr;
      const idx = ZONE_DEFS.findIndex((z) => ratio >= z.lo && ratio < z.hi);
      if (idx >= 0) secs[idx] += per;
    }
  }

  const total = secs.reduce((s, v) => s + v, 0) || 1;
  return ZONE_DEFS.map((z, i) => ({
    name: z.name,
    range: z.range,
    min: z.lo * maxHr,
    max: z.hi * maxHr,
    seconds: secs[i],
    pct: (secs[i] / total) * 100,
    color: z.color,
  }));
}

export interface ClimbBucket {
  key: string;
  label: string;
  hint: string;
  count: number;
  distanceKm: number;
  avgSpeed: number;
  avgHr: number;
  color: string;
}

/** 爬坡密度：爬升 / 距离（m/km） */
export function climbBuckets(list: ActivitySummary[]): ClimbBucket[] {
  const defs = [
    { key: "flat", label: "平路", hint: "< 8 m/km", test: (g: number) => g < 8, color: "var(--hiking)" },
    { key: "rolling", label: "起伏", hint: "8–15 m/km", test: (g: number) => g >= 8 && g < 15, color: "var(--ochre)" },
    { key: "climb", label: "爬坡", hint: "> 15 m/km", test: (g: number) => g >= 15, color: "var(--cycling)" },
  ];

  return defs.map((d) => {
    const sub = list.filter((a) => {
      const gradient = a.distanceKm > 0 ? (a.elevationGainM ?? 0) / a.distanceKm : 0;
      return d.test(gradient);
    });
    const speedSub = sub.filter((a) => (a.avgSpeedKmh ?? 0) > 0);
    const hrSub = sub.filter((a) => (a.avgHr ?? 0) > 0);
    return {
      key: d.key,
      label: d.label,
      hint: d.hint,
      count: sub.length,
      distanceKm: sub.reduce((s, a) => s + a.distanceKm, 0),
      avgSpeed: speedSub.length
        ? speedSub.reduce((s, a) => s + (a.avgSpeedKmh ?? 0), 0) / speedSub.length
        : 0,
      avgHr: hrSub.length ? hrSub.reduce((s, a) => s + (a.avgHr ?? 0), 0) / hrSub.length : 0,
      color: d.color,
    };
  });
}

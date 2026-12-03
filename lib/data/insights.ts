import { HR_CONFIG } from "@/lib/config";
import { computeEf, computeTrimp } from "@/lib/data/metrics";
import type { ActivitySummary, Sport, TrackPoint } from "@/lib/types";

export interface EfPoint {
  key: string;
  label: string;
  ef: number;
  count: number;
}

/** 按月聚合的效率因子，按运动类型分开（骑行/徒步不可直接比） */
export function efSeries(
  list: ActivitySummary[],
  sport: Sport,
  months = 8
): { points: EfPoint[]; latest: number; deltaPct: number } {
  const pool = list.filter(
    (a) => a.sport === sport && (a.avgHr ?? 0) > 0 && (a.avgSpeedKmh ?? 0) > 0
  );

  // EF 只在「同一条路线」之间可比：按地点 + 取整里程分组，保留重复 ≥3 次的组
  const cohorts = new Map<string, typeof pool>();
  for (const a of pool) {
    const key = `${a.location ?? "?"}|${Math.round(a.distanceKm)}`;
    const bucket = cohorts.get(key) ?? [];
    bucket.push(a);
    cohorts.set(key, bucket);
  }
  const sub = [...cohorts.values()]
    .filter((group) => group.length >= 3)
    .flat();

  const keys = [...new Set(sub.map((a) => a.startedAt.slice(0, 7)))].sort().slice(-months);

  const points = keys.map((key) => {
    const inMonth = sub.filter((a) => a.startedAt.startsWith(key));
    return {
      key,
      label: `${Number(key.slice(5, 7))}月`,
      ef: inMonth.reduce((s, a) => s + computeEf(a), 0) / inMonth.length,
      count: inMonth.length,
    };
  });

  const latest = points.at(-1)?.ef ?? 0;
  const prev = points.at(-2)?.ef ?? 0;
  return { points, latest, deltaPct: prev ? ((latest - prev) / prev) * 100 : 0 };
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
  code: string;
  name: string;
  range: string;
  seconds: number;
  pct: number;
  color: string;
}

const ZONE_STYLE = [
  { code: "Z1", name: "恢复", color: "#9b9588" },
  { code: "Z2", name: "有氧", color: "#6e7a55" },
  { code: "Z3", name: "节奏", color: "#5e7480" },
  { code: "Z4", name: "乳酸", color: "#b08a4f" },
  { code: "Z5", name: "极限", color: "#c0674a" },
];

/** 心率储备（Karvonen）分档，Z1 到 Z5 */
export function hrZoneDefs() {
  const { restHr, maxHr } = HR_CONFIG;
  const hrr = maxHr - restHr;
  const calc = (pct: number) => Math.round(restHr + hrr * pct);
  const tops = [calc(0.6) - 1, calc(0.7) - 1, calc(0.8) - 1, calc(0.9) - 1];

  return ZONE_STYLE.map((style, i) => {
    const min = i === 0 ? 0 : tops[i - 1] + 1;
    const max = i === 4 ? 999 : tops[i];
    return {
      ...style,
      min,
      max,
      range: i === 0 ? `<${max + 1}` : i === 4 ? `${min}+` : `${min}-${max}`,
    };
  });
}

/**
 * 心率区间分布。GPX 没有逐秒采样，用「该点时长 = 总时长 / 点数」折算。
 */
export function hrZoneSeconds(points: TrackPoint[], durationSec: number): number[] {
  const zones = hrZoneDefs();
  const secs = zones.map(() => 0);
  if (!points.length) return secs;

  const per = durationSec / points.length;
  for (const point of points) {
    const hr = point[3];
    if (!hr) continue;
    const idx = zones.findIndex((z) => hr >= z.min && hr <= z.max);
    if (idx >= 0) secs[idx] += per;
  }
  return secs;
}

/** 把「每条活动的区间秒数」聚合成图表用的结构 */
export function hrZonesFromSeconds(rows: (number[] | null | undefined)[]): HrZone[] {
  const zones = hrZoneDefs();
  const secs = zones.map(() => 0);
  for (const row of rows) {
    if (!row?.length) continue;
    for (let i = 0; i < secs.length; i += 1) secs[i] += row[i] ?? 0;
  }

  const total = secs.reduce((s, v) => s + v, 0) || 1;
  return zones.map((z, i) => ({
    code: z.code,
    name: z.name,
    range: z.range,
    color: z.color,
    seconds: secs[i],
    pct: (secs[i] / total) * 100,
  }));
}

/** 兼容旧调用：直接从点集算（详情页仍在用） */
export function hrZones(
  routes: {
    points: TrackPoint[];
    durationSec: number;
  }[]
): HrZone[] {
  return hrZonesFromSeconds(routes.map((route) => hrZoneSeconds(route.points, route.durationSec)));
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
    { key: "flat", label: "平路巡航", hint: "< 8 m/km", test: (g: number) => g < 8, color: "#c0674a" },
    {
      key: "rolling",
      label: "起伏丘陵",
      hint: "8–15 m/km",
      test: (g: number) => g >= 8 && g < 15,
      color: "#b08a4f",
    },
    { key: "climb", label: "硬核爬坡", hint: "> 15 m/km", test: (g: number) => g >= 15, color: "#6e7a55" },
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

export interface CityRow {
  location: string;
  count: number;
  km: number;
  maxAltitude: number;
  lastDate: string;
}

export function cityBoard(list: ActivitySummary[], limit = 6): CityRow[] {
  const map = new Map<string, CityRow>();
  for (const a of list) {
    const key = a.location || "未标注地点";
    const cur =
      map.get(key) ??
      { location: key, count: 0, km: 0, maxAltitude: 0, lastDate: a.startedAt };
    cur.count += 1;
    cur.km += a.distanceKm;
    cur.maxAltitude = Math.max(cur.maxAltitude, a.maxAltitudeM ?? 0);
    cur.lastDate = cur.lastDate > a.startedAt ? cur.lastDate : a.startedAt;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.km - a.km).slice(0, limit);
}

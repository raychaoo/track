import { HR_CONFIG } from "@/lib/config";
import { cellKey, decodeCells } from "@/lib/geo/cells";
import type { ActivitySummary, Sport } from "@/lib/types";

/** Banister TRIMP：按心率储备比例加权的训练负荷 */
export function computeTrimp(activity: ActivitySummary): number {
  const { restHr, maxHr } = HR_CONFIG;
  const hrr = Math.min(1, Math.max(0.05, ((activity.avgHr ?? restHr) - restHr) / Math.max(1, maxHr - restHr)));
  return Math.round((activity.durationSec / 60) * hrr * 0.64 * Math.exp(1.92 * hrr));
}

/** 效率因子：速度(m/s·100) / 心率，跨活动可比 */
export function computeEf(activity: ActivitySummary): number {
  return ((activity.avgSpeedKmh ?? 0) / Math.max(1, activity.avgHr ?? 0)) * 100;
}

export interface ExplorationStats {
  cells: number;
  freshCells: number;
  newKm: number;
  totalKm: number;
  repeatPct: number;
  /** 按月的“新探索格子数”，用于分析页的小柱状图 */
  monthly: { key: string; label: string; value: number }[];
}

/**
 * 100m 网格探索度：按时间顺序把没见过的格子算作「新探索」。
 *
 * 格子是导入时去重算好的（理解析成本只在这里：base64 → Int32Array），
 * 不再对全量点做浮点除法。
 */
export function explorationStats(
  routes: { cells: string; distanceKm: number; startedAt?: string }[]
): ExplorationStats {
  const seen = new Set<number>();
  const byMonth = new Map<string, number>();
  let freshCells = 0;
  let totalKm = 0;

  for (const route of [...routes].sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""))) {
    totalKm += route.distanceKm;
    const month = route.startedAt?.slice(0, 7) ?? "";
    const cells = decodeCells(route.cells);
    for (let i = 0; i + 1 < cells.length; i += 2) {
      const key = cellKey(cells[i], cells[i + 1]);
      if (seen.has(key)) continue;
      seen.add(key);
      freshCells += 1;
      if (month) byMonth.set(month, (byMonth.get(month) ?? 0) + 1);
    }
  }

  const newKm = freshCells * 0.1;
  const monthly = [...byMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-8)
    .map(([key, value]) => ({ key, label: `${Number(key.slice(5, 7))}月`, value }));

  return {
    cells: seen.size,
    freshCells,
    newKm,
    totalKm,
    repeatPct: totalKm > 0 ? Math.max(0, 100 - (newKm / totalKm) * 100) : 0,
    monthly,
  };
}

export type MetricKey = "distance" | "elevation" | "maxSpeed" | "avgHr";

export interface YearRow {
  year: string;
  count: number;
  distance: number;
  elevation: number;
  maxSpeed: number;
  avgHr: number;
}

export function yearlyRows(list: ActivitySummary[]): YearRow[] {
  const years = [...new Set(list.map((a) => a.startedAt.slice(0, 4)))].sort();
  return years.map((year) => {
    const sub = list.filter((a) => a.startedAt.startsWith(year));
    const withSpeed = sub.filter((a) => (a.maxSpeedKmh ?? 0) > 0);
    const withHr = sub.filter((a) => (a.avgHr ?? 0) > 0);
    return {
      year,
      count: sub.length,
      distance: sub.reduce((s, a) => s + a.distanceKm, 0),
      elevation: sub.reduce((s, a) => s + (a.elevationGainM ?? 0), 0),
      maxSpeed: withSpeed.length
        ? Math.max(...withSpeed.map((a) => a.maxSpeedKmh ?? 0))
        : 0,
      avgHr: withHr.length
        ? withHr.reduce((s, a) => s + (a.avgHr ?? 0), 0) / withHr.length
        : 0,
    };
  });
}

export interface RecordItem {
  label: string;
  value: string;
  unit: string;
  title: string;
  slug: string | null;
  color: string;
}

export function personalRecords(stats: {
  longest: ActivitySummary | null;
  fastest: ActivitySummary | null;
  highestHr: ActivitySummary | null;
  highestAltitude: ActivitySummary | null;
}): RecordItem[] {
  const rows: RecordItem[] = [];

  if (stats.longest) {
    rows.push({
      label: "最长单次",
      value: stats.longest.distanceKm.toFixed(1),
      unit: "km",
      title: stats.longest.title,
      slug: stats.longest.slug,
      color: "var(--brand)",
    });
  }
  if (stats.fastest) {
    rows.push({
      label: "最快速度",
      value: (stats.fastest.maxSpeedKmh ?? 0).toFixed(1),
      unit: "km/h",
      title: stats.fastest.title,
      slug: stats.fastest.slug,
      color: "var(--ochre)",
    });
  }
  if (stats.highestHr) {
    rows.push({
      label: "最大心率",
      value: String(stats.highestHr.maxHr ?? 0),
      unit: "bpm",
      title: stats.highestHr.title,
      slug: stats.highestHr.slug,
      color: "var(--hr)",
    });
  }
  if (stats.highestAltitude) {
    rows.push({
      label: "最高海拔",
      value: String(Math.round(stats.highestAltitude.maxAltitudeM ?? 0)),
      unit: "m",
      title: stats.highestAltitude.title,
      slug: stats.highestAltitude.slug,
      color: "var(--ele)",
    });
  }
  return rows;
}

export interface DayCell {
  date: string;
  km: number;
  sport: Sport | null;
  count: number;
}

/** 活跃日历：按周对齐（周一为行首），返回 7 × weeks 的网格数据 */
export function heatmapWeeks(list: ActivitySummary[], weeks = 52): DayCell[][] {
  const byDate = new Map<string, DayCell>();
  for (const a of list) {
    const key = a.startedAt.slice(0, 10);
    const cur = byDate.get(key);
    if (cur) {
      cur.km += a.distanceKm;
      cur.count += 1;
      if (cur.sport !== a.sport) cur.sport = null;
    } else {
      byDate.set(key, { date: key, km: a.distanceKm, sport: a.sport, count: 1 });
    }
  }

  const latest = list.reduce((m, a) => (a.startedAt > m ? a.startedAt : m), "");
  const end = latest ? new Date(`${latest.slice(0, 10)}T00:00:00Z`) : new Date();
  // 对齐到本周日，保证最后一列是完整的一周
  const endDay = end.getUTCDay();
  const gridEnd = new Date(end.getTime() + ((7 - ((endDay + 6) % 7) - 1) * 86400000));

  const columns: DayCell[][] = [];
  const start = new Date(gridEnd.getTime() - (weeks * 7 - 1) * 86400000);

  for (let w = 0; w < weeks; w += 1) {
    const col: DayCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const date = new Date(start.getTime() + (w * 7 + d) * 86400000);
      const key = date.toISOString().slice(0, 10);
      col.push(byDate.get(key) ?? { date: key, km: 0, sport: null, count: 0 });
    }
    columns.push(col);
  }

  return columns;
}

export function heatLevel(km: number): 0 | 1 | 2 | 3 | 4 {
  if (km <= 0) return 0;
  if (km < 20) return 1;
  if (km < 50) return 2;
  if (km < 100) return 3;
  return 4;
}

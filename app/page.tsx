import type { Metadata } from "next";
import Link from "next/link";
import { Heatmap } from "@/components/overview/Heatmap";
import { InsightStrip } from "@/components/overview/InsightStrip";
import { Ledger } from "@/components/overview/Ledger";
import { FootprintCard } from "@/components/overview/FootprintCard";
import { RecordsCard } from "@/components/overview/RecordsCard";
import { SportCard } from "@/components/overview/SportCard";
import { YearChart } from "@/components/overview/YearChart";
import { KpiPanel } from "@/components/kpi/KpiPanel";
import { Button } from "@/components/ui/button";
import { listRoutesCached, listSummariesCached } from "@/lib/db";
import {
  buildMonthSeries,
  computeOverview,
  computeSportBreakdown,
  filterActivities,
  listYears,
} from "@/lib/data/stats";
import {
  computeEf,
  computeTrimp,
  explorationStats,
  heatmapWeeks,
  personalRecords,
  yearlyRows,
} from "@/lib/data/metrics";
import { SPORT_LABEL } from "@/lib/format";
import { overviewPoints } from "@/lib/map/simplify";
import type { Sport } from "@/lib/types";

export const metadata: Metadata = { title: "总览" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function OverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const yearParam = first(sp.year);
  const sportParam = first(sp.sport);

  const [all, routes] = await Promise.all([listSummariesCached(), listRoutesCached()]);
  const years = listYears(all);

  const year = yearParam && years.includes(yearParam) ? yearParam : null;
  const sport: Sport | "all" =
    sportParam === "cycling" || sportParam === "hiking" || sportParam === "other"
      ? sportParam
      : "all";

  const list = filterActivities(all, { year, sport });
  const stats = computeOverview(list);
  const series = buildMonthSeries(list, year);
  const sportShare = computeSportBreakdown(list);
  const sportOnly = filterActivities(all, { sport });
  const yearRows = yearlyRows(sportOnly);
  const records = personalRecords(stats);

  const filteredRoutes = routes.filter(
    (r) => (!year || r.startedAt.startsWith(year)) && (sport === "all" || r.sport === sport)
  );
  const explore = explorationStats(filteredRoutes);
  // 概览地图只画轮廓：完整点集（约 6.6 万个点）塞进 RSC payload 会把 HTML 撑到 3.8MB，
  // 抽稀 + 只留经纬度后体积降到十分之一，视觉上看不出差别。
  const mapRoutes = filteredRoutes.map((r) => ({
    slug: r.slug,
    sport: r.sport,
    points: overviewPoints(r.points),
  }));

  const cycling = list.filter((a) => a.sport === "cycling");
  const efAll = cycling.length
    ? cycling.reduce((s, a) => s + computeEf(a), 0) / cycling.length
    : 0;
  const latestMonth = cycling.reduce((m, a) => (a.startedAt > m ? a.startedAt : m), "").slice(0, 7);
  const currentMonthEf = cycling.filter((a) => a.startedAt.startsWith(latestMonth));
  const efNow = currentMonthEf.length
    ? currentMonthEf.reduce((s, a) => s + computeEf(a), 0) / currentMonthEf.length
    : 0;

  const latestDate = all.reduce((m, a) => (a.startedAt > m ? a.startedAt : m), "");
  const load = list
    .filter(
      (a) =>
        new Date(`${latestDate.slice(0, 10)}T00:00:00Z`).getTime() -
          new Date(`${a.startedAt.slice(0, 10)}T00:00:00Z`).getTime() <=
        7 * 86400000
    )
    .reduce((s, a) => s + computeTrimp(a), 0);

  const weeks = heatmapWeeks(list, 52);
  const heatMonths = series.keys.map((key, i) => ({
    key,
    label: series.labels[i],
    km: series.values[i],
  }));

  const scopeLabel = year ? `${year} 年度里程` : "累计里程 · 全部活动";
  // 没有任何活动时 years 为空，直接拼模板会渲染出 "undefined – undefined"。
  const range = years.length > 1 ? `${years.at(-1)} – ${years[0]}` : (years[0] ?? "");
  const badge =
    all.length === 0
      ? "暂无活动记录 · 导入 GPX 开始累积"
      : `${year ?? range} ${year ? "年度统计" : "全量总览"} · ${
          sport === "all" ? "全运动类型" : SPORT_LABEL[sport]
        }`;

  // 活动记录表只用得到这几列，没必要把 preview / 天气一起塞进 RSC payload。
  const ledgerRows = list.map((a) => ({
    slug: a.slug,
    title: a.title,
    sport: a.sport,
    startedAt: a.startedAt,
    location: a.location,
    distanceKm: a.distanceKm,
    durationSec: a.durationSec,
    elevationGainM: a.elevationGainM,
    avgHr: a.avgHr,
  }));

  return (
    <div className="pt-6 max-sm:pt-[18px]">
      <section className="mb-5 flex items-end justify-between gap-6 max-sm:flex-col max-sm:items-start max-sm:gap-4">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-[7px] rounded-full border border-border/80 bg-card py-1 pr-3 pl-2.5 text-[11.5px] font-semibold text-foreground/80 shadow-[var(--shadow-soft)]">
            <span className="size-1.5 rounded-full bg-brand" />
            {badge}
          </span>
          <h1 className="mt-3.5 mb-2.5 text-[44px] leading-[1.08] font-semibold tracking-[-0.04em] max-sm:text-[30px]">
            {year ? `${year} 年度运动报告` : "户外运动数据总览"}
          </h1>
          <p className="max-w-[64ch] text-[13px] leading-relaxed text-muted-foreground max-sm:text-[12.5px]">
            把每一次骑行与徒步的 Strava GPX 汇总成一张可对比的年度数据面板：里程、爬升、速度与心率。
          </p>
        </div>
        <div className="flex flex-none gap-2.5 pb-1 max-sm:w-full">
          <Button asChild variant="outline" className="rounded-full max-sm:flex-1">
            <Link href="/tracks">全部轨迹地图 →</Link>
          </Button>
          <Button asChild className="rounded-full max-sm:flex-1">
            <Link href="/import">导入 GPX</Link>
          </Button>
        </div>
      </section>

      <KpiPanel stats={stats} series={series} scopeLabel={scopeLabel} />

      <InsightStrip efNow={efNow} efAll={efAll} load={load} explore={explore} />

      <div className="mt-4 grid grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] gap-3.5 max-lg:grid-cols-1">
        <YearChart rows={yearRows} />
        <div className="flex flex-col gap-3.5">
          <SportCard shares={sportShare} total={stats.totalDistance} />
          <RecordsCard records={records} />
        </div>
      </div>

      <div className="mt-3.5">
        <Heatmap weeks={weeks} months={heatMonths} count={list.length} />
      </div>

      <div className="mt-3.5">
        <FootprintCard
          routes={mapRoutes}
          routeCount={filteredRoutes.length}
          totalKm={stats.totalDistance}
        />
      </div>

      <div className="mt-3.5">
        <Ledger activities={ledgerRows} />
      </div>
    </div>
  );
}

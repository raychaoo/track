"use client";

import { useMemo } from "react";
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
import type { RouteCard } from "@/lib/db/store";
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
import { maskRouteForVisitor, statsRoutes } from "@/lib/privacy";
import { overviewPoints } from "@/lib/map/simplify";
import type { ActivitySummary, Sport } from "@/lib/types";

interface Props {
  all: ActivitySummary[];
  cards: RouteCard[];
  admin: boolean;
  yearParam?: string;
  sportParam?: string;
}

/**
 * 总览页的计算全部放在客户端：
 * 站长隐藏的轨迹由 `statsRoutes` 统一剔除，服务端只负责把原始行读出来。
 * 地图上的轨迹再按每条活动配置的起 / 终点距离裁剪（展示用，统计数字不受影响）。
 */
export function OverviewView({ all, cards, admin, yearParam, sportParam }: Props) {
  const view = useMemo(() => {
    const visibleAll = statsRoutes(all);
    const visibleCards = statsRoutes(cards);
    const years = listYears(visibleAll);

    const year = yearParam && years.includes(yearParam) ? yearParam : null;
    const sport: Sport | "all" =
      sportParam === "cycling" || sportParam === "hiking" || sportParam === "other"
        ? sportParam
        : "all";

    const list = filterActivities(visibleAll, { year, sport });
    const stats = computeOverview(list);
    const series = buildMonthSeries(list, year);
    const sportShare = computeSportBreakdown(list);
    const sportOnly = filterActivities(visibleAll, { sport });
    const yearRows = yearlyRows(sportOnly);
    const records = personalRecords(stats);

    const filteredCards = visibleCards.filter(
      (r) => (!year || r.startedAt.startsWith(year)) && (sport === "all" || r.sport === sport)
    );
    const explore = explorationStats(filteredCards);
    // 概览地图只画轮廓：完整点集塞进 payload 会把 HTML 撑大，抽稀后视觉上看不出差别。
    // 访客（非站长）看到的起终点按该活动自己的隐私配置裁剪。
    const mapRoutes = filteredCards.map((r) => ({
      slug: r.slug,
      sport: r.sport,
      points: overviewPoints(admin ? r.points : maskRouteForVisitor(r.points, r)),
    }));

    const cycling = list.filter((a) => a.sport === "cycling");
    const efAll = cycling.length
      ? cycling.reduce((s, a) => s + computeEf(a), 0) / cycling.length
      : 0;
    const latestMonth = cycling
      .reduce((m, a) => (a.startedAt > m ? a.startedAt : m), "")
      .slice(0, 7);
    const currentMonthEf = cycling.filter((a) => a.startedAt.startsWith(latestMonth));
    const efNow = currentMonthEf.length
      ? currentMonthEf.reduce((s, a) => s + computeEf(a), 0) / currentMonthEf.length
      : 0;

    const latestDate = visibleAll.reduce((m, a) => (a.startedAt > m ? a.startedAt : m), "");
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
      visibleAll.length === 0
        ? "暂无活动记录 · 导入 GPX 开始累积"
        : `${year ?? range} ${year ? "年度统计" : "全量总览"} · ${
            sport === "all" ? "全运动类型" : SPORT_LABEL[sport]
          }`;

    // 活动记录表只用得到这几列，没必要把 preview / 天气一起塞进 payload。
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

    return {
      year,
      sport,
      stats,
      series,
      sportShare,
      yearRows,
      records,
      filteredCards,
      explore,
      mapRoutes,
      efAll,
      efNow,
      load,
      weeks,
      heatMonths,
      scopeLabel,
      badge,
      ledgerRows,
      count: list.length,
      visibleCount: visibleAll.length,
    };
  }, [all, cards, admin, yearParam, sportParam]);

  return (
    <div className="pt-6 max-sm:pt-[18px]">
      <section className="mb-5 flex items-end justify-between gap-6 max-sm:flex-col max-sm:items-start max-sm:gap-4">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-[7px] rounded-full border border-border/80 bg-card py-1 pr-3 pl-2.5 text-[11.5px] font-semibold text-foreground/80 shadow-[var(--shadow-soft)]">
            <span className="size-1.5 rounded-full bg-brand" />
            {view.badge}
          </span>
          <h1 className="mt-3.5 mb-2.5 text-[44px] leading-[1.08] font-semibold tracking-[-0.04em] max-sm:text-[30px]">
            {view.year ? `${view.year} 年度运动报告` : "户外运动数据总览"}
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

      <KpiPanel stats={view.stats} series={view.series} scopeLabel={view.scopeLabel} />

      <InsightStrip
        efNow={view.efNow}
        efAll={view.efAll}
        load={view.load}
        explore={view.explore}
      />

      <div className="mt-4 grid grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] gap-3.5 max-lg:grid-cols-1">
        <YearChart rows={view.yearRows} />
        <div className="flex flex-col gap-3.5">
          <SportCard shares={view.sportShare} total={view.stats.totalDistance} />
          <RecordsCard records={view.records} />
        </div>
      </div>

      <div className="mt-3.5">
        <Heatmap weeks={view.weeks} months={view.heatMonths} count={view.count} />
      </div>

      <div className="mt-3.5">
        <FootprintCard
          routes={view.mapRoutes}
          routeCount={view.filteredCards.length}
          totalKm={view.stats.totalDistance}
        />
      </div>

      <div className="mt-3.5">
        <Ledger activities={view.ledgerRows} />
      </div>
    </div>
  );
}

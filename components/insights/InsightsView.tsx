"use client";

import { useMemo } from "react";
import Link from "next/link";
import { AbilityScatter } from "@/components/insights/AbilityScatter";
import { CityBoard } from "@/components/insights/CityBoard";
import { ClimbMix } from "@/components/insights/ClimbMix";
import { EfTrend } from "@/components/insights/EfTrend";
import { ExploreCard } from "@/components/insights/ExploreCard";
import { GearBoard } from "@/components/insights/GearBoard";
import { HrPyramid } from "@/components/insights/HrPyramid";
import { LoadChart } from "@/components/insights/LoadChart";
import { Button } from "@/components/ui/button";
import type { RouteCard } from "@/lib/db/store";
import {
  cityBoard,
  climbBuckets,
  efSeries,
  hrZonesFromSeconds,
  weeklyLoad,
} from "@/lib/data/insights";
import { explorationStats } from "@/lib/data/metrics";
import { statsRoutes } from "@/lib/privacy";
import type { ActivitySummary } from "@/lib/types";

interface Props {
  all: ActivitySummary[];
  cards: RouteCard[];
}

/** 训练分析的全部聚合都在客户端算；站长隐藏的轨迹一律不参与。 */
export function InsightsView({ all, cards }: Props) {
  const view = useMemo(() => {
    const list = statsRoutes(all);
    const visibleCards = statsRoutes(cards);

    const cycling = efSeries(list, "cycling");
    const hiking = efSeries(list, "hiking");
    const series = [
      { label: "骑行", color: "#dd7454", ...cycling },
      { label: "徒步", color: "#6e7a55", dashed: true, ...hiking },
    ].filter((s) => s.points.length > 0);

    return {
      list,
      series,
      load: weeklyLoad(list, 12),
      zones: hrZonesFromSeconds(visibleCards.map((card) => card.hrZoneSeconds)),
      climbs: climbBuckets(list),
      explore: explorationStats(visibleCards),
      cities: cityBoard(list),
      latest: list[0],
    };
  }, [all, cards]);

  return (
    <div className="pt-6 max-sm:pt-[18px]">
      <header className="mb-5 flex items-end justify-between gap-5 max-sm:flex-col max-sm:items-start">
        <div>
          <span className="inline-flex items-center gap-[7px] rounded-full border border-border/80 bg-card py-1 pr-3 pl-2.5 text-[11.5px] font-semibold text-foreground/80 shadow-[var(--shadow-soft)]">
            <span className="size-1.5 rounded-full bg-brand" />
            全量数据 · {view.list.length} 次活动
          </span>
          <h1 className="mt-3.5 mb-2.5 text-[40px] leading-[1.1] font-semibold tracking-[-0.04em] max-sm:text-[28px]">
            训练分析
          </h1>
          <p className="max-w-[60ch] text-[13px] leading-relaxed text-muted-foreground">
            同样的路线，心率更低就是进步。把轨迹换算成效率、负荷、心率极化、爬坡能力与探索范围。
          </p>
        </div>
        {view.latest ? (
          <Button asChild variant="outline" className="flex-none rounded-full max-sm:w-full">
            <Link href={`/tracks/${view.latest.slug}`}>查看最近一次 →</Link>
          </Button>
        ) : null}
      </header>

      <div className="grid grid-cols-5 items-stretch gap-3.5 max-lg:grid-cols-1">
        <div className="col-span-3 flex h-full flex-col max-lg:col-span-1">
          <EfTrend series={view.series} />
        </div>
        <div className="col-span-2 flex h-full flex-col max-lg:col-span-1">
          <LoadChart weeks={view.load} />
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-3 items-stretch gap-3.5 max-lg:grid-cols-1">
        <HrPyramid zones={view.zones} />
        <ClimbMix buckets={view.climbs} />
        <ExploreCard
          cells={view.explore.cells}
          newKm={view.explore.newKm}
          totalKm={view.explore.totalKm}
          repeatPct={view.explore.repeatPct}
          monthly={view.explore.monthly}
        />
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-3.5 max-lg:grid-cols-1">
        <div className="col-span-2 flex h-full flex-col max-lg:col-span-1">
          <AbilityScatter activities={view.list} />
        </div>
        <CityBoard rows={view.cities} />
      </div>

      <div className="mt-3.5">
        <GearBoard activities={view.list} />
      </div>
    </div>
  );
}

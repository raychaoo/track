import type { Metadata } from "next";
import Link from "next/link";
import { AbilityScatter } from "@/components/insights/AbilityScatter";
import { CityBoard } from "@/components/insights/CityBoard";
import { ClimbMix } from "@/components/insights/ClimbMix";
import { EfTrend } from "@/components/insights/EfTrend";
import { ExploreCard } from "@/components/insights/ExploreCard";
import { GearBoard } from "@/components/insights/GearBoard";
import { HrPyramid } from "@/components/insights/HrPyramid";
import { LoadChart } from "@/components/insights/LoadChart";
import { MotionScope } from "@/components/motion/MotionScope";
import { Button } from "@/components/ui/button";
import { listCardsCached, listSummariesCached } from "@/lib/db";
import {
  cityBoard,
  climbBuckets,
  efSeries,
  hrZonesFromSeconds,
  weeklyLoad,
} from "@/lib/data/insights";
import { explorationStats } from "@/lib/data/metrics";

export const metadata: Metadata = {
  title: "训练分析",
  description: "效率因子、训练负荷、心率区间、爬坡能力与探索范围。",
};
export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  const [listRaw, cardsRaw] = await Promise.all([listSummariesCached(), listCardsCached()]);
  // 统计口径：站长隐藏的轨迹对任何人都不计数，保证分析页显示的是公开口径
  const list = listRaw.filter((activity) => activity.visible !== false);
  const cards = cardsRaw.filter((card) => card.visible !== false);

  const cycling = efSeries(list, "cycling");
  const hiking = efSeries(list, "hiking");
  const series = [
    { label: "骑行", color: "#fc4c02", ...cycling },
    { label: "徒步", color: "#0f8b7e", dashed: true, ...hiking },
  ].filter((s) => s.points.length > 0);

  const load = weeklyLoad(list, 12);
  const zones = hrZonesFromSeconds(cards.map((card) => card.hrZoneSeconds));
  const climbs = climbBuckets(list);
  const explore = explorationStats(cards);
  const cities = cityBoard(list);
  const latest = list[0];

  return (
    <MotionScope className="pt-6 max-sm:pt-[18px]" selector=":scope > *, :scope > div > *">
      <header className="mb-5 flex items-end justify-between gap-5 max-sm:flex-col max-sm:items-start">
        <div>
          <span className="inline-flex items-center gap-[7px] rounded-full border border-border/80 bg-card py-1 pr-3 pl-2.5 text-[11.5px] font-semibold text-foreground/80 shadow-[var(--shadow-soft)]">
            <span className="size-1.5 rounded-full bg-brand" />
            全量数据 · {list.length} 次活动
          </span>
          <h1 className="mt-3.5 mb-2.5 text-[40px] leading-[1.1] font-semibold tracking-[-0.04em] max-sm:text-[28px]">
            训练分析
          </h1>
          <p className="max-w-[60ch] text-[13px] leading-relaxed text-muted-foreground">
            同样的路线，心率更低就是进步。把轨迹换算成效率、负荷、心率极化、爬坡能力与探索范围。
          </p>
        </div>
        {latest ? (
          <Button asChild variant="outline" className="flex-none rounded-full max-sm:w-full">
            <Link href={`/tracks/${latest.slug}`}>查看最近一次 →</Link>
          </Button>
        ) : null}
      </header>

      <div className="grid grid-cols-5 items-stretch gap-3.5 max-lg:grid-cols-1">
        <div className="col-span-3 flex h-full flex-col max-lg:col-span-1">
          <EfTrend series={series} />
        </div>
        <div className="col-span-2 flex h-full flex-col max-lg:col-span-1">
          <LoadChart weeks={load} />
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-3 items-stretch gap-3.5 max-lg:grid-cols-1">
        <HrPyramid zones={zones} />
        <ClimbMix buckets={climbs} />
        <ExploreCard
          cells={explore.cells}
          newKm={explore.newKm}
          totalKm={explore.totalKm}
          repeatPct={explore.repeatPct}
          monthly={explore.monthly}
        />
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-3.5 max-lg:grid-cols-1">
        <div className="col-span-2 flex h-full flex-col max-lg:col-span-1">
          <AbilityScatter activities={list} />
        </div>
        <CityBoard rows={cities} />
      </div>

      <div className="mt-3.5">
        <GearBoard activities={list} />
      </div>
    </MotionScope>
  );
}

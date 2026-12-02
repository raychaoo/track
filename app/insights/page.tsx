import type { Metadata } from "next";
import { ClimbMix } from "@/components/insights/ClimbMix";
import { EfTrend } from "@/components/insights/EfTrend";
import { HrPyramid } from "@/components/insights/HrPyramid";
import { LoadChart } from "@/components/insights/LoadChart";
import { SurfaceCard } from "@/components/ui/surface-card";
import { getStore } from "@/lib/db";
import {
  climbBuckets,
  efSeries,
  hrZones,
  weeklyLoad,
} from "@/lib/data/insights";
import { explorationStats } from "@/lib/data/metrics";
import { formatNumber } from "@/lib/format";

export const metadata: Metadata = {
  title: "训练分析",
  description: "效率因子、训练负荷、心率区间与地形分布。",
};
export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  const store = await getStore();
  const [list, routes] = await Promise.all([store.listSummaries(), store.listRoutes()]);

  const ef = efSeries(list);
  const load = weeklyLoad(list, 12);
  const zones = hrZones(routes);
  const climbs = climbBuckets(list);
  const explore = explorationStats(routes);

  return (
    <div className="pt-6 max-sm:pt-[18px]">
      <header className="mb-5">
        <span className="inline-flex items-center gap-[7px] rounded-full border border-border/80 bg-card py-1 pr-3 pl-2.5 text-[11.5px] font-semibold text-foreground/80 shadow-[var(--shadow-soft)]">
          <span className="size-1.5 rounded-full bg-brand" />
          全量数据 · {list.length} 次活动
        </span>
        <h1 className="mt-3.5 mb-2.5 text-[40px] leading-[1.1] font-semibold tracking-[-0.04em] max-sm:text-[28px]">
          训练分析
        </h1>
        <p className="max-w-[62ch] text-[13px] leading-relaxed text-muted-foreground">
          从效率因子、周负荷、心率区间到地形分布，回答“练得够不够、练得对不对”。
        </p>
      </header>

      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-3.5 max-lg:grid-cols-1">
        <EfTrend points={ef} />
        <LoadChart weeks={load} />
      </div>

      <div className="mt-3.5 grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-3.5 max-lg:grid-cols-1">
        <HrPyramid zones={zones} />
        <ClimbMix buckets={climbs} />
      </div>

      <div className="mt-3.5">
        <SurfaceCard
          title="探索范围"
          desc="100m 网格去重：跑过的格子越多，新探索里程越长"
          contentClassName="pt-4 pb-5"
        >
          <div className="grid grid-cols-4 gap-3 max-sm:grid-cols-2">
            {[
              { label: "覆盖网格", value: formatNumber(explore.cells, 0), unit: "格" },
              { label: "新探索里程", value: formatNumber(explore.newKm, 0), unit: "km" },
              { label: "累计里程", value: formatNumber(explore.totalKm, 0), unit: "km" },
              {
                label: "重复率",
                value: `${explore.repeatPct.toFixed(0)}`,
                unit: "%",
              },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl bg-secondary/50 px-4 py-3">
                <div className="text-[10.5px] font-semibold text-muted-foreground">{item.label}</div>
                <div className="mt-1 flex items-baseline gap-1 text-[22px] font-semibold tracking-[-0.02em] tabular-nums">
                  {item.value}
                  <i className="text-[10.5px] font-medium not-italic text-muted-foreground">
                    {item.unit}
                  </i>
                </div>
              </div>
            ))}
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}

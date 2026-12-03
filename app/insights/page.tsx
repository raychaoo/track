import type { Metadata } from "next";
import { InsightsView } from "@/components/insights/InsightsView";
import { listCardsCached, listSummariesCached } from "@/lib/db";
import { stripPreview } from "@/lib/data/client";

export const metadata: Metadata = {
  title: "训练分析",
  description: "效率因子、训练负荷、心率区间、爬坡能力与探索范围。",
};
export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  const [all, cards] = await Promise.all([listSummariesCached(), listCardsCached()]);
  // 统计口径（隐藏轨迹剔除）在客户端视图里统一处理
  return <InsightsView all={stripPreview(all)} cards={cards} />;
}

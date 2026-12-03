import type { Metadata } from "next";
import { OverviewView } from "@/components/overview/OverviewView";
import { isAdmin } from "@/lib/auth/guard";
import { listCardsCached, listSummariesCached } from "@/lib/db";
import { stripPreview } from "@/lib/data/client";
import { overviewPoints } from "@/lib/map/simplify";

export const metadata: Metadata = { title: "总览" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function OverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const [all, cards, admin] = await Promise.all([
    listSummariesCached(),
    listCardsCached(),
    isAdmin(),
  ]);

  // 可见性过滤与全部统计都在客户端视图里做：服务端只把 visible 标记和原始行下发，
  // 不预先算好过滤结果。这里只把列表页用不到的 preview 剥掉，避免 RSC payload 多出几百 KB。
  return (
    <OverviewView
      all={stripPreview(all)}
      // 抽稀只影响传输体积（不是隐私逻辑）：不抽稀的话 82 条原始点集会占掉几百 KB
      cards={cards.map((card) => ({ ...card, points: overviewPoints(card.points) }))}
      admin={admin}
      yearParam={first(sp.year)}
      sportParam={first(sp.sport)}
    />
  );
}

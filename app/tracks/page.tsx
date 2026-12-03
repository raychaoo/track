import type { Metadata } from "next";
import { TracksView } from "@/components/tracks/TracksView";
import { isAdmin } from "@/lib/auth/guard";
import { listCardsCached, listSummariesCached } from "@/lib/db";
import { stripPreview } from "@/lib/data/client";
import { overviewPoints } from "@/lib/map/simplify";

export const metadata: Metadata = {
  title: "全部轨迹",
  description: "按时间倒序浏览全部骑行与徒步轨迹。",
};
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

export default async function TracksPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const [all, cards, admin] = await Promise.all([
    listSummariesCached(),
    listCardsCached(),
    isAdmin(),
  ]);

  // 过滤、汇总、缩略图与 1km 裁剪都在客户端完成（隐私逻辑不下沉到服务端）。
  return (
    <TracksView
      all={stripPreview(all)}
      // 抽稀只影响传输体积（不是隐私逻辑），1km 裁剪仍在客户端做
      cards={cards.map((card) => ({ ...card, points: overviewPoints(card.points) }))}
      admin={admin}
      query={(first(sp.q) ?? "").trim()}
      regionParam={first(sp.region)}
      sportParam={first(sp.sport)}
    />
  );
}

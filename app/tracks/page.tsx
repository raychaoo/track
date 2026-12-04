import type { Metadata } from "next";
import { TrackExplorer, type TrackListItem } from "@/components/tracks/TrackExplorer";
import { isAdmin } from "@/lib/auth/guard";
import { listCardsCached, listSummariesCached } from "@/lib/db";
// 只引轻量判断：regions.ts 会连带加载 868KB 城市边界数据，页面渲染路径不需要
import { isPlaceholderLocation } from "@/lib/geo/place";
import type { RouteRegion } from "@/lib/geo/regions";
import { maskedPreview } from "@/lib/map/outline";
import type { Sport } from "@/lib/types";

export const metadata: Metadata = {
  title: "全部轨迹",
  description: "按时间倒序浏览全部骑行与徒步轨迹。",
};
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

function regionKey(region: RouteRegion | undefined, location: string | null): string {
  return region?.provinceShort ?? location?.split(" · ")[0] ?? "未标注";
}

export default async function TracksPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const regionParam = first(sp.region);
  const sportParam = first(sp.sport);
  const query = (first(sp.q) ?? "").trim();
  const sport: Sport | "all" =
    sportParam === "cycling" || sportParam === "hiking" || sportParam === "other"
      ? sportParam
      : "all";

  const [allRaw, cardsRaw, admin] = await Promise.all([
    listSummariesCached(),
    listCardsCached(),
    isAdmin(),
  ]);
  // 展示口径：访客看不到被隐藏的轨迹，主理人仍能看到并管理它们
  const all = admin ? allRaw : allRaw.filter((activity) => activity.visible !== false);
  const cards = admin ? cardsRaw : cardsRaw.filter((card) => card.visible !== false);

  // 旧数据没有地点字段：省份 / 城市在导入时就已经算好写进 region_json，
  // 这里只读一列，不再对每条轨迹在 369 个城市多边形里反查（那是 40–80ms CPU）。
  const cardBySlug = new Map(cards.map((card) => [card.slug, card]));

  const withRegion = all.map((activity) => {
    const region = activity.region ?? null;
    const noPoints = (cardBySlug.get(activity.slug)?.pointCount ?? 0) < 2;
    const location = isPlaceholderLocation(activity.location)
      ? (region?.label ?? (noPoints ? "无轨迹数据" : null))
      : activity.location!.trim();
    return { activity, region, location, area: regionKey(region ?? undefined, location) };
  });

  const scoped = withRegion.filter(
    ({ activity }) => sport === "all" || activity.sport === sport
  );
  const regions = new Map<string, number>();
  for (const row of scoped) {
    const key = row.area || "未标注";
    regions.set(key, (regions.get(key) ?? 0) + 1);
  }
  const regionRows = [...regions.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));

  /**
   * 搜索词不再在服务端过滤：
   * 每敲一次就是一个新的 `?q=`，每个都是独立的 cache key、几乎必然 miss，
   * 一次完整的服务端渲染（12–18ms CPU）只为筛 82 行数据——免费版 10ms 红线撑不住。
   * 现在整份数据本来就发给客户端了，搜索交给 TrackExplorer 在本地做，URL 只做可分享的镜像。
   */
  const list = scoped.filter((row) => (regionParam ? row.area === regionParam : true));

  const slugs = new Set(list.map(({ activity }) => activity.slug));
  const cardBySlugForMap = new Map(cards.map((card) => [card.slug, card]));
  // 和首页一样只送 polyline 轮廓，客户端解码；服务端零解析。
  // 访客的 hide 值原样带下去，客户端解码后按直线距离裁掉首尾。
  const mapRoutes = cards
    .filter((card) => slugs.has(card.slug))
    .map((card) => ({
      slug: card.slug,
      sport: card.sport,
      outline: card.outline,
      hideStartM: admin ? 0 : card.hideStartM,
      hideEndM: admin ? 0 : card.hideEndM,
    }));

  const items: TrackListItem[] = list.map(({ activity, region, location }) => {
    const card = cardBySlugForMap.get(activity.slug);
    const hideStartM = admin ? 0 : (card?.hideStartM ?? 0);
    const hideEndM = admin ? 0 : (card?.hideEndM ?? 0);
    // preview 列在导入时就已经压成紧凑路径；配了隐私裁剪的轨迹
    // 需要在服务端按裁剪后的轮廓重画一次缩略图（点少，开销可忽略）
    const preview =
      hideStartM || hideEndM
        ? (maskedPreview(card?.outline ?? "", hideStartM, hideEndM) || activity.preview)
        : activity.preview;

    return {
      slug: activity.slug,
      sport: activity.sport,
      title: activity.title,
      location,
      region: region?.shortLabel ?? null,
      startedAt: activity.startedAt,
      distanceKm: activity.distanceKm,
      elevationGainM: activity.elevationGainM,
      maxAltitudeM: activity.maxAltitudeM,
      maxSpeedKmh: activity.maxSpeedKmh,
      avgHr: activity.avgHr,
      maxHr: activity.maxHr,
      visible: activity.visible !== false,
      preview,
      // 客户端搜索用的一次成型小写串（标题 / 地点 / 途经城市 / 日期），
      // 免得浏览器里再拼一遍、也免得把 region 全量对象带下去
      search: [
        activity.title,
        location ?? "",
        region?.cities.join(" ") ?? "",
        activity.startedAt,
      ]
        .join(" ")
        .toLowerCase(),
    };
  });

  return (
    <TrackExplorer
      // 只有服务端筛选（地区 / 运动类型）变化时才重建；搜索在本地做，不该重置选中态
      key={[regionParam ?? "all", sport].join("|")}
      items={items}
      routes={mapRoutes}
      admin={admin}
      query={query}
      region={regionParam ?? null}
      sport={sport}
      scopedCount={scoped.length}
      regions={regionRows}
    />
  );
}

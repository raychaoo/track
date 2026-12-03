import type { Metadata } from "next";
import { TrackExplorer, type TrackListItem } from "@/components/tracks/TrackExplorer";
import { listRoutesCached, listSummariesCached } from "@/lib/db";
import { describeRoute, isPlaceholderLocation, type RouteRegion } from "@/lib/geo/regions";
import { overviewPoints } from "@/lib/map/simplify";
import { compactPreview } from "@/lib/map/preview";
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

  const [all, routes] = await Promise.all([listSummariesCached(), listRoutesCached()]);

  // 旧数据没有地点字段：直接按轨迹点离线反查省份 / 途经城市，不依赖外部地理编码服务
  const routeBySlug = new Map(routes.map((route) => [route.slug, route]));
  const regionBySlug = new Map<string, RouteRegion | null>();
  for (const route of routes) regionBySlug.set(route.slug, describeRoute(route.points));

  const withRegion = all.map((activity) => {
    const region = regionBySlug.get(activity.slug) ?? null;
    const noPoints = (routeBySlug.get(activity.slug)?.points.length ?? 0) < 2;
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

  const q = query.toLowerCase();
  const list = scoped
    .filter((row) => (regionParam ? row.area === regionParam : true))
    .filter(({ activity, location, region }) =>
      q
        ? activity.title.toLowerCase().includes(q) ||
          (location ?? "").toLowerCase().includes(q) ||
          (region?.cities.join(" ") ?? "").toLowerCase().includes(q) ||
          activity.startedAt.includes(q)
        : true
    );

  const slugs = new Set(list.map(({ activity }) => activity.slug));
  // 和首页一样只送轮廓：完整点集会让这一页的 HTML 到 5MB 以上。
  const mapRoutes = routes
    .filter((r) => slugs.has(r.slug))
    .map((r) => ({ slug: r.slug, sport: r.sport, points: overviewPoints(r.points) }));

  const items: TrackListItem[] = list.map(({ activity, region, location }) => ({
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
    preview: compactPreview(activity.preview),
  }));

  const totalKm = list.reduce((s, row) => s + row.activity.distanceKm, 0);
  const totalElev = list.reduce((s, row) => s + (row.activity.elevationGainM ?? 0), 0);
  const maxAlt = Math.max(0, ...list.map((row) => row.activity.maxAltitudeM ?? 0));

  return (
    <TrackExplorer
      // 筛选条件变化时重置选中态，避免地图聚焦在已被筛掉的轨迹上
      key={[regionParam ?? "all", sport, query].join("|")}
      items={items}
      routes={mapRoutes}
      query={query}
      region={regionParam ?? null}
      sport={sport}
      scopedCount={scoped.length}
      regions={regionRows}
      totalKm={totalKm}
      totalElev={totalElev}
      maxAlt={maxAlt}
    />
  );
}

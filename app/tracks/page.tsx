import type { Metadata } from "next";
import { TrackExplorer, type TrackListItem } from "@/components/tracks/TrackExplorer";
import { getStore } from "@/lib/db";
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

export default async function TracksPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const regionParam = first(sp.region);
  const sportParam = first(sp.sport);
  const query = (first(sp.q) ?? "").trim();
  const sport: Sport | "all" =
    sportParam === "cycling" || sportParam === "hiking" || sportParam === "other"
      ? sportParam
      : "all";

  const store = await getStore();
  const [all, routes] = await Promise.all([store.listSummaries(), store.listRoutes()]);

  const scoped = all.filter((a) => sport === "all" || a.sport === sport);
  const regions = new Map<string, number>();
  for (const a of scoped) {
    const key = (a.location ?? "未标注").split(" · ")[0];
    regions.set(key, (regions.get(key) ?? 0) + 1);
  }
  const regionRows = [...regions.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([name, count]) => ({ name, count }));

  const q = query.toLowerCase();
  const list = scoped
    .filter((a) => (regionParam ? (a.location ?? "未标注").startsWith(regionParam) : true))
    .filter((a) =>
      q
        ? a.title.toLowerCase().includes(q) ||
          (a.location ?? "").toLowerCase().includes(q) ||
          a.startedAt.includes(q)
        : true
    );

  const slugs = new Set(list.map((a) => a.slug));
  const mapRoutes = routes.filter((r) => slugs.has(r.slug));

  const items: TrackListItem[] = list.map((a) => ({
    slug: a.slug,
    sport: a.sport,
    title: a.title,
    location: a.location,
    startedAt: a.startedAt,
    distanceKm: a.distanceKm,
    elevationGainM: a.elevationGainM,
    maxAltitudeM: a.maxAltitudeM,
    maxSpeedKmh: a.maxSpeedKmh,
    avgHr: a.avgHr,
    maxHr: a.maxHr,
    preview: a.preview,
  }));

  const totalKm = list.reduce((s, a) => s + a.distanceKm, 0);
  const totalElev = list.reduce((s, a) => s + (a.elevationGainM ?? 0), 0);
  const maxAlt = Math.max(0, ...list.map((a) => a.maxAltitudeM ?? 0));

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

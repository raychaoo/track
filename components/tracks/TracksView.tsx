"use client";

import { useMemo } from "react";
import {
  TrackExplorer,
  type TrackListItem,
} from "@/components/tracks/TrackExplorer";
import type { MapRoute } from "@/components/map/TrackMap";
import type { RouteCard } from "@/lib/db/store";
import { isPlaceholderLocation } from "@/lib/geo/place";
import type { RouteRegion } from "@/lib/geo/regions";
import { compactPreview, routePreviewPath } from "@/lib/map/preview";
import { overviewPoints } from "@/lib/map/simplify";
import { displayRoutes, maskRouteForVisitor } from "@/lib/privacy";
import type { ActivitySummary, Sport, TrackPoint } from "@/lib/types";

interface Props {
  all: ActivitySummary[];
  cards: RouteCard[];
  admin: boolean;
  query: string;
  regionParam?: string;
  sportParam?: string;
}

function regionKey(region: RouteRegion | undefined, location: string | null): string {
  return region?.provinceShort ?? location?.split(" · ")[0] ?? "未标注";
}

/**
 * 全部轨迹页的筛选 / 汇总 / 缩略图全部在客户端算：
 * - 站长隐藏的轨迹不进入统计；站长本人仍能看到它们（带「已隐藏」标记）以便恢复。
 * - 访客看到的轨迹轮廓与缩略图都按每条轨迹自己的起 / 终点隐藏距离裁剪。
 */
export function TracksView({ all, cards, admin, query, regionParam, sportParam }: Props) {
  const view = useMemo(() => {
    const displayed = displayRoutes(all, admin);
    const sport: Sport | "all" =
      sportParam === "cycling" || sportParam === "hiking" || sportParam === "other"
        ? sportParam
        : "all";

    // 旧数据没有地点字段：省份 / 城市在导入时就已经算好写进 region_json，
    // 这里只读一列，不再对每条轨迹在 369 个城市多边形里反查。
    const cardBySlug = new Map(cards.map((card) => [card.slug, card]));

    const withRegion = displayed.map((activity) => {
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

    // 地图 / 缩略图都用按该活动隐私配置裁剪后的轮廓（站长自己看完整版）。
    const outlines = new Map<string, TrackPoint[]>();
    const mapRoutes: MapRoute[] = [];
    for (const card of cards) {
      if (!slugs.has(card.slug)) continue;
      const points = overviewPoints(admin ? card.points : maskRouteForVisitor(card.points, card));
      outlines.set(card.slug, points);
      mapRoutes.push({ slug: card.slug, sport: card.sport, points });
    }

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
      visible: activity.visible,
      preview: compactPreview(routePreviewPath(outlines.get(activity.slug) ?? [])),
    }));

    // 汇总口径只算公开轨迹：站长看到的隐藏项不把数字撑大，展示的就是访客口径。
    const publicRows = list.filter(({ activity }) => activity.visible !== false);
    const totalKm = publicRows.reduce((s, row) => s + row.activity.distanceKm, 0);
    const totalElev = publicRows.reduce((s, row) => s + (row.activity.elevationGainM ?? 0), 0);
    const maxAlt = Math.max(0, ...publicRows.map((row) => row.activity.maxAltitudeM ?? 0));

    return {
      sport,
      items,
      mapRoutes,
      scopedCount: scoped.length,
      regions: regionRows,
      totalKm,
      totalElev,
      maxAlt,
    };
  }, [all, cards, admin, query, regionParam, sportParam]);

  return (
    <TrackExplorer
      // 筛选条件变化时重置选中态，避免地图聚焦在已被筛掉的轨迹上
      key={[regionParam ?? "all", view.sport, query].join("|")}
      items={view.items}
      routes={view.mapRoutes}
      query={query}
      region={regionParam ?? null}
      sport={view.sport}
      scopedCount={view.scopedCount}
      regions={view.regions}
      totalKm={view.totalKm}
      totalElev={view.totalElev}
      maxAlt={view.maxAlt}
      admin={admin}
    />
  );
}

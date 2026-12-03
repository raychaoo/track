"use client";

import { TrackMapPanel } from "@/components/tracks/TrackMapPanel";
import { useTrackPoints } from "@/components/tracks/TrackPointsProvider";
import { Skeleton } from "@/components/ui/skeleton";

interface Props {
  slug: string;
  sport: string;
  title: string;
  ghost: { slug: string; sport: string; title: string; label: string } | null;
}

/** 详情页地图：点集来自客户端那一份 fetch，服务端不参与 */
export function DetailMap({ slug, sport, title, ghost }: Props) {
  const { points, ghostPoints, status } = useTrackPoints();

  if (status === "loading") {
    return (
      <div className="flex h-full w-full flex-col gap-3 bg-card p-4">
        <Skeleton className="h-full w-full rounded-2xl" />
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="size-3 animate-spin rounded-full border-2 border-brand/30 border-t-brand" />
          正在加载轨迹…
        </div>
      </div>
    );
  }

  if (!points) {
    return (
      <div className="grid h-full w-full place-items-center bg-card">
        <div className="px-6 text-center">
          <p className="text-sm font-semibold text-foreground">轨迹点暂不可用</p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            全量点没有留存或读取失败，下方指标与分段仍然可用。
          </p>
        </div>
      </div>
    );
  }

  return (
    <TrackMapPanel
      zoomControls
      route={{ slug, sport, title, points }}
      ghost={
        ghost && ghostPoints
          ? {
              route: {
                slug: ghost.slug,
                sport: ghost.sport,
                title: ghost.title,
                points: ghostPoints,
              },
              label: ghost.label,
            }
          : null
      }
    />
  );
}

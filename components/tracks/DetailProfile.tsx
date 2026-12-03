"use client";

import { ProfileChart } from "@/components/tracks/ProfileChart";
import { useTrackPoints } from "@/components/tracks/TrackPointsProvider";
import { Skeleton } from "@/components/ui/skeleton";
import { SurfaceCard } from "@/components/ui/surface-card";

interface Props {
  distanceKm: number;
  maxAltitude: number | null;
  avgHr: number | null;
  avgSpeed: number | null;
}

/** 详情页剖面：与 D1 里的指标同源（同一份全量点），不会出现「图比指标高几米」 */
export function DetailProfile({ distanceKm, maxAltitude, avgHr, avgSpeed }: Props) {
  const { points, status } = useTrackPoints();

  if (status === "loading") {
    return (
      <SurfaceCard title="轨迹数据剖面" desc="正在加载轨迹点…" contentClassName="pt-3 pb-4">
        <Skeleton className="h-[220px] w-full rounded-2xl" />
      </SurfaceCard>
    );
  }

  if (!points) {
    return (
      <SurfaceCard title="轨迹数据剖面" contentClassName="pt-3 pb-4">
        <p className="py-12 text-center text-[12.5px] text-muted-foreground">
          这条活动没有留存全量轨迹点，无法绘制剖面；指标与分段不受影响。
        </p>
      </SurfaceCard>
    );
  }

  return (
    <ProfileChart
      points={points}
      distanceKm={distanceKm}
      maxAltitude={maxAltitude}
      avgHr={avgHr}
      avgSpeed={avgSpeed}
    />
  );
}

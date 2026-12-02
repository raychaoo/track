import Link from "next/link";
import { TrackMap, type MapRoute } from "@/components/map/TrackMap";
import { SurfaceCard } from "@/components/ui/surface-card";

interface Props {
  routes: MapRoute[];
  routeCount: number;
  totalKm: number;
}

export function FootprintCard({ routes, routeCount, totalKm }: Props) {
  return (
    <SurfaceCard
      title="轨迹足迹"
      desc="当前筛选条件下所有历史路线的地理分布"
      action={
        <div className="flex items-center gap-3">
          <span className="rounded-full border border-border/70 bg-secondary/60 px-2.5 py-1 text-[10.5px] font-semibold tabular-nums text-muted-foreground">
            {routeCount} 条路线 · {Math.round(totalKm)} km
          </span>
          <Link
            href="/tracks"
            className="text-[11.5px] font-semibold text-muted-foreground transition-colors hover:text-brand-ink"
          >
            全部轨迹 →
          </Link>
        </div>
      }
      contentClassName="overflow-hidden rounded-b-3xl pt-0 pb-0"
    >
      <div className="relative h-[380px] overflow-hidden rounded-b-3xl max-sm:h-[260px]">
        <TrackMap routes={routes} />
        <div className="pointer-events-none absolute bottom-3 left-3 flex gap-2 rounded-full border border-border/70 bg-card/85 px-3 py-1.5 text-[10.5px] font-semibold backdrop-blur">
          <span className="flex items-center gap-1.5">
            <i className="size-1.5 rounded-full bg-cycling" />
            骑行
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-1.5 rounded-full bg-hiking" />
            徒步
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-1.5 rounded-full bg-other" />
            越野
          </span>
        </div>
      </div>
    </SurfaceCard>
  );
}

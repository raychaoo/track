"use client";

import { useMemo } from "react";
import { useTrackPoints } from "@/components/tracks/TrackPointsProvider";
import { compareAtKm } from "@/lib/data/sameRoute";
import { formatSplitTime } from "@/lib/data/splits";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  ghost: { label: string; distanceKm: number } | null;
}

/**
 * 「每 5km 用时差」条：需要两条轨迹的点集，所以和地图共用同一份客户端数据。
 * 拿不到幽灵轨迹时整块不渲染，页面其它部分照常。
 */
export function GhostCompare({ ghost }: Props) {
  const { points, ghostPoints } = useTrackPoints();

  const compare = useMemo(
    () => (points && ghostPoints ? compareAtKm(points, ghostPoints, 5) : []),
    [points, ghostPoints]
  );

  if (!ghost || !compare.length) return null;

  return (
    <div className="mt-3 border-t border-border/60 pt-3">
      <div className="mb-2 flex items-baseline justify-between text-[10.5px] text-muted-foreground">
        <span>每 5km 用时差（左 = 更快）</span>
        <span>
          幽灵 {ghost.label} · {formatNumber(ghost.distanceKm, 1)} km
        </span>
      </div>
      <ul className="flex max-w-[880px] flex-col gap-1">
        {compare.slice(0, 10).map((mark) => {
          const delta = mark.deltaSec ?? 0;
          const width = Math.min(50, (Math.abs(delta) / 300) * 50);
          return (
            <li
              key={mark.km}
              className="grid grid-cols-[44px_minmax(0,1fr)_70px] items-center gap-2 text-[10.5px] tabular-nums"
            >
              <span className="text-muted-foreground">{mark.km} km</span>
              <span className="relative h-2 rounded-full bg-surface-3">
                <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
                <span
                  className="absolute inset-y-0 rounded-full"
                  style={{
                    width: `${width}%`,
                    left: delta < 0 ? `${50 - width}%` : "50%",
                    background: delta < 0 ? "var(--hiking)" : "var(--brand)",
                  }}
                />
              </span>
              <span
                className={cn(
                  "text-right font-semibold",
                  delta < 0 ? "text-hiking" : "text-[var(--brand-ink)]"
                )}
              >
                {delta < 0 ? "−" : "+"}
                {formatSplitTime(Math.abs(delta))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

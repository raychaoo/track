import { SurfaceCard } from "@/components/ui/surface-card";
import type { ClimbBucket } from "@/lib/data/insights";
import { formatNumber } from "@/lib/format";

export function ClimbMix({ buckets }: { buckets: ClimbBucket[] }) {
  return (
    <SurfaceCard
      fill
      title="爬升密度画像"
      desc="按每公里爬升给路线自动分类"
      contentClassName="pt-3 pb-3"
    >
      <div className="flex flex-col gap-3">
        {buckets.map((b) => (
          <div key={b.key}>
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[12px] font-semibold">{b.label}</span>
                <span className="text-[10px] text-muted-foreground">{b.hint}</span>
              </div>
              <span className="text-[10.5px] tabular-nums text-muted-foreground">
                {b.count} 次 ·{" "}
                <span data-count data-value={b.distanceKm} data-decimals={0}>
                  {formatNumber(b.distanceKm, 0)}
                </span>{" "}
                km
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <span
                data-grow="x"
                className="block h-full rounded-full"
                style={{
                  width: `${Math.max(1, (b.distanceKm / Math.max(1, buckets.reduce((s, x) => s + x.distanceKm, 0))) * 100)}%`,
                  background: b.color,
                }}
              />
            </div>
            <div className="mt-1 flex gap-3 text-[10px] tabular-nums text-muted-foreground">
              <span>均速 {b.avgSpeed.toFixed(1)} km/h</span>
              <span>均心率 {Math.round(b.avgHr)} bpm</span>
            </div>
          </div>
        ))}
      </div>
    </SurfaceCard>
  );
}

import { SurfaceCard } from "@/components/ui/surface-card";
import type { ClimbBucket } from "@/lib/data/insights";
import { formatNumber } from "@/lib/format";

export function ClimbMix({ buckets }: { buckets: ClimbBucket[] }) {
  const total = buckets.reduce((s, b) => s + b.distanceKm, 0) || 1;

  return (
    <SurfaceCard
      title="地形分布"
      desc="按爬升密度（m/km）拆分，看不同地形的速度与心率"
      contentClassName="pt-4 pb-3"
    >
      <div className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
        {buckets.map((b) => (
          <span
            key={b.key}
            className="rounded-full"
            style={{
              flexGrow: Math.max(0.02, b.distanceKm / total),
              background: b.color,
            }}
            title={`${b.label} ${Math.round((b.distanceKm / total) * 100)}%`}
          />
        ))}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {buckets.map((b) => (
          <div
            key={b.key}
            className="rounded-2xl border border-border/60 bg-secondary/40 px-3 py-2.5"
          >
            <div className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full" style={{ background: b.color }} />
              <span className="text-[11.5px] font-semibold">{b.label}</span>
            </div>
            <div className="mt-0.5 text-[9.5px] text-muted-foreground">{b.hint}</div>
            <div className="mt-2 flex items-baseline gap-1 text-[17px] font-semibold tabular-nums">
              {formatNumber(b.distanceKm, 0)}
              <i className="text-[9.5px] font-medium not-italic text-muted-foreground">km</i>
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] tabular-nums text-muted-foreground">
              <span>{b.avgSpeed.toFixed(1)} km/h</span>
              <span>{Math.round(b.avgHr)} bpm</span>
            </div>
          </div>
        ))}
      </div>
    </SurfaceCard>
  );
}

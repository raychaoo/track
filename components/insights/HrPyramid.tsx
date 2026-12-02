import { SurfaceCard } from "@/components/ui/surface-card";
import type { HrZone } from "@/lib/data/insights";

function duration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function HrPyramid({ zones }: { zones: HrZone[] }) {
  const max = Math.max(1, ...zones.map((z) => z.pct));
  const easy = zones.slice(0, 2).reduce((s, z) => s + z.pct, 0);
  const hard = zones.slice(3).reduce((s, z) => s + z.pct, 0);

  return (
    <SurfaceCard
      title="心率区间分布"
      desc="按最大心率 195 bpm 划档，低强度占比越高越偏有氧"
      action={
        <span className="rounded-full bg-secondary/70 px-2.5 py-1 text-[10.5px] font-semibold tabular-nums">
          Z1–Z2 {easy.toFixed(0)}% · Z4–Z5 {hard.toFixed(0)}%
        </span>
      }
      contentClassName="pt-4 pb-3"
    >
      <ul className="flex flex-col gap-2">
        {zones.map((zone) => (
          <li key={zone.name} className="grid grid-cols-[42px_minmax(0,1fr)_52px_44px] items-center gap-3">
            <span className="text-[11.5px] font-semibold tabular-nums">
              {zone.name}
              <i className="ml-1 text-[9.5px] font-medium not-italic text-muted-foreground">
                {zone.range}
              </i>
            </span>
            <span className="h-2.5 overflow-hidden rounded-full bg-surface-3">
              <span
                className="bar-grow-x block h-full rounded-full"
                style={{ width: `${Math.max(1, (zone.pct / max) * 100)}%`, background: zone.color }}
              />
            </span>
            <span className="text-right text-[11px] tabular-nums text-muted-foreground">
              {duration(zone.seconds)}
            </span>
            <span className="text-right text-[11.5px] font-semibold tabular-nums">
              {zone.pct.toFixed(0)}%
            </span>
          </li>
        ))}
      </ul>
    </SurfaceCard>
  );
}

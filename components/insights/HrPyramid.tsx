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
      fill
      title="心率区间分布"
      desc="Z1–Z5 时间占比，识别极化训练"
      contentClassName="pt-3 pb-3"
    >
      <ul className="flex flex-col gap-[7px]">
        {zones.map((zone) => (
          <li
            key={zone.code}
            className="grid grid-cols-[16px_26px_64px_minmax(0,1fr)_38px_56px] items-center gap-2"
          >
            <span className="text-[10.5px] font-semibold text-muted-foreground">{zone.code}</span>
            <span className="text-[10.5px] text-muted-foreground">{zone.name}</span>
            <span className="text-[10px] tabular-nums text-muted-foreground">{zone.range}</span>
            <span className="h-2 overflow-hidden rounded-full bg-surface-3">
              <span
                data-grow="x"
                className="block h-full rounded-full"
                style={{ width: `${Math.max(1, (zone.pct / max) * 100)}%`, background: zone.color }}
              />
            </span>
            <span className="text-right text-[10.5px] font-semibold tabular-nums">
              <span data-count data-value={zone.pct} data-decimals={0}>
                {zone.pct.toFixed(0)}
              </span>
              %
            </span>
            <span className="text-right text-[10px] tabular-nums text-muted-foreground">
              {duration(zone.seconds)}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2.5">
        <span className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground">
          POLARIZATION
        </span>
        <span className="text-[11px] text-muted-foreground">
          低强度{" "}
          <b className="font-semibold tabular-nums text-foreground/80">
            <span data-count data-value={easy} data-decimals={0}>
              {easy.toFixed(0)}
            </span>
            %
          </b>
          {" · "}高强度{" "}
          <b className="font-semibold tabular-nums text-foreground/80">
            <span data-count data-value={hard} data-decimals={0}>
              {hard.toFixed(0)}
            </span>
            %
          </b>
        </span>
      </div>
    </SurfaceCard>
  );
}

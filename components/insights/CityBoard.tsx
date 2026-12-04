import { SurfaceCard } from "@/components/ui/surface-card";
import type { CityRow } from "@/lib/data/insights";
import { formatDate, formatNumber } from "@/lib/format";

export function CityBoard({ rows }: { rows: CityRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.km));

  return (
    <SurfaceCard
      fill
      title="城市足迹"
      desc="按地点聚合的里程与打卡"
      contentClassName="pt-3 pb-3"
    >
      <ul className="flex flex-col gap-2.5">
        {rows.map((row) => (
          <li key={row.location}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[12px] font-semibold">{row.location}</span>
              <span className="flex-none text-[10px] tabular-nums text-muted-foreground">
                {row.count} 次 · 最高 {formatNumber(row.maxAltitude, 0)} m
              </span>
            </div>
            <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-surface-3">
              <span
                data-grow="x"
                className="block h-full rounded-full bg-cycling"
                style={{ width: `${Math.max(2, (row.km / max) * 100)}%` }}
              />
            </div>
            <div className="mt-1 flex items-baseline justify-between text-[10px] tabular-nums text-muted-foreground">
              <span>
                <b className="font-semibold text-foreground/80">
                  <span data-count data-value={row.km} data-decimals={1}>
                    {formatNumber(row.km, 1)}
                  </span>
                </b>{" "}
                km
              </span>
              <span>最近 {formatDate(row.lastDate)}</span>
            </div>
          </li>
        ))}
      </ul>
    </SurfaceCard>
  );
}

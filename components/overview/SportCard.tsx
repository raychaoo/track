import { SurfaceCard } from "@/components/ui/surface-card";
import type { SportShare } from "@/lib/data/stats";
import { formatNumber, SPORT_LABEL } from "@/lib/format";
import type { Sport } from "@/lib/types";

const COLOR: Record<Sport, string> = {
  cycling: "var(--cycling)",
  hiking: "var(--hiking)",
  other: "var(--other)",
};

export function SportCard({ shares, total }: { shares: SportShare[]; total: number }) {
  return (
    <SurfaceCard title="运动分布" desc="按运动类型拆分的里程占比" contentClassName="flex flex-col pt-4 pb-4">
      <div className="mb-4 flex h-[10px] gap-[3px]" role="img" aria-label="里程占比">
        {shares.map((s) => (
          <span
            key={s.sport}
            data-grow="x"
            className="rounded-full"
            style={{ flexGrow: Math.max(0.02, s.share), background: COLOR[s.sport] }}
            title={`${SPORT_LABEL[s.sport]} ${Math.round(s.share * 100)}%`}
          />
        ))}
      </div>

      <ul className="flex flex-col">
        {shares.map((s) => (
          <li
            key={s.sport}
            className="grid grid-cols-[8px_1fr_auto_auto] items-center gap-2.5 border-b border-border/50 py-2 last:border-b-0"
          >
            <span
              className="size-2 rounded-full"
              style={{ background: COLOR[s.sport] }}
              aria-hidden="true"
            />
            <span className="flex items-baseline gap-1.5 text-[12.5px] font-semibold">
              {SPORT_LABEL[s.sport]}
              <span className="text-[11px] font-medium text-muted-foreground">{s.count} 次</span>
            </span>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              ↑{" "}
              <b className="font-medium">
                <span data-count data-value={s.elevationGainM} data-decimals={0}>
                  {formatNumber(s.elevationGainM, 0)}
                </span>
              </b>{" "}
              m
            </span>
            <span className="flex items-baseline justify-end gap-1 text-[12.5px] font-semibold tabular-nums">
              <span data-count data-value={s.distanceKm} data-decimals={1}>
                {formatNumber(s.distanceKm, 1)}
              </span>
              <i className="text-[10px] font-medium not-italic text-muted-foreground">km</i>
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5">
        <span className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground">
          TOTAL
        </span>
        <strong className="text-[12.5px] font-semibold tabular-nums">
          <span data-count data-value={total} data-decimals={1}>
            {formatNumber(total, 1)}
          </span>{" "}
          km
        </strong>
      </div>
    </SurfaceCard>
  );
}

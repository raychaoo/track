import { SurfaceCard } from "@/components/ui/surface-card";
import type { LoadWeek } from "@/lib/data/insights";
import { formatNumber } from "@/lib/format";

export function LoadChart({ weeks }: { weeks: LoadWeek[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.load));
  const total = weeks.reduce((s, w) => s + w.load, 0);
  const current = weeks.at(-1)?.load ?? 0;

  return (
    <SurfaceCard
      fill
      title="训练负荷 TRIMP"
      desc="按心率储备加权，比里程更能反映真实消耗"
      action={
        <span className="text-[26px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
          <span data-count data-value={Math.round(current)} data-decimals={0}>
            {Math.round(current)}
          </span>
          <i className="ml-1.5 text-[10.5px] font-medium not-italic text-muted-foreground">
            本周负荷 TRIMP
          </i>
        </span>
      }
      contentClassName="pt-4 pb-3"
    >
      <div className="flex h-[186px] items-stretch gap-[3px]">
        {weeks.map((w, i) => {
          const last = i === weeks.length - 1;
          return (
            <div key={w.key} className="group flex flex-1 flex-col items-center gap-1">
              <span className="text-[8.5px] tabular-nums text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                {Math.round(w.load)}
              </span>
              <div className="flex w-full flex-1 items-end">
                <div
                  data-grow="y"
                  className={`w-full rounded-t-[3px] transition-colors ${
                    last ? "bg-brand" : "bg-[#e2dcd4] dark:bg-[#241d17]"
                  }`}
                  style={{ height: `${Math.max(1.5, (w.load / max) * 100)}%` }}
                  title={`${w.label} 当周 · TRIMP ${Math.round(w.load)}`}
                />
              </div>
              <span className="text-[8.5px] whitespace-nowrap tabular-nums text-muted-foreground">
                {w.label}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
        <span>近 12 周累计</span>
        <strong className="font-semibold tabular-nums text-foreground/80">
          <span data-count data-value={total} data-decimals={0}>
            {formatNumber(total, 0)}
          </span>{" "}
          TRIMP
        </strong>
      </div>
    </SurfaceCard>
  );
}

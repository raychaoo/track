import Link from "next/link";
import { formatNumber } from "@/lib/format";
import type { ExplorationStats } from "@/lib/data/metrics";

interface Props {
  efNow: number;
  efAll: number;
  load: number;
  explore: ExplorationStats;
}

const CELL =
  "flex flex-col gap-1 rounded-[22px] border border-border/70 bg-card px-4 py-3.5 shadow-[var(--shadow-soft)] transition-colors";

export function InsightStrip({ efNow, efAll, load, explore }: Props) {
  return (
    <div className="mt-3.5 grid grid-cols-[repeat(3,minmax(0,1fr))_auto] gap-2.5 max-lg:grid-cols-3 max-sm:grid-cols-2">
      <Link href="/insights" className={`${CELL} group hover:bg-secondary/60`}>
        <small className="text-[10.5px] font-semibold text-muted-foreground">当前 EF</small>
        <strong className="flex items-baseline gap-1 text-[22px] leading-tight font-semibold tracking-[-0.02em] tabular-nums">
          {efNow ? (
            <span data-count data-value={efNow} data-decimals={1}>
              {efNow.toFixed(1)}
            </span>
          ) : (
            "—"
          )}
        </strong>
        <em className="text-[11px] not-italic text-muted-foreground">骑行均值 {efAll.toFixed(1)}</em>
      </Link>

      <Link href="/insights" className={`${CELL} hover:bg-secondary/60`}>
        <small className="text-[10.5px] font-semibold text-muted-foreground">近 7 天负荷</small>
        <strong className="flex items-baseline gap-1 text-[22px] leading-tight font-semibold tracking-[-0.02em] tabular-nums">
          <span data-count data-value={Math.round(load)} data-decimals={0}>
            {Math.round(load)}
          </span>
        </strong>
        <em className="text-[11px] not-italic text-muted-foreground">TRIMP</em>
      </Link>

      <Link href="/insights" className={`${CELL} hover:bg-secondary/60`}>
        <small className="text-[10.5px] font-semibold text-muted-foreground">新探索</small>
        <strong className="flex items-baseline gap-1 text-[22px] leading-tight font-semibold tracking-[-0.02em] tabular-nums">
          <span data-count data-value={explore.newKm} data-decimals={0}>
            {formatNumber(explore.newKm, 0)}
          </span>
          <i className="text-[11px] font-medium not-italic text-muted-foreground">km</i>
        </strong>
        <em className="text-[11px] not-italic text-muted-foreground">
          {formatNumber(explore.cells, 0)} 个网格
        </em>
      </Link>

      <Link
        href="/insights"
        className="flex items-center gap-2 rounded-[22px] border border-brand/20 bg-[var(--brand-soft)] px-5 text-[12.5px] font-semibold text-brand-ink transition-colors hover:bg-brand/20 max-lg:col-span-3 max-sm:col-span-2 max-sm:justify-center max-sm:py-3.5"
      >
        训练分析
        <svg viewBox="0 0 16 16" className="size-3.5" fill="none" aria-hidden="true">
          <path
            d="M3 8H13M13 8L9 4M13 8L9 12"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Link>
    </div>
  );
}

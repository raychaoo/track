import Link from "next/link";
import { SurfaceCard } from "@/components/ui/surface-card";
import { formatDateShort, formatDuration, formatNumber, SPORT_LABEL } from "@/lib/format";
import type { ActivitySummary, Sport } from "@/lib/types";

const DOT: Record<Sport, string> = {
  cycling: "bg-cycling",
  hiking: "bg-hiking",
  other: "bg-other",
};

export function Ledger({ activities, limit = 8 }: { activities: ActivitySummary[]; limit?: number }) {
  const rows = activities.slice(0, limit);

  return (
    <SurfaceCard
      title="活动记录"
      desc="点击任意记录，进入轨迹详情与心率 / 海拔剖面"
      action={
        <Link
          href="/tracks"
          className="text-[11.5px] font-semibold text-muted-foreground transition-colors hover:text-brand-ink"
        >
          全部 {activities.length} 条 →
        </Link>
      }
      contentClassName="pt-2 pb-3"
    >
      <ul>
        {rows.map((a) => (
          <li key={a.slug}>
            <Link
              href={`/tracks/${a.slug}`}
              className="group grid grid-cols-[10px_minmax(0,1fr)_auto_auto_auto] items-center gap-3 border-b border-border/40 py-2.5 last:border-b-0"
            >
              <span className={`size-2 rounded-full ${DOT[a.sport]}`} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block truncate text-[12.5px] font-semibold group-hover:text-brand-ink">
                  {a.title}
                </span>
                <span className="block text-[10.5px] text-muted-foreground">
                  {formatDateShort(a.startedAt)} · {SPORT_LABEL[a.sport]}
                </span>
              </span>
              <span className="text-right text-[11.5px] tabular-nums text-muted-foreground">
                {formatDuration(a.durationSec)}
              </span>
              <span className="text-right text-[11.5px] tabular-nums text-muted-foreground">
                ↑ {formatNumber(a.elevationGainM ?? 0, 0)} m
              </span>
              <span className="flex items-baseline justify-end gap-1 text-[13px] font-semibold tabular-nums">
                {formatNumber(a.distanceKm, 1)}
                <i className="text-[9.5px] font-medium not-italic text-muted-foreground">km</i>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </SurfaceCard>
  );
}

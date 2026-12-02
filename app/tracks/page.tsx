import type { Metadata } from "next";
import Link from "next/link";
import { TrackMap } from "@/components/map/TrackMap";
import { RoutePreview } from "@/components/tracks/RoutePreview";
import { Badge } from "@/components/ui/badge";
import { getStore } from "@/lib/db";
import { formatDateShort, formatDuration, formatNumber, SPORT_LABEL } from "@/lib/format";

export const metadata: Metadata = {
  title: "全部轨迹",
  description: "按时间倒序浏览全部骑行与徒步轨迹。",
};
export const dynamic = "force-dynamic";

const SPORT_BADGE: Record<string, string> = {
  cycling: "text-cycling border-cycling/30",
  hiking: "text-hiking border-hiking/30",
  other: "text-other border-other/30",
};

export default async function TracksPage() {
  const store = await getStore();
  const [list, routes] = await Promise.all([store.listSummaries(), store.listRoutes()]);
  const totalKm = list.reduce((s, a) => s + a.distanceKm, 0);

  return (
    <div className="pt-6 max-sm:pt-[18px]">
      <header className="mb-[18px] flex items-end justify-between gap-5">
        <div>
          <h1 className="mb-1.5 text-[30px] font-semibold tracking-[-0.03em] max-sm:text-2xl">
            全部轨迹
          </h1>
          <p className="text-[12.5px] text-muted-foreground">
            {list.length} 条记录 · 共 {formatNumber(totalKm, 1)} km · 按时间倒序
          </p>
        </div>
      </header>

      <div className="relative mb-3.5 h-[360px] overflow-hidden rounded-[28px] border border-border/80 shadow-[var(--shadow-card)] max-sm:h-[240px]">
        <TrackMap routes={routes.map((r) => ({ ...r, points: r.points }))} />
        <div className="pointer-events-none absolute bottom-3 left-3 z-[500] flex gap-2 rounded-full border border-border/70 bg-card/85 px-3 py-1.5 text-[10.5px] font-semibold backdrop-blur">
          <span className="flex items-center gap-1.5">
            <i className="size-1.5 rounded-full bg-cycling" />
            骑行
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-1.5 rounded-full bg-hiking" />
            徒步
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-1.5 rounded-full bg-other" />
            越野
          </span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3.5 max-lg:grid-cols-2 max-sm:grid-cols-1 max-sm:gap-3">
        {list.map((a) => (
          <Link
            key={a.slug}
            href={`/tracks/${a.slug}`}
            className="group flex flex-col overflow-hidden rounded-3xl border border-border/80 bg-card shadow-[var(--shadow-card)] transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-float)]"
          >
            <div className="relative aspect-[16/10] overflow-hidden border-b border-border/50 bg-[radial-gradient(120%_90%_at_50%_0%,var(--surface-2),var(--card)_70%)]">
              <div className="absolute inset-6">
                <RoutePreview path={a.preview} sport={a.sport} />
              </div>
              <Badge
                variant="outline"
                className={`absolute top-3 left-3 rounded-full bg-card text-[10.5px] font-semibold ${SPORT_BADGE[a.sport] ?? ""}`}
              >
                {SPORT_LABEL[a.sport]}
              </Badge>
            </div>
            <div className="px-4 pt-3.5 pb-4">
              <div className="flex items-baseline justify-between gap-2.5">
                <h2 className="truncate text-[13.5px] font-semibold tracking-[-0.01em]">
                  {a.title}
                </h2>
                <span className="flex-none text-[11px] text-muted-foreground">
                  {formatDateShort(a.startedAt)}
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-3 text-[11.5px] tabular-nums text-muted-foreground">
                <span className="flex items-baseline gap-1 text-[15px] font-semibold text-foreground">
                  {formatNumber(a.distanceKm, 1)}
                  <i className="text-[10px] font-medium not-italic text-muted-foreground">km</i>
                </span>
                <span>{formatDuration(a.durationSec)}</span>
                <span>↑ {formatNumber(a.elevationGainM ?? 0, 0)} m</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

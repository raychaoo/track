import type { Metadata } from "next";
import Link from "next/link";
import { TrackMap } from "@/components/map/TrackMap";
import { TrackSearch } from "@/components/tracks/TrackSearch";
import { RoutePreview } from "@/components/tracks/RoutePreview";
import { getStore } from "@/lib/db";
import { formatDateShort, formatNumber, SPORT_LABEL } from "@/lib/format";
import type { Sport } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "全部轨迹",
  description: "按时间倒序浏览全部骑行与徒步轨迹。",
};
export const dynamic = "force-dynamic";

const DOT: Record<string, string> = {
  cycling: "bg-cycling",
  hiking: "bg-hiking",
  other: "bg-other",
};

const TONE: Record<string, string> = {
  cycling: "text-cycling",
  hiking: "text-hiking",
  other: "text-other",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

export default async function TracksPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const regionParam = first(sp.region);
  const sportParam = first(sp.sport);
  const query = (first(sp.q) ?? "").trim();
  const sport: Sport | "all" =
    sportParam === "cycling" || sportParam === "hiking" || sportParam === "other"
      ? sportParam
      : "all";

  const store = await getStore();
  const [all, routes] = await Promise.all([store.listSummaries(), store.listRoutes()]);

  const scoped = all.filter((a) => sport === "all" || a.sport === sport);
  const regions = new Map<string, number>();
  for (const a of scoped) {
    const key = (a.location ?? "未标注").split(" · ")[0];
    regions.set(key, (regions.get(key) ?? 0) + 1);
  }
  const regionRows = [...regions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7);

  const q = query.toLowerCase();
  const list = scoped
    .filter((a) => (regionParam ? (a.location ?? "未标注").startsWith(regionParam) : true))
    .filter((a) =>
      q
        ? a.title.toLowerCase().includes(q) ||
          (a.location ?? "").toLowerCase().includes(q) ||
          a.startedAt.includes(q)
        : true
    );

  const slugs = new Set(list.map((a) => a.slug));
  const mapRoutes = routes.filter((r) => slugs.has(r.slug));

  const totalKm = list.reduce((s, a) => s + a.distanceKm, 0);
  const totalElev = list.reduce((s, a) => s + (a.elevationGainM ?? 0), 0);
  const maxAlt = Math.max(0, ...list.map((a) => a.maxAltitudeM ?? 0));

  return (
    <div className="grid h-[calc(100vh-118px)] grid-cols-[336px_minmax(0,1fr)] gap-3.5 pt-5 max-lg:h-auto max-lg:grid-cols-1">
      <aside className="flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-border/80 bg-card shadow-[var(--shadow-card)]">
        <div className="px-5 pt-4 pb-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground">
              <span className="size-1.5 rounded-full bg-brand" />
              TRACK LIBRARY
            </span>
          </div>
          <h1 className="mt-1.5 text-[24px] font-semibold tracking-[-0.03em]">全部轨迹</h1>
          <p className="text-[11px] text-muted-foreground">
            {list.length} 条历史路线 · {query ? `搜索「${query}」` : (regionParam ?? "全国分布")}
          </p>

          <TrackSearch initial={query} region={regionParam} sport={sport} />

          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {[
              { label: "总里程", value: formatNumber(totalKm, 1), unit: "km" },
              { label: "总爬升", value: formatNumber(totalElev, 0), unit: "m" },
              { label: "最高海拔", value: formatNumber(maxAlt, 0), unit: "m" },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-secondary/60 px-2.5 py-2">
                <div className="text-[9.5px] text-muted-foreground">{item.label}</div>
                <div className="mt-0.5 flex items-baseline gap-0.5 text-[13px] font-semibold tabular-nums">
                  {item.value}
                  <i className="text-[8.5px] font-medium not-italic text-muted-foreground">
                    {item.unit}
                  </i>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <Link
              href="/tracks"
              className={cn(
                "rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors",
                !regionParam
                  ? "border-transparent bg-[var(--brand-soft)] text-brand-ink"
                  : "border-border/70 text-muted-foreground hover:text-foreground"
              )}
            >
              全部 {scoped.length}
            </Link>
            {regionRows.map(([name, count]) => (
              <Link
                key={name}
                href={`/tracks?region=${encodeURIComponent(name)}`}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors",
                  regionParam === name
                    ? "border-transparent bg-[var(--brand-soft)] text-brand-ink"
                    : "border-border/70 text-muted-foreground hover:text-foreground"
                )}
              >
                {name} {count}
              </Link>
            ))}
          </div>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto border-t border-border/50 px-2 pb-3">
          {list.length === 0 ? (
            <li className="px-3 py-8 text-center text-[11.5px] text-muted-foreground">
              没有匹配的轨迹
            </li>
          ) : null}
          {list.map((a) => (
            <li key={a.slug}>
              <Link
                href={`/tracks/${a.slug}`}
                className="group flex items-center gap-2.5 rounded-2xl px-2 py-2 transition-colors hover:bg-secondary/60"
              >
                <span className="grid size-11 flex-none place-items-center rounded-xl bg-secondary/70 p-1.5">
                  <RoutePreview path={a.preview} sport={a.sport} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[10px]">
                    <i className={cn("size-1.5 rounded-full", DOT[a.sport])} aria-hidden="true" />
                    <span className={cn("font-semibold", TONE[a.sport])}>
                      {SPORT_LABEL[a.sport]}
                    </span>
                    <span className="text-muted-foreground">{formatDateShort(a.startedAt)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[12.5px] font-semibold group-hover:text-brand-ink">
                    {a.title}
                  </span>
                  <span className="mt-0.5 flex gap-2 text-[10px] tabular-nums text-muted-foreground">
                    <span>{formatNumber(a.distanceKm, 1)} km</span>
                    <span>↑ {formatNumber(a.elevationGainM ?? 0, 0)} m</span>
                    <span>{a.avgHr ?? "—"} bpm</span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>

      <div className="relative min-h-[420px] overflow-hidden rounded-[28px] border border-border/80 shadow-[var(--shadow-card)]">
        <TrackMap routes={mapRoutes} key={mapRoutes.map((r) => r.slug).join("-")} />

        <div className="pointer-events-none absolute top-3 right-3 z-[500] flex gap-2 rounded-full border border-border/70 bg-card/85 px-3 py-1.5 text-[10.5px] font-semibold backdrop-blur">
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

        <div className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-full border border-border/70 bg-card/85 px-3 py-1.5 text-[10.5px] font-semibold text-muted-foreground backdrop-blur">
          ROUTES {list.length}
        </div>
      </div>
    </div>
  );
}

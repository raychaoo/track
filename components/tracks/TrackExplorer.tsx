"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SportLegend } from "@/components/map/SportLegend";
import { TrackMap, type MapRoute } from "@/components/map/TrackMap";
import { RoutePreview } from "@/components/tracks/RoutePreview";
import { TrackSearch } from "@/components/tracks/TrackSearch";
import { Button } from "@/components/ui/button";
import { sportsWithData } from "@/lib/data/stats";
import { formatNumber, SPORT_LABEL } from "@/lib/format";
import type { Sport } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface TrackListItem {
  slug: string;
  sport: Sport;
  title: string;
  location: string | null;
  /** 省份 + 途经城市的短标签，用于列表行和地图卡片 */
  region: string | null;
  startedAt: string;
  distanceKm: number;
  elevationGainM: number | null;
  maxAltitudeM: number | null;
  maxSpeedKmh: number | null;
  avgHr: number | null;
  maxHr: number | null;
  /** 站长已隐藏：只对站长显示，带「已隐藏」标记 */
  visible: boolean;
  preview: string;
  /** 搜索用的一次成型小写串：标题 / 地点 / 途经城市 / 日期 */
  search: string;
}

interface RegionRow {
  name: string;
  count: number;
}

interface Props {
  items: TrackListItem[];
  routes: MapRoute[];
  query: string;
  region: string | null;
  sport: Sport | "all";
  scopedCount: number;
  regions: RegionRow[];
  /** 站长登录后可以看到被隐藏的轨迹（便于恢复），汇总数字仍是公开口径 */
  admin: boolean;
}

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

const PILL_TONE: Record<string, string> = {
  cycling: "border-cycling/30 text-cycling",
  hiking: "border-hiking/30 text-hiking",
  other: "border-other/30 text-other",
};

function shortDate(iso: string) {
  return iso.slice(0, 10);
}

/**
 * 全部轨迹：左侧列表 + 右侧地图。
 * 点击列表项只做“选中并聚焦”，不跳页；卡片上的按钮才进入单次详情。
 */
export function TrackExplorer({
  items,
  routes,
  query: initialQuery,
  region,
  sport,
  scopedCount,
  regions,
  admin,
}: Props) {
  /** 搜索在本地做：输入即过滤，不再为每个关键词打一次服务端（见 TrackSearch 注释） */
  const [query, setQuery] = useState(initialQuery);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.search.includes(q));
  }, [items, query]);
  const visibleSlugs = useMemo(() => new Set(visible.map((item) => item.slug)), [visible]);
  const visibleRoutes = useMemo(
    () => routes.filter((route) => visibleSlugs.has(route.slug)),
    [routes, visibleSlugs]
  );
  // 汇总数字跟着筛选走：搜索后仍显示全量合计会让人以为筛错了
  const totals = useMemo(
    () =>
      visible.reduce(
        (acc, item) => ({
          km: acc.km + item.distanceKm,
          elev: acc.elev + (item.elevationGainM ?? 0),
          alt: Math.max(acc.alt, item.maxAltitudeM ?? 0),
        }),
        { km: 0, elev: 0, alt: 0 }
      ),
    [visible]
  );
  const [selection, setSelection] = useState<{ slug: string; nonce: number } | null>(null);
  const [focus, setFocus] = useState<{ slug: string; nonce: number } | null>(null);
  const [mapStyle, setMapStyle] = useState<"standard" | "glow">("standard");
  const selectedSlug = selection?.slug ?? null;
  const selected = useMemo(
    () => visible.find((item) => item.slug === selectedSlug) ?? null,
    [visible, selectedSlug]
  );
  const listRef = useRef<HTMLUListElement>(null);
  const mapStageRef = useRef<HTMLDivElement>(null);

  // 搜索把当前选中的轨迹过滤掉时，清掉选中态，免得地图还停在一条不在列表里的线上
  useEffect(() => {
    if (selectedSlug && !visibleSlugs.has(selectedSlug)) {
      setSelection(null);
      setFocus(null);
    }
  }, [selectedSlug, visibleSlugs]);

  // 描边样式是浏览偏好：筛选 / 搜索会重建组件，从本地恢复而不是回到默认
  useEffect(() => {
    try {
      if (localStorage.getItem("track_map_style") === "glow") setMapStyle("glow");
    } catch {
      /* 隐私模式读不到就保持默认 */
    }
  }, []);

  const changeMapStyle = (next: "standard" | "glow") => {
    setMapStyle(next);
    try {
      localStorage.setItem("track_map_style", next);
    } catch {
      /* 忽略写入失败 */
    }
  };

  const selectTrack = (slug: string) => {
    setSelection((prev) => ({ slug, nonce: (prev?.nonce ?? 0) + 1 }));
    // 已经在看某条轨迹的放大视图时，切到另一条先回到总览，避免高亮的新轨迹在视野外
    setFocus((prev) => (prev && prev.slug !== slug ? null : prev));
    // 窄屏是上下堆叠：选中后把地图滚进视野，否则用户看不到高亮结果
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => {
        mapStageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  const focusSelected = () => {
    if (!selectedSlug) return;
    setFocus((prev) => ({ slug: selectedSlug, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  const clearSelection = () => {
    setSelection(null);
    setFocus(null);
  };

  // 点了地图上的线之后，把侧栏对应条目滚进视野
  useEffect(() => {
    if (!selectedSlug) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-slug="${selectedSlug}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [selectedSlug]);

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
            {visible.length} 条历史路线 · {query ? `搜索「${query}」` : (region ?? "全国分布")}
          </p>
          {admin ? (
            <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
              站长视图：已隐藏的轨迹仍会列出（带标记），但不会进入任何统计。
            </p>
          ) : null}

          <TrackSearch
            value={query}
            onChange={setQuery}
            region={region ?? undefined}
            sport={sport}
          />

          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {[
              { label: "总里程", value: formatNumber(totals.km, 1), unit: "km" },
              { label: "总爬升", value: formatNumber(totals.elev, 0), unit: "m" },
              { label: "最高海拔", value: formatNumber(totals.alt, 0), unit: "m" },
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
            <FilterChip href={buildHref({ sport, query })} active={!region}>
              全部 {scopedCount}
            </FilterChip>
            {regions.map((row) => (
              <FilterChip
                key={row.name}
                href={buildHref({ region: row.name, sport, query })}
                active={region === row.name}
              >
                {row.name} {row.count}
              </FilterChip>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[9px] font-semibold tracking-[0.08em] text-muted-foreground">
              描边
            </span>
            {(
              [
                { value: "standard", label: "分类着色" },
                { value: "glow", label: "荧光叠加" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.value}
                type="button"
                onClick={() => changeMapStyle(mode.value)}
                aria-pressed={mapStyle === mode.value}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors",
                  mapStyle === mode.value
                    ? "border-border bg-card text-foreground shadow-[var(--shadow-soft)]"
                    : "border-transparent text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                )}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <p className="mt-2.5 text-[10px] leading-relaxed text-muted-foreground">
            点击轨迹选中并高亮，其它路线保留为浅色；需要放大时点「在图上聚焦」。
          </p>
        </div>

        <ul
          ref={listRef}
          className="min-h-0 flex-1 overflow-y-auto border-t border-border/50 px-2 pb-3 max-lg:max-h-[46vh]"
        >
          {visible.length === 0 ? (
            <li className="px-3 py-8 text-center text-[11.5px] text-muted-foreground">
              没有匹配的轨迹
            </li>
          ) : null}
          {visible.map((item) => {
            const active = item.slug === selectedSlug;
            return (
              <li key={item.slug} data-slug={item.slug}>
                <button
                  type="button"
                  onClick={() => selectTrack(item.slug)}
                  aria-pressed={active}
                  className={cn(
                    "group flex w-full items-center gap-2.5 rounded-2xl px-2 py-2 text-left transition-colors",
                    active
                      ? "bg-[var(--brand-soft)] shadow-[inset_0_0_0_1px_rgba(221,116,84,0.22)]"
                      : "hover:bg-secondary/60",
                    !item.visible && "opacity-60"
                  )}
                >
                  <span
                    className={cn(
                      "grid size-11 flex-none place-items-center rounded-xl p-1.5 transition-colors",
                      active ? "bg-card/70" : "bg-secondary/70"
                    )}
                  >
                    <RoutePreview path={item.preview} sport={item.sport} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5 text-[10px]">
                      <i className={cn("size-1.5 flex-none rounded-full", DOT[item.sport])} aria-hidden="true" />
                      <span className={cn("flex-none font-semibold", TONE[item.sport])}>
                        {SPORT_LABEL[item.sport]}
                      </span>
                      <span className="flex-none text-muted-foreground">{shortDate(item.startedAt)}</span>
                      {!item.visible ? (
                        <span className="flex-none rounded-full bg-destructive/10 px-1.5 py-px text-[9px] font-semibold text-destructive">
                          已隐藏
                        </span>
                      ) : null}
                      <span className="truncate text-muted-foreground/85">
                        · {item.region ?? item.location ?? "未标注地点"}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 block truncate text-[12.5px] font-semibold transition-colors",
                        active ? "text-brand-ink" : "group-hover:text-brand-ink"
                      )}
                    >
                      {item.title}
                    </span>
                    <span className="mt-0.5 flex gap-2 text-[10px] tabular-nums text-muted-foreground">
                      <span>{formatNumber(item.distanceKm, 1)} km</span>
                      <span>↑ {formatNumber(item.elevationGainM ?? 0, 0)} m</span>
                      <span>{item.avgHr ?? "—"} bpm</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <div
        ref={mapStageRef}
        className="relative min-h-[420px] overflow-hidden rounded-[28px] border border-border/80 shadow-[var(--shadow-card)] max-lg:scroll-mt-24"
      >
        <TrackMap
          routes={visibleRoutes}
          activeSlug={selectedSlug}
          focusSlug={focus?.slug ?? null}
          focusNonce={focus?.nonce ?? 0}
          mapStyle={mapStyle}
          onSelect={selectTrack}
        />

        {mapStyle === "standard" ? (
          <SportLegend sports={sportsWithData(visible)} className="absolute top-3 right-3 z-10" />
        ) : null}

        {selected ? (
          <button
            type="button"
            onClick={clearSelection}
            className="absolute top-3 left-3 z-10 flex items-center gap-1.5 rounded-full border border-border/70 bg-card/85 px-3 py-1.5 text-[10.5px] font-semibold text-muted-foreground backdrop-blur transition-colors hover:text-foreground"
          >
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3">
              <path
                d="M2.5 6V2.5H6M10 2.5H13.5V6M13.5 10V13.5H10M6 13.5H2.5V10"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            全部轨迹
          </button>
        ) : null}

        <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full border border-border/70 bg-card/85 px-3 py-1.5 text-[10.5px] font-semibold text-muted-foreground backdrop-blur">
          ROUTES {visible.length}
        </div>

        {selected ? (
          <RouteCard item={selected} onFocus={focusSelected} className="max-lg:hidden" />
        ) : null}
      </div>

      {selected ? <MobileRouteBar item={selected} onFocus={focusSelected} /> : null}
    </div>
  );
}

function buildHref(params: { region?: string | null; sport?: string; query?: string }) {
  const search = new URLSearchParams();
  if (params.region) search.set("region", params.region);
  if (params.sport && params.sport !== "all") search.set("sport", params.sport);
  if (params.query?.trim()) search.set("q", params.query.trim());
  const qs = search.toString();
  return qs ? `/tracks?${qs}` : "/tracks";
}

function FilterChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors",
        active
          ? "border-transparent bg-[var(--brand-soft)] text-brand-ink"
          : "border-border/70 text-muted-foreground hover:text-foreground"
      )}
    >
      {children}
    </Link>
  );
}

function RouteCard({
  item,
  onFocus,
  className,
}: {
  item: TrackListItem;
  onFocus: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "absolute bottom-14 left-3 z-10 w-[304px] max-w-[calc(100%-24px)] rounded-[22px] border border-border/70 bg-card/90 p-3.5 shadow-[var(--shadow-float)] backdrop-blur-md",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
            PILL_TONE[item.sport]
          )}
        >
          {SPORT_LABEL[item.sport]}
        </span>
        <span className="flex items-center gap-1.5">
          {!item.visible ? (
            <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[9.5px] font-semibold text-destructive">
              已隐藏
            </span>
          ) : null}
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {shortDate(item.startedAt)}
          </span>
        </span>
      </div>

      <h3 className="mt-1.5 truncate text-[15.5px] font-semibold tracking-[-0.015em]">
        {item.title}
      </h3>
      <p className="truncate text-[11px] text-muted-foreground">
        {item.location ?? item.region ?? "未标注地点"}
      </p>

      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        {[
          { label: "距离", value: `${formatNumber(item.distanceKm, 1)} km` },
          {
            label: "爬升 / 海拔",
            value: `${formatNumber(item.elevationGainM ?? 0, 0)} / ${formatNumber(item.maxAltitudeM ?? 0, 0)} m`,
          },
          {
            label: "极速 / 心率",
            value: `${formatNumber(item.maxSpeedKmh ?? 0, 1)} / ${item.maxHr ?? "—"}`,
          },
        ].map((metric) => (
          <div key={metric.label} className="rounded-xl bg-secondary/70 px-2 py-1.5">
            <div className="text-[9px] text-muted-foreground">{metric.label}</div>
            <div className="mt-0.5 text-[11px] font-semibold tabular-nums">{metric.value}</div>
          </div>
        ))}
      </div>

      <div className="mt-2.5 flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onFocus}
          className="flex-1 rounded-full"
        >
          在图上聚焦
        </Button>
        <Button asChild size="sm" className="flex-[1.35] rounded-full">
          <Link href={`/tracks/${item.slug}`}>查看轨迹详情 →</Link>
        </Button>
      </div>
    </div>
  );
}

/** 窄屏不再用浮层压地图，改成地图下方的一条已选信息 */
function MobileRouteBar({ item, onFocus }: { item: TrackListItem; onFocus: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-[22px] border border-border/80 bg-card p-3 shadow-[var(--shadow-card)] lg:hidden">
      <span className="grid size-10 flex-none place-items-center rounded-xl bg-secondary/70 p-1.5">
        <RoutePreview path={item.preview} sport={item.sport} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5 text-[10px] text-muted-foreground">
          <span className={cn("flex-none font-semibold", TONE[item.sport])}>{SPORT_LABEL[item.sport]}</span>
          <span className="flex-none">{shortDate(item.startedAt)}</span>
          {!item.visible ? (
            <span className="flex-none rounded-full bg-destructive/10 px-1.5 py-px text-[9px] font-semibold text-destructive">
              已隐藏
            </span>
          ) : null}
          <span className="truncate">· {item.region ?? item.location ?? "未标注地点"}</span>
        </div>
        <div className="truncate text-[13px] font-semibold">{item.title}</div>
        <div className="mt-0.5 truncate text-[10px] tabular-nums text-muted-foreground">
          {formatNumber(item.distanceKm, 1)} km · ↑ {formatNumber(item.elevationGainM ?? 0, 0)} m
          · {formatNumber(item.maxSpeedKmh ?? 0, 1)} km/h · {item.maxHr ?? "—"} bpm
        </div>
      </div>
      <div className="flex flex-none flex-col gap-1.5">
        <Button type="button" variant="outline" size="sm" onClick={onFocus} className="rounded-full">
          聚焦
        </Button>
        <Button asChild size="sm" className="rounded-full">
          <Link href={`/tracks/${item.slug}`}>详情</Link>
        </Button>
      </div>
    </div>
  );
}

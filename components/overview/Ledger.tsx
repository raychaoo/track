"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatDateShort, formatDuration, formatNumber, SPORT_LABEL } from "@/lib/format";
import type { ActivitySummary, Sport } from "@/lib/types";

const DOT: Record<Sport, string> = {
  cycling: "bg-cycling",
  hiking: "bg-hiking",
  other: "bg-other",
};

/** 只挑表格真正用到的字段：整份 ActivitySummary 含 preview（单条可到 9KB）与天气，
 *  作为 props 传给客户端组件时会被整段序列化进 HTML。 */
export type LedgerRow = Pick<
  ActivitySummary,
  | "slug"
  | "title"
  | "sport"
  | "startedAt"
  | "location"
  | "distanceKm"
  | "durationSec"
  | "elevationGainM"
  | "avgHr"
>;

export function Ledger({
  activities,
  limit = 10,
}: {
  activities: LedgerRow[];
  limit?: number;
}) {
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? activities.filter(
          (a) =>
            a.title.toLowerCase().includes(q) ||
            (a.location ?? "").toLowerCase().includes(q) ||
            a.startedAt.includes(q)
        )
      : activities;
    return filtered.slice(0, limit);
  }, [activities, query, limit]);

  return (
    <section className="rounded-3xl border border-border/80 bg-card shadow-[var(--shadow-card)]">
      <header className="flex items-start justify-between gap-3.5 px-[22px] pt-5 pb-0 max-sm:flex-col max-sm:px-4 max-sm:pt-4">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">活动记录</h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
            点击任意记录，进入轨迹详情与心率 / 海拔剖面
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标题 / 地点 / 日期"
              className="h-8 w-[190px] rounded-full border border-border/70 bg-secondary/50 pr-3 pl-7 text-[11.5px] outline-none transition-shadow placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/40 max-sm:w-[150px]"
            />
            <svg
              viewBox="0 0 16 16"
              className="pointer-events-none absolute top-2 left-2.5 size-3 text-muted-foreground"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="7" cy="7" r="4.2" stroke="currentColor" strokeWidth="1.4" />
              <path d="m10.2 10.2 3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </div>
          <Link
            href="/tracks"
            className="text-[11.5px] font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:text-brand-ink"
          >
            全部 {activities.length} 条 →
          </Link>
        </div>
      </header>

      <div className="px-[22px] pt-3 pb-3 max-sm:px-4">
        <div className="grid grid-cols-[10px_minmax(0,1fr)_74px_64px_64px_56px] items-center gap-3 pb-1.5 text-[10px] font-semibold text-muted-foreground max-sm:grid-cols-[10px_minmax(0,1fr)_74px_56px]">
          <span />
          <span>活动</span>
          <span className="text-right">距离</span>
          <span className="text-right max-sm:hidden">用时</span>
          <span className="text-right max-sm:hidden">爬升</span>
          <span className="text-right">心率</span>
        </div>

        <ul>
          {rows.map((a) => (
            <li key={a.slug}>
              <Link
                href={`/tracks/${a.slug}`}
                // 动态路由 + 根 loading.tsx 会让进入视口即预取：一屏 10 行就是 10 次
                // Worker 调用（每次都要过 layout 的 R2 读取），免费版 10ms CPU 扛不住。
                // 点击后骨架屏立刻出现，这点延迟感知不到。
                prefetch={false}
                className="group grid grid-cols-[10px_minmax(0,1fr)_74px_64px_64px_56px] items-center gap-3 border-t border-border/40 py-2.5 max-sm:grid-cols-[10px_minmax(0,1fr)_74px_56px]"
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
                <span className="flex items-baseline justify-end gap-1 text-[13px] font-semibold tabular-nums">
                  <span data-count data-value={a.distanceKm} data-decimals={1}>
                    {formatNumber(a.distanceKm, 1)}
                  </span>
                  <i className="text-[9.5px] font-medium not-italic text-muted-foreground">km</i>
                </span>
                <span className="text-right text-[11.5px] tabular-nums text-muted-foreground max-sm:hidden">
                  {formatDuration(a.durationSec)}
                </span>
                <span className="text-right text-[11.5px] tabular-nums text-muted-foreground max-sm:hidden">
                  ↑ {formatNumber(a.elevationGainM ?? 0, 0)} m
                </span>
                <span className="text-right text-[11.5px] tabular-nums text-muted-foreground">
                  {a.avgHr ?? "—"}
                </span>
              </Link>
            </li>
          ))}
        </ul>

        {!rows.length ? (
          <p className="py-8 text-center text-[12px] text-muted-foreground">没有匹配的活动</p>
        ) : null}
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { formatDuration, formatNumber } from "@/lib/format";
import type { MonthSeries } from "@/lib/data/stats";
import type { OverviewStats } from "@/lib/types";
import { cn } from "@/lib/utils";
import { prefersReducedMotion } from "@/components/motion/gsap-env";

gsap.registerPlugin(useGSAP);

interface Props {
  stats: OverviewStats;
  series: MonthSeries;
  scopeLabel: string;
  cta?: { href: string; label: string };
}

const INK = "text-[#f7f1ea]";

export function KpiPanel({ stats, series, scopeLabel, cta }: Props) {
  const peakIndex = series.max > 0 ? series.values.indexOf(series.max) : -1;
  const rootRef = useRef<HTMLElement>(null);

  const cells = [
    {
      label: "单次最远",
      value: stats.longest ? formatNumber(stats.longest.distanceKm, 1) : "0",
      raw: stats.longest?.distanceKm ?? 0,
      decimals: 1,
      unit: "km",
      meta: stats.longest?.title ?? "暂无数据",
      href: stats.longest ? `/tracks/${stats.longest.slug}` : undefined,
      color: "var(--brand)",
    },
    {
      label: "最快速度",
      value: stats.fastest?.maxSpeedKmh ? formatNumber(stats.fastest.maxSpeedKmh, 1) : "0",
      raw: stats.fastest?.maxSpeedKmh ?? 0,
      decimals: 1,
      unit: "km/h",
      meta: stats.fastest?.title ?? "暂无数据",
      href: stats.fastest ? `/tracks/${stats.fastest.slug}` : undefined,
      color: "var(--ochre)",
    },
    {
      label: "最大心率",
      value: String(stats.highestHr?.maxHr ?? 0),
      raw: stats.highestHr?.maxHr ?? 0,
      decimals: 0,
      unit: "bpm",
      meta: stats.highestHr?.title ?? "暂无数据",
      href: stats.highestHr ? `/tracks/${stats.highestHr.slug}` : undefined,
      color: "var(--hr)",
    },
    {
      label: "平均心率",
      value: String(stats.avgHr || 0),
      raw: stats.avgHr || 0,
      decimals: 0,
      unit: "bpm",
      meta: "按运动时长加权",
      color: "var(--hr)",
    },
    {
      label: "累计爬升",
      value: formatNumber(stats.totalElevation, 0),
      raw: stats.totalElevation,
      decimals: 0,
      unit: "m",
      meta: stats.count
        ? `平均 ${Math.round(stats.totalElevation / stats.count)} m / 次`
        : "暂无数据",
      color: "var(--hiking)",
    },
    {
      label: "最高海拔",
      value: String(stats.highestAltitude?.maxAltitudeM ?? 0),
      raw: stats.highestAltitude?.maxAltitudeM ?? 0,
      decimals: 0,
      unit: "m",
      meta: stats.highestAltitude?.title ?? "暂无数据",
      href: stats.highestAltitude ? `/tracks/${stats.highestAltitude.slug}` : undefined,
      color: "var(--ele)",
    },
  ];

  /**
   * 数值滚动 + 柱状图起势。
   * 只动 textContent / transform，没有一次改布局：
   * 数字容器本身有 tabular-nums，宽度不会随数字变化跳动。
   * 首屏水合前渲染的是最终值，reduced-motion 下也直接返回，不做任何替换。
   */
  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || prefersReducedMotion()) return;

      const counters = root.querySelectorAll<HTMLElement>("[data-count]");
      counters.forEach((el, i) => {
        const target = Number(el.dataset.value ?? 0);
        if (!Number.isFinite(target) || target === 0) return;
        const decimals = (Number(el.dataset.decimals ?? 0) === 1 ? 1 : 0) as 0 | 1;
        const proxy = { v: 0 };
        gsap.to(proxy, {
          v: target,
          duration: 1.3,
          delay: 0.12 + i * 0.05,
          // 与 MotionScope 的计数保持同一手感：inOut 让整段都看得出在动
          ease: "power1.inOut",
          onUpdate: () => {
            el.textContent = formatNumber(proxy.v, decimals);
          },
          onComplete: () => {
            el.textContent = formatNumber(target, decimals);
          },
        });
      });

      gsap.from(root.querySelectorAll("[data-bar]"), {
        scaleY: 0.001,
        transformOrigin: "bottom center",
        duration: 0.55,
        ease: "power3.out",
        stagger: 0.014,
        clearProps: "transform,transformOrigin",
      });

      const ctaEl = root.querySelector("[data-cta]");
      if (ctaEl) {
        gsap.from(ctaEl, {
          autoAlpha: 0,
          x: 6,
          duration: 0.5,
          delay: 0.35,
          ease: "power2.out",
        });
      }
    },
    { scope: rootRef }
  );

  return (
    <section
      ref={rootRef}
      data-motion-scope
      aria-label="核心数据"
      className={cn(
        "relative isolate overflow-hidden rounded-[28px] bg-[#140f0b] px-[34px] pt-[30px] pb-[26px] text-[#f7f1ea]",
        "shadow-[0_1px_2px_rgba(23,19,15,0.12),0_34px_70px_-40px_rgba(23,19,15,0.75)]",
        "dark:border dark:border-white/[0.08] dark:bg-[#1a1410]",
        "max-sm:rounded-3xl max-sm:px-5 max-sm:pt-6 max-sm:pb-[22px]"
      )}
    >
      {/* 两团光：群青在右、青柠在左上角，是整块深色面板唯一的「光源」 */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[240px] -right-[150px] -z-10 size-[540px] rounded-full bg-[radial-gradient(circle,rgba(252,76,2,0.5)_0%,rgba(252,76,2,0.16)_42%,transparent_68%)] blur-[28px] max-sm:-top-[180px] max-sm:-right-[130px] max-sm:size-[360px] max-sm:opacity-70"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[220px] -left-[120px] -z-10 size-[460px] rounded-full bg-[radial-gradient(circle,rgba(255,176,32,0.16)_0%,transparent_66%)] blur-[30px]"
      />

      <div className="flex items-end justify-between gap-10 max-lg:flex-col max-lg:items-stretch max-lg:gap-[22px]">
        <div className="min-w-0">
          <span className={cn("inline-flex items-center gap-[7px] text-[11.5px] font-semibold whitespace-nowrap text-[#f7f1ea]/55")}>
            <span className="size-1.5 flex-none rounded-full bg-spark opacity-80" />
            {scopeLabel}
          </span>
          <div className="mt-[15px] mb-3 flex items-baseline gap-[7px] text-[56px] leading-none font-semibold tracking-[-0.035em] tabular-nums text-[#fdf8f3] max-sm:text-[40px]">
            <span data-count data-value={stats.totalDistance} data-decimals={1}>
              {formatNumber(stats.totalDistance, 1)}
            </span>
            <span className="text-[15px] font-medium tracking-normal text-[#f7f1ea]/45 max-sm:text-[13px]">
              km
            </span>
          </div>
          <div className={cn("text-[11.5px] leading-relaxed text-[#f7f1ea]/50")}>
            {stats.count} 次活动 · 累计 {formatDuration(stats.totalDuration)} · 累计爬升{" "}
            {formatNumber(stats.totalElevation, 0)} m
          </div>
        </div>

        <div className="flex flex-none items-end gap-5 max-sm:flex-col max-sm:items-stretch max-sm:gap-4">
          <div className="flex flex-col items-end gap-[9px] max-lg:min-w-0 max-lg:flex-1 max-sm:items-stretch">
            <div className="flex gap-3 text-[10.5px] tabular-nums text-[#f7f1ea]/40">
              <span>{series.caption}</span>
              <span>峰值 {formatNumber(series.max, 0)} km</span>
            </div>
            <div
              className="flex h-[62px] w-[232px] items-end gap-[5px] max-lg:w-[320px] max-sm:w-full"
              role="img"
              aria-label={series.caption}
            >
              {series.values.map((value, i) => (
                <span
                  key={series.keys[i]}
                  data-bar
                  title={`${series.labels[i]} · ${formatNumber(value, 0)} km`}
                  style={{
                    height: `${series.max > 0 ? Math.max(4, (value / series.max) * 62) : 4}px`,
                  }}
                  className={cn(
                    "min-h-1 flex-1 rounded-t-[3px] bg-[#f7f1ea]/[0.16] transition-colors hover:bg-[#f7f1ea]/40",
                    i === peakIndex && "bg-spark"
                  )}
                />
              ))}
            </div>
          </div>

          {cta ? (
            <Link
              data-cta
              href={cta.href}
              className="flex-none rounded-full border border-[#f7f1ea]/20 bg-[#f7f1ea]/[0.06] px-[18px] py-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors hover:border-spark/60 hover:bg-spark/10 hover:text-spark"
            >
              {cta.label} →
            </Link>
          ) : null}
        </div>
      </div>

      <div className="mt-[26px] grid grid-cols-6 gap-4 border-t border-[#f7f1ea]/10 pt-[22px] max-lg:grid-cols-3 max-lg:gap-x-4 max-lg:gap-y-5 max-sm:grid-cols-2 max-sm:gap-y-[18px]">
        {cells.map((cell) => {
          const body = (
            <>
              <span className="inline-flex items-center gap-[7px] text-[11.5px] font-semibold whitespace-nowrap text-[#f7f1ea]/55">
                <span
                  className="size-1.5 flex-none rounded-full opacity-80"
                  style={{ background: cell.color }}
                />
                {cell.label}
              </span>
              <span className="flex items-baseline gap-1.5 text-[24px] leading-none font-semibold tracking-[-0.035em] tabular-nums text-[#fdf8f3] max-sm:text-[22px]">
                <span data-count data-value={cell.raw} data-decimals={cell.decimals}>
                  {cell.value}
                </span>
                <span className="text-[10.5px] font-medium tracking-normal text-[#f7f1ea]/45">
                  {cell.unit}
                </span>
              </span>
              <span
                className={cn(
                  "text-[11px] leading-relaxed text-[#f7f1ea]/60 transition-colors",
                  cell.href && "group-hover:text-[#f7f1ea]"
                )}
              >
                {cell.meta}
                {cell.href ? "\u00a0→" : ""}
              </span>
            </>
          );

          return cell.href ? (
            <Link
              key={cell.label}
              href={cell.href}
              className="group flex min-w-0 flex-col gap-[7px]"
            >
              {body}
            </Link>
          ) : (
            <div key={cell.label} className="flex min-w-0 flex-col gap-[7px]">
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}

import Link from "next/link";
import { formatDuration, formatNumber } from "@/lib/format";
import type { MonthSeries } from "@/lib/data/stats";
import type { OverviewStats } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  stats: OverviewStats;
  series: MonthSeries;
  scopeLabel: string;
  cta?: { href: string; label: string };
}

const CREAM = "text-[#f7f2ea]";

export function KpiPanel({ stats, series, scopeLabel, cta }: Props) {
  const peakIndex = series.max > 0 ? series.values.indexOf(series.max) : -1;

  const cells = [
    {
      label: "单次最远",
      value: stats.longest ? formatNumber(stats.longest.distanceKm, 1) : "0",
      unit: "km",
      meta: stats.longest?.title ?? "暂无数据",
      href: stats.longest ? `/tracks/${stats.longest.slug}` : undefined,
      color: "var(--brand)",
    },
    {
      label: "最快速度",
      value: stats.fastest?.maxSpeedKmh ? formatNumber(stats.fastest.maxSpeedKmh, 1) : "0",
      unit: "km/h",
      meta: stats.fastest?.title ?? "暂无数据",
      href: stats.fastest ? `/tracks/${stats.fastest.slug}` : undefined,
      color: "var(--ochre)",
    },
    {
      label: "最大心率",
      value: String(stats.highestHr?.maxHr ?? 0),
      unit: "bpm",
      meta: stats.highestHr?.title ?? "暂无数据",
      href: stats.highestHr ? `/tracks/${stats.highestHr.slug}` : undefined,
      color: "var(--hr)",
    },
    {
      label: "平均心率",
      value: String(stats.avgHr || 0),
      unit: "bpm",
      meta: "按运动时长加权",
      color: "var(--hr)",
    },
    {
      label: "累计爬升",
      value: formatNumber(stats.totalElevation, 0),
      unit: "m",
      meta: stats.count
        ? `平均 ${Math.round(stats.totalElevation / stats.count)} m / 次`
        : "暂无数据",
      color: "var(--hiking)",
    },
    {
      label: "最高海拔",
      value: String(stats.highestAltitude?.maxAltitudeM ?? 0),
      unit: "m",
      meta: stats.highestAltitude?.title ?? "暂无数据",
      href: stats.highestAltitude ? `/tracks/${stats.highestAltitude.slug}` : undefined,
      color: "var(--ele)",
    },
  ];

  return (
    <section
      aria-label="核心数据"
      className={cn(
        "relative isolate overflow-hidden rounded-[28px] bg-[#262320] px-[34px] pt-[30px] pb-[26px] text-[#f7f2ea]",
        "shadow-[0_1px_2px_rgba(35,33,29,0.1),0_34px_70px_-40px_rgba(35,33,29,0.7)]",
        "dark:border dark:border-white/[0.07] dark:bg-[#272421]",
        "max-sm:rounded-3xl max-sm:px-5 max-sm:pt-6 max-sm:pb-[22px]"
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[260px] -right-[160px] -z-10 size-[600px] rounded-full bg-[radial-gradient(circle,rgba(221,116,84,0.34)_0%,rgba(221,116,84,0.1)_42%,transparent_68%)] blur-[28px]"
      />

      <div className="flex items-end justify-between gap-10 max-lg:flex-col max-lg:items-stretch max-lg:gap-[22px]">
        <div className="min-w-0">
          <span className={cn("inline-flex items-center gap-[7px] text-[11.5px] font-semibold whitespace-nowrap text-[#f7f2ea]/55")}>
            <span className="size-1.5 flex-none rounded-full bg-cycling opacity-70" />
            {scopeLabel}
          </span>
          <div className="mt-[15px] mb-3 flex items-baseline gap-[7px] text-[56px] leading-none font-semibold tracking-[-0.035em] tabular-nums text-[#fbf7f1] max-sm:text-[40px]">
            {formatNumber(stats.totalDistance, 1)}
            <span className="text-[15px] font-medium tracking-normal text-[#f7f2ea]/45 max-sm:text-[13px]">
              km
            </span>
          </div>
          <div className={cn("text-[11.5px] leading-relaxed text-[#f7f2ea]/50")}>
            {stats.count} 次活动 · 累计 {formatDuration(stats.totalDuration)} · 累计爬升{" "}
            {formatNumber(stats.totalElevation, 0)} m
          </div>
        </div>

        <div className="flex flex-none items-end gap-5 max-sm:flex-col max-sm:items-stretch max-sm:gap-4">
          <div className="flex flex-col items-end gap-[9px] max-lg:min-w-0 max-lg:flex-1 max-sm:items-stretch">
            <div className="flex gap-3 text-[10.5px] tabular-nums text-[#f7f2ea]/35">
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
                  title={`${series.labels[i]} · ${formatNumber(value, 0)} km`}
                  style={{
                    height: `${series.max > 0 ? Math.max(4, (value / series.max) * 62) : 4}px`,
                    animationDelay: `${i * 26}ms`,
                  }}
                  className={cn(
                    "bar-grow-y min-h-1 flex-1 rounded-t-[3px] bg-[#f7f2ea]/[0.18] transition-colors hover:bg-[#f7f2ea]/40",
                    i === peakIndex && "bg-[#dd7454]"
                  )}
                />
              ))}
            </div>
          </div>

          {cta ? (
            <Link
              href={cta.href}
              className="flex-none rounded-full border border-[#f7f2ea]/20 bg-[#f7f2ea]/[0.06] px-[18px] py-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors hover:border-[#f7f2ea]/30 hover:bg-[#f7f2ea]/[0.12]"
            >
              {cta.label} →
            </Link>
          ) : null}
        </div>
      </div>

      <div className="mt-[26px] grid grid-cols-6 gap-4 border-t border-[#f7f2ea]/10 pt-[22px] max-lg:grid-cols-3 max-lg:gap-x-4 max-lg:gap-y-5 max-sm:grid-cols-2 max-sm:gap-y-[18px]">
        {cells.map((cell) => {
          const body = (
            <>
              <span className="inline-flex items-center gap-[7px] text-[11.5px] font-semibold whitespace-nowrap text-[#f7f2ea]/55">
                <span
                  className="size-1.5 flex-none rounded-full opacity-70"
                  style={{ background: cell.color }}
                />
                {cell.label}
              </span>
              <span className="flex items-baseline gap-1.5 text-[24px] leading-none font-semibold tracking-[-0.035em] tabular-nums text-[#fbf7f1] max-sm:text-[22px]">
                {cell.value}
                <span className="text-[10.5px] font-medium tracking-normal text-[#f7f2ea]/45">
                  {cell.unit}
                </span>
              </span>
              <span
                className={cn(
                  "text-[11px] leading-relaxed text-[#f7f2ea]/60 transition-colors",
                  cell.href && "group-hover:text-[#f7f2ea]"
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

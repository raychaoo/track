"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SurfaceCard } from "@/components/ui/surface-card";
import {
  buildProfileSeries,
  distanceAxis,
  PROFILE_ORDER,
  type ProfileKey,
  type ProfileSeries,
} from "@/lib/data/profile";
import type { TrackPoint } from "@/lib/types";

const PAD = { top: 18, right: 22, bottom: 30, left: 18 };

interface Props {
  points: TrackPoint[];
  distanceKm: number;
  maxAltitude: number | null;
  avgHr: number | null;
  avgSpeed: number | null;
}

interface DrawnSeries extends ProfileSeries {
  path: string;
  area: string;
}

function formatValue(value: number | null, digits: number): string {
  if (value === null) return "—";
  return value.toFixed(digits);
}

function formatKm(value: number): string {
  return value.toFixed(1);
}

function chartHeight(width: number): number {
  if (width < 640) return 220;
  if (width < 1024) return 250;
  return 280;
}

export function ProfileChart({ points, distanceKm, maxAltitude, avgHr, avgSpeed }: Props) {
  const [hidden, setHidden] = useState<Partial<Record<ProfileKey, boolean>>>({});
  const [hoverKm, setHoverKm] = useState<number | null>(null);
  const [size, setSize] = useState({ w: 1100, h: 280 });
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // 用实际像素作为 viewBox，窄屏才不会把 240 高的图压成一条细线
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const apply = () => {
      const width = Math.round(el.clientWidth);
      if (!width) return;
      const height = chartHeight(width);
      setSize((prev) =>
        prev.w === width && prev.h === height ? prev : { w: width, h: height }
      );
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const profiles = useMemo(
    () => buildProfileSeries(points, distanceKm),
    [points, distanceKm]
  );
  const visible = useMemo(
    () => profiles.filter((series) => !hidden[series.key]),
    [profiles, hidden]
  );

  const chart = useMemo(() => {
    const W = size.w;
    const H = size.h;
    const plotTop = PAD.top + 4;
    const plotBottom = H - PAD.bottom - 4;
    const plotW = W - PAD.left - PAD.right;
    const { kms, totalKm } = distanceAxis(points, distanceKm);
    const xAt = (km: number) => PAD.left + (km / totalKm) * plotW;
    const yAt = (series: ProfileSeries, value: number) => {
      const [from, to] = series.domain;
      const span = to - from;
      if (span < 0.001) return (plotTop + plotBottom) / 2;
      return plotBottom - ((value - from) / span) * (plotBottom - plotTop);
    };

    const drawn: DrawnSeries[] = visible.map((series) => {
      const segments: { x: number; y: number }[][] = [];
      let current: { x: number; y: number }[] = [];

      for (let i = 0; i < points.length; i += 1) {
        const value = series.values[i];
        if (value === null) {
          if (current.length) {
            segments.push(current);
            current = [];
          }
          continue;
        }
        current.push({ x: xAt(kms[i]), y: yAt(series, value) });
      }
      if (current.length) segments.push(current);

      const path = segments
        .map((segment) =>
          segment
            .map((point, i) => `${i === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
            .join("")
        )
        .join("");

      const area =
        series.key === "ele"
          ? segments
              .map((segment) => {
                const first = segment[0];
                const last = segment[segment.length - 1];
                const line = segment
                  .map((point) => `L${point.x.toFixed(1)},${point.y.toFixed(1)}`)
                  .join("");
                return `M${first.x.toFixed(1)},${plotBottom} ${line} L${last.x.toFixed(1)},${plotBottom} Z`;
              })
              .join("")
          : "";

      return { ...series, path, area };
    });

    return { W, H, plotTop, plotBottom, plotW, kms, totalKm, xAt, yAt, drawn };
  }, [distanceKm, points, size, visible]);

  const hoverIndex = useMemo(() => {
    if (hoverKm === null || chart.kms.length === 0) return null;
    const kms = chart.kms;
    let lo = 0;
    let hi = kms.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (kms[mid] < hoverKm) lo = mid + 1;
      else hi = mid;
    }
    const candidates = [lo, Math.max(0, lo - 1)];
    return candidates.reduce((best, index) =>
      Math.abs(kms[index] - hoverKm) < Math.abs(kms[best] - hoverKm) ? index : best
    );
  }, [chart.kms, hoverKm]);

  const toggle = (key: ProfileKey) => setHidden((prev) => ({ ...prev, [key]: !prev[key] }));

  const stats = [
    { label: "距离", value: `${distanceKm.toFixed(1)} km`, show: distanceKm > 0 },
    {
      label: "最高海拔",
      value: `${Math.round(maxAltitude ?? 0)} m`,
      show: (maxAltitude ?? 0) > 0,
    },
    { label: "均值心率", value: `${avgHr ?? "—"} bpm`, show: (avgHr ?? 0) > 0 },
    {
      label: "均速",
      value: `${(avgSpeed ?? 0).toFixed(1)} km/h`,
      show: (avgSpeed ?? 0) > 0,
    },
  ].filter((stat) => stat.show);

  const hoveredKm = hoverIndex !== null ? chart.kms[hoverIndex] : null;
  const hoverX = hoveredKm !== null ? chart.xAt(hoveredKm) : null;
  const hoverPct = hoverX !== null ? (hoverX / chart.W) * 100 : 0;
  const tooltipTransform =
    hoverPct > 62 ? "translateX(-100%)" : hoverPct < 12 ? "translateX(0)" : "translateX(-50%)";

  const ariaLabel = visible.length
    ? `轨迹数据剖面：${visible.map((series) => series.label).join("、")}`
    : "轨迹数据剖面";

  return (
    <SurfaceCard
      title="轨迹数据剖面"
      desc="速度、功率、踏频、温度、心率、坡度、海拔按距离叠放；曲线按自身量程缩放，悬停看读数，点右上角标签开关。"
      action={
        <div className="flex flex-wrap items-center justify-end gap-2.5 max-sm:justify-start">
          <div className="hidden items-baseline gap-3.5 text-[10.5px] text-muted-foreground lg:flex">
            {stats.map((stat) => (
              <span key={stat.label}>
                {stat.label}{" "}
                <b className="font-semibold tabular-nums text-foreground/80">{stat.value}</b>
              </span>
            ))}
          </div>

          {profiles.length ? (
            <div className="flex flex-wrap justify-end gap-0.5 rounded-full bg-secondary/80 p-0.5">
              {PROFILE_ORDER.map((key) => {
                const series = profiles.find((item) => item.key === key);
                if (!series) return null;
                const on = !hidden[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggle(key)}
                    aria-pressed={on}
                    title={`${series.label} · 均值 ${formatValue(series.avg, series.digits)} ${series.unit} · 范围 ${formatValue(series.min, series.digits)}–${formatValue(series.max, series.digits)} ${series.unit}`}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                      on
                        ? "bg-card text-foreground shadow-[0_1px_2px_rgba(35,33,29,0.08)]"
                        : "text-muted-foreground/60 hover:text-foreground"
                    }`}
                  >
                    <span
                      aria-hidden
                      className="h-[6px] w-[6px] flex-none rounded-full transition-opacity"
                      style={{ background: series.color, opacity: on ? 1 : 0.35 }}
                    />
                    {series.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      }
      contentClassName="pt-3 pb-2 max-sm:px-3"
    >
      {!profiles.length ? (
        <p className="py-12 text-center text-[12.5px] text-muted-foreground">
          这条轨迹没有可用的速度、心率、海拔等剖面数据。
        </p>
      ) : !visible.length ? (
        <p className="py-12 text-center text-[12.5px] text-muted-foreground">
          所有指标都已隐藏，点右上角的标签重新显示。
        </p>
      ) : (
        <div
          ref={wrapRef}
          className="relative select-none"
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = Math.min(
              1,
              Math.max(0, (event.clientX - rect.left - PAD.left) / chart.plotW)
            );
            setHoverKm(ratio * chart.totalKm);
          }}
          onPointerLeave={() => setHoverKm(null)}
          onPointerCancel={() => setHoverKm(null)}
        >
          <svg
            viewBox={`0 0 ${chart.W} ${chart.H}`}
            width={chart.W}
            height={chart.H}
            className="block h-auto w-full"
            role="img"
            aria-label={ariaLabel}
          >
            <defs>
              <linearGradient id="profile-ele-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--series-ele, #6e7a55)" stopOpacity="0.2" />
                <stop offset="100%" stopColor="var(--series-ele, #6e7a55)" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <line
                key={t}
                x1={PAD.left}
                x2={chart.W - PAD.right}
                y1={chart.plotTop + (chart.plotBottom - chart.plotTop) * t}
                y2={chart.plotTop + (chart.plotBottom - chart.plotTop) * t}
                stroke="currentColor"
                className="text-border/40"
              />
            ))}

            {chart.drawn.map((series) =>
              series.area ? (
                <path key={`area-${series.key}`} d={series.area} fill="url(#profile-ele-fill)" />
              ) : null
            )}

            {chart.drawn.map((series) => (
              <path
                key={series.key}
                d={series.path}
                fill="none"
                stroke={series.color}
                strokeWidth={series.key === "ele" ? 1.8 : 1.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

            {hoverIndex !== null && hoverX !== null ? (
              <>
                <line
                  x1={hoverX}
                  x2={hoverX}
                  y1={chart.plotTop}
                  y2={chart.plotBottom}
                  stroke="currentColor"
                  className="text-foreground/20"
                  strokeDasharray="3 3"
                />
                {chart.drawn.map((series) => {
                  const value = series.values[hoverIndex];
                  if (value === null) return null;
                  return (
                    <circle
                      key={`dot-${series.key}`}
                      cx={hoverX}
                      cy={chart.yAt(series, value)}
                      r="2.8"
                      fill={series.color}
                      stroke="var(--card)"
                      strokeWidth="1.5"
                    />
                  );
                })}
              </>
            ) : null}

            <text
              x={PAD.left}
              y={chart.H - 9}
              className="fill-muted-foreground text-[10px] tabular-nums"
            >
              0 km
            </text>
            <text
              x={PAD.left + chart.plotW / 2}
              y={chart.H - 9}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px] tabular-nums"
            >
              {formatKm(chart.totalKm / 2)} km
            </text>
            <text
              x={chart.W - PAD.right}
              y={chart.H - 9}
              textAnchor="end"
              className="fill-muted-foreground text-[10px] tabular-nums"
            >
              {formatKm(chart.totalKm)} km
            </text>
          </svg>

          {hoverIndex !== null && hoveredKm !== null ? (
            <div
              className="pointer-events-none absolute top-1 z-10 min-w-[136px] rounded-xl border border-border/70 bg-card/95 px-2.5 py-2 shadow-[var(--shadow-soft)] backdrop-blur-sm"
              style={{ left: `${hoverPct}%`, transform: tooltipTransform }}
            >
              <div className="mb-1 text-[9.5px] font-semibold tabular-nums text-muted-foreground">
                {formatKm(hoveredKm)} km
              </div>
              <ul className="flex flex-col gap-[3px]">
                {chart.drawn.map((series) => (
                  <li
                    key={series.key}
                    className="flex items-center gap-1.5 text-[10.5px] leading-tight"
                  >
                    <span
                      aria-hidden
                      className="h-[6px] w-[6px] flex-none rounded-full"
                      style={{ background: series.color }}
                    />
                    <span className="text-muted-foreground">{series.label}</span>
                    <span className="ml-auto font-semibold tabular-nums text-foreground/85">
                      {formatValue(series.values[hoverIndex], series.digits)}
                      <i className="ml-0.5 text-[9px] font-medium not-italic text-muted-foreground">
                        {series.unit}
                      </i>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </SurfaceCard>
  );
}

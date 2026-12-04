"use client";

import { useState } from "react";
import { MotionScope } from "@/components/motion/MotionScope";
import { SurfaceCard } from "@/components/ui/surface-card";
import type { MetricKey, YearRow } from "@/lib/data/metrics";
import { cn } from "@/lib/utils";

const METRICS: { key: MetricKey; label: string; unit: string; digits: 0 | 1 }[] = [
  { key: "distance", label: "里程", unit: "km", digits: 1 },
  { key: "elevation", label: "爬升", unit: "m", digits: 0 },
  { key: "maxSpeed", label: "极速", unit: "km/h", digits: 1 },
  { key: "avgHr", label: "心率", unit: "bpm", digits: 0 },
];

const W = 720;
const H = 268;
const PAD = { top: 26, right: 14, bottom: 34, left: 46 };

export function YearChart({ rows }: { rows: YearRow[] }) {
  const [metric, setMetric] = useState<MetricKey>("distance");
  const active = METRICS.find((m) => m.key === metric)!;

  const values = rows.map((r) => r[metric]);
  const rawMax = Math.max(1, ...values);
  // 让刻度是 4 的倍数，网格线才好落到整数上
  const step = Math.ceil(rawMax / 4 / 10) * 10 || 1;
  const max = step * 4;
  const mean = values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0;

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(1, rows.length);
  const barW = Math.min(58, slot * 0.46);

  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;

  return (
    <SurfaceCard
      title="年度数据对比"
      desc="切换指标，对比各年度的训练量与强度"
      className="flex h-full flex-col"
      contentClassName="flex flex-1 flex-col pt-3"
      action={
        <div className="flex gap-0.5 rounded-full bg-secondary/80 p-0.5">
          {METRICS.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMetric(m.key)}
              aria-pressed={metric === m.key}
              className={cn(
                "rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition-colors",
                metric === m.key
                  ? "bg-card text-foreground shadow-[0_1px_2px_rgba(23,19,15,0.08)]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      }
    >
      {/* key={metric}：切换指标时重挂作用域，柱子会重新长一遍，
          比让 width/height 走 transition 便宜，也更符合「换了一把尺子」的语义 */}
      <MotionScope key={metric} className="contents">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`各年度${active.label}对比`}
      >        <defs>
          <linearGradient id="yearBar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ff8a57" />
            <stop offset="100%" stopColor="#d93a00" />
          </linearGradient>
        </defs>

        {[0, 1, 2, 3, 4].map((i) => {
          const v = step * i;
          return (
            <g key={i}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(v)}
                y2={y(v)}
                stroke="currentColor"
                className="text-border/50"
                strokeDasharray={i === 0 ? undefined : '4 6'}
              />
              <text
                x={PAD.left - 10}
                y={y(v) + 3.5}
                textAnchor="end"
                className="fill-muted-foreground text-[10px]"
              >
                {v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}
              </text>
            </g>
          );
        })}

        {mean > 0 ? (
          <g>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(mean)}
              y2={y(mean)}
              stroke="#fc4c02"
              strokeOpacity="0.45"
              strokeDasharray="5 5"
            />
            <text
              x={W - PAD.right}
              y={y(mean) - 6}
              textAnchor="end"
              className="fill-[#d93a00] text-[9.5px]"
            >
              均值 {mean >= 1000 ? `${(mean / 1000).toFixed(1)}k` : Math.round(mean)}
            </text>
          </g>
        ) : null}

        {rows.map((row, i) => {
          const v = row[metric];
          const cx = PAD.left + slot * i + slot / 2;
          const barH = Math.max(3, (v / max) * plotH);
          const label =
            metric === "distance"
              ? v.toLocaleString("en-US", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })
              : Math.round(v);
          return (
            <g key={row.year} className="group">
              <rect
                data-grow="y"
                x={cx - barW / 2}
                y={PAD.top + plotH - barH}
                width={barW}
                height={barH}
                rx="10"
                fill="url(#yearBar)"
                className="transition-opacity group-hover:opacity-85"
              >
                <title>{`${row.year} · ${label} ${active.unit}（${row.count} 次）`}</title>
              </rect>
              <text
                x={cx}
                y={PAD.top + plotH - barH - 9}
                textAnchor="middle"
                className="fill-foreground/80 text-[11px] font-semibold"
              >
                {label}
                <tspan className="fill-muted-foreground text-[9px]"> {active.unit}</tspan>
              </text>
              <text
                x={cx}
                y={H - 12}
                textAnchor="middle"
                className="fill-muted-foreground text-[11px]"
              >
                {row.year}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-3 flex flex-col">
        {rows.map((row) => {
          const v = row[metric];
          const pct = Math.max(2, (v / max) * 100);
          const label =
            metric === "distance"
              ? v.toLocaleString("en-US", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })
              : Math.round(v);
          return (
            <div
              key={row.year}
              className="grid grid-cols-[46px_minmax(0,1fr)_86px_44px] items-center gap-3 border-t border-border/40 py-1.5 text-[11.5px]"
            >
              <span className="tabular-nums text-muted-foreground">{row.year}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                <span
                  data-grow="x"
                  className="block h-full rounded-full bg-gradient-to-r from-cycling to-brand"
                  style={{ width: `${pct}%` }}
                />
              </span>
              <span className="text-right font-semibold tabular-nums">
                {label}
                <i className="ml-1 text-[9.5px] font-medium not-italic text-muted-foreground">
                  {active.unit}
                </i>
              </span>
              <span className="text-right tabular-nums text-muted-foreground">{row.count} 次</span>
            </div>
          );
        })}
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-border/60 pt-3 text-[11.5px] text-muted-foreground">
        <span>
          虚线为均值 · {active.label}共{" "}
          <strong className="font-semibold tabular-nums text-foreground/80">
            <span
              data-count
              data-value={Math.round(values.reduce((s, v) => s + v, 0))}
              data-decimals={0}
            >
              {Math.round(values.reduce((s, v) => s + v, 0))}
            </span>
          </strong>{" "}
          {active.unit}
        </span>
        <span>{rows.reduce((s, r) => s + r.count, 0)} 次活动</span>
      </div>
      </MotionScope>
    </SurfaceCard>
  );
}

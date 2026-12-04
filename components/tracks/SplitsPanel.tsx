"use client";

import { useState } from "react";

import type { Split } from "@/lib/data/splits";
import { formatSplitTime } from "@/lib/data/splits";
import { cn } from "@/lib/utils";

const STEP_OPTIONS = [1, 5, 10] as const;
/** 收起时先展示的段数 */
const COLLAPSED_ROWS = 12;

const ROW_GRID =
  "grid grid-cols-[22px_minmax(0,1fr)_48px_46px] items-center gap-2 sm:grid-cols-[26px_88px_minmax(0,1fr)_56px_52px_56px_40px] sm:gap-2.5";

function defaultStep(distanceKm: number): number {
  if (distanceKm > 80) return 10;
  if (distanceKm >= 50) return 5;
  return 1;
}

export function SplitsPanel({
  splitsByStep,
  distanceKm,
}: {
  splitsByStep: Record<number, Split[]>;
  distanceKm: number;
}) {
  const [step, setStep] = useState(() => defaultStep(distanceKm));
  const [expanded, setExpanded] = useState(false);

  const rows = splitsByStep[step] ?? [];
  const visible = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);
  const maxSpeed = Math.max(0, ...rows.map((r) => r.speed));
  const best = rows.reduce<Split | null>(
    (a, b) => (!a || b.speed > a.speed ? b : a),
    null
  );
  const worst = rows.reduce<Split | null>(
    (a, b) => (!a || b.speed < a.speed ? b : a),
    null
  );

  return (
    <section className="flex h-full flex-col rounded-[28px] border border-border/80 bg-card px-[22px] py-4 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">分段数据</h2>
          <p className="text-[11px] text-muted-foreground">按距离切分，定位体能掉点与爬坡段落</p>
        </div>
        <div
          role="group"
          aria-label="分段距离"
          className="ml-auto flex items-center gap-0.5 rounded-full border border-border/70 bg-surface-2 p-[3px]"
        >
          {STEP_OPTIONS.map((option) => {
            const active = option === step;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                onClick={() => setStep(option)}
                className={cn(
                  "rounded-full px-[9px] py-1 text-[10.5px] transition-colors",
                  active
                    ? "bg-card font-semibold text-foreground shadow-[0_1px_2px_rgba(23,19,15,0.12)]"
                    : "font-medium text-muted-foreground hover:text-foreground"
                )}
              >
                {option} km
              </button>
            );
          })}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="py-8 text-center text-[11px] text-muted-foreground">暂无可用的分段数据。</p>
      ) : (
        <>
          <div className={cn(ROW_GRID, "mt-3 border-b border-border/60 pb-1.5")}>
            <span className="text-[10px] font-semibold text-muted-foreground">#</span>
            <span className="text-[10px] font-semibold text-muted-foreground">区间</span>
            <span className="hidden text-[10px] font-semibold text-muted-foreground sm:block">
              配速曲线
            </span>
            <span className="text-right text-[10px] font-semibold text-muted-foreground">用时</span>
            <span className="text-right text-[10px] font-semibold text-muted-foreground">均速</span>
            <span className="hidden text-right text-[10px] font-semibold text-muted-foreground sm:block">
              爬升
            </span>
            <span className="hidden text-right text-[10px] font-semibold text-muted-foreground sm:block">
              心率
            </span>
          </div>

          <ul className="flex flex-col">
            {visible.map((split) => {
              const isBest = split === best;
              return (
                <li
                  key={split.index}
                  className={cn(
                    ROW_GRID,
                    "border-b border-border/35 py-[7px] transition-colors last:border-b-0 hover:bg-secondary/50"
                  )}
                >
                  <span className="text-[10px] tabular-nums text-muted-foreground">
                    {String(split.index).padStart(2, "0")}
                  </span>
                  <span className="whitespace-nowrap text-[11.5px] font-semibold tabular-nums text-foreground">
                    {split.label}
                  </span>
                  <span className="hidden h-1.5 overflow-hidden rounded-full bg-surface-3 sm:block">
                    <span
                      data-grow="x"
                      className={cn(
                        "block h-full rounded-full",
                        isBest ? "bg-[var(--brand)]" : "bg-muted-foreground/40"
                      )}
                      style={{
                        width: `${Math.max(4, maxSpeed ? (split.speed / maxSpeed) * 100 : 0)}%`,
                      }}
                      title={`${split.speed.toFixed(1)} km/h`}
                    />
                  </span>
                  <span className="text-right text-[11.5px] tabular-nums text-foreground">
                    {split.seconds > 0 ? formatSplitTime(split.seconds) : "—"}
                  </span>
                  <span
                    className={cn(
                      "text-right text-[11px] tabular-nums",
                      isBest ? "font-semibold text-[var(--brand-ink)]" : "text-muted-foreground"
                    )}
                  >
                    {split.speed.toFixed(1)}
                  </span>
                  <span className="hidden text-right text-[11px] tabular-nums text-muted-foreground sm:block">
                    +{split.elevGain} m
                  </span>
                  <span className="hidden text-right text-[11px] tabular-nums text-muted-foreground sm:block">
                    {split.avgHr ?? "—"}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/50 pt-2.5 text-[10px] text-muted-foreground">
            <span>
              最快{" "}
              <span data-count data-value={best?.speed ?? 0} data-decimals={1}>
                {best ? best.speed.toFixed(1) : "—"}
              </span>{" "}
              km/h
            </span>
            <span>
              最慢{" "}
              <span data-count data-value={worst?.speed ?? 0} data-decimals={1}>
                {worst ? worst.speed.toFixed(1) : "—"}
              </span>{" "}
              km/h
            </span>
            <span>
              分段 {step} km · 共 {rows.length} 段
            </span>
            {rows.length > COLLAPSED_ROWS ? (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
                className="ml-auto rounded-md text-[10px] font-medium text-foreground/70 transition-colors hover:text-foreground"
              >
                {expanded ? "收起分段" : `显示全部 ${rows.length} 段`}
              </button>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

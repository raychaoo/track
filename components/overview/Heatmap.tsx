"use client";

import { useMemo, useState } from "react";
import { SurfaceCard } from "@/components/ui/surface-card";
import { heatLevel, type DayCell } from "@/lib/data/metrics";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const LEVEL_CLASS = [
  "bg-surface-3/60",
  "bg-[#f6e2d8] dark:bg-[#3a2a22]",
  "bg-[#eec3b0] dark:bg-[#5a3a2c]",
  "bg-[#e39a7c] dark:bg-[#8a4b33]",
  "bg-[#c9603f] dark:bg-[#e08a66]",
];

const WEEKDAY = ["一", "", "三", "", "五", "", "日"];

interface Props {
  weeks: DayCell[][];
  months: { key: string; label: string; km: number }[];
  count: number;
}

export function Heatmap({ weeks, months, count }: Props) {
  const [mode, setMode] = useState<"grid" | "bars">("grid");

  const { monthLabels, activeDays } = useMemo(() => {
    const labels: { index: number; label: string }[] = [];
    let last = "";
    let lastIndex = -99;
    weeks.forEach((col, i) => {
      const first = col[0]?.date.slice(0, 7) ?? "";
      if (first && first !== last) {
        // 相邻两个月挨太近就不画，避免标签叠字
        if (i - lastIndex >= 3) labels.push({ index: i, label: `${Number(first.slice(5, 7))}月` });
        last = first;
        lastIndex = i;
      }
    });
    const active = weeks.flat().filter((d) => d.km > 0).length;
    return { monthLabels: labels, activeDays: active };
  }, [weeks]);

  return (
    <SurfaceCard
      title="活跃日历"
      desc={`52 周 × 7 天训练贡献网格 · ${activeDays} 个活跃日`}
      action={
        <div className="flex items-center gap-2.5">
          <span className="rounded-full border border-border/70 bg-secondary/60 px-2.5 py-1 text-[10.5px] font-semibold tabular-nums text-muted-foreground">
            {count} 次活动
          </span>
          <div className="flex gap-0.5 rounded-full bg-secondary/80 p-0.5">
            {(
              [
                ["grid", "52 周"],
                ["bars", "月度"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setMode(value)}
                aria-pressed={mode === value}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  mode === value
                    ? "bg-card text-foreground shadow-[0_1px_2px_rgba(35,33,29,0.08)]"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      }
      contentClassName="pt-4"
    >
      {mode === "grid" ? (
        <div className="pb-1">
          <div className="flex gap-2">
            <div className="grid w-3 flex-none grid-rows-7 gap-[3px] text-[9px] leading-none text-muted-foreground">
              {WEEKDAY.map((d, i) => (
                <span key={i} className="flex items-center">
                  {d}
                </span>
              ))}
            </div>

            <div className="min-w-0 flex-1">
              <div className="relative mb-1 h-3">
                {monthLabels.map((m) => (
                  <span
                    key={m.index}
                    className="absolute top-0 text-[9.5px] whitespace-nowrap text-muted-foreground"
                    style={{ left: `${(m.index / weeks.length) * 100}%` }}
                  >
                    {m.label}
                  </span>
                ))}
              </div>

              <div
                className="grid gap-[3px]"
                style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}
              >
                {weeks.map((col, ci) => (
                  <div key={ci} className="flex flex-col gap-[3px]">
                    {col.map((day) => {
                      const level = heatLevel(day.km);
                      return (
                        <span
                          key={day.date}
                          title={`${day.date} · ${day.count ? `${formatNumber(day.km, 1)} km / ${day.count} 次` : "无活动"}`}
                          className={cn(
                            "aspect-square w-full rounded-[3px] transition-transform hover:scale-110",
                            LEVEL_CLASS[level]
                          )}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between text-[10.5px] text-muted-foreground">
            <span>每格 = 1 天，颜色越深里程越长</span>
            <span className="flex items-center gap-1">
              少
              {LEVEL_CLASS.map((c, i) => (
                <span key={i} className={cn("size-[10px] rounded-[2.5px]", c)} />
              ))}
              多
            </span>
          </div>
        </div>
      ) : (
        <div className="flex h-[160px] items-stretch gap-1.5">
          {months.map((m) => {
            const max = Math.max(1, ...months.map((x) => x.km));
            return (
              <div key={m.key} className="group flex flex-1 flex-col items-center gap-1.5">
                <div className="flex w-full flex-1 items-end">
                  <div
                    className="w-full rounded-t-md bg-gradient-to-b from-[#e08a66] to-cycling transition-all group-hover:from-[#e8967a]"
                    style={{ height: `${Math.max(2, (m.km / max) * 100)}%` }}
                    title={`${m.label} · ${formatNumber(m.km, 1)} km`}
                  />
                </div>
                <span className="text-[9.5px] whitespace-nowrap text-muted-foreground">
                  {m.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </SurfaceCard>
  );
}

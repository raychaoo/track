import { SurfaceCard } from "@/components/ui/surface-card";
import type { EfPoint } from "@/lib/data/insights";

export interface EfSeriesInput {
  label: string;
  color: string;
  dashed?: boolean;
  points: EfPoint[];
  latest: number;
  deltaPct: number;
}

const W = 700;
const H = 250;
const PAD = { top: 16, right: 18, bottom: 34, left: 40 };

export function EfTrend({ series }: { series: EfSeriesInput[] }) {
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) {
    return (
      <SurfaceCard title="效率因子 EF 趋势" desc="EF = 平均速度 ÷ 平均心率 × 100">
        <p className="py-10 text-center text-[12.5px] text-muted-foreground">
          数据不足，至少需要 2 个月的记录。
        </p>
      </SurfaceCard>
    );
  }

  const labels = series[0]?.points.map((p) => p.label) ?? [];
  const values = all.map((p) => p.ef);
  const min = Math.min(...values) * 0.97;
  const max = Math.max(...values) * 1.03;
  const span = max - min || 1;

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const stepX = labels.length > 1 ? plotW / (labels.length - 1) : plotW;
  const x = (i: number) => PAD.left + i * stepX;
  const y = (v: number) => PAD.top + plotH - ((v - min) / span) * plotH;
  const primary = series[0];

  return (
    <SurfaceCard
      fill
      title="效率因子 EF 趋势"
      desc="EF = 平均速度 ÷ 平均心率 × 100，上升代表同等心率下更快"
      action={
        <span className="text-[26px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
          <span data-count data-value={primary.latest} data-decimals={1}>
            {primary.latest.toFixed(1)}
          </span>
          <i className="ml-1.5 text-[10.5px] font-medium not-italic text-muted-foreground">
            最新骑行 EF
          </i>
        </span>
      }
      contentClassName="pt-3 pb-3"
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="效率因子趋势">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <line
            key={t}
            x1={PAD.left}
            x2={W - PAD.right}
            y1={PAD.top + plotH * t}
            y2={PAD.top + plotH * t}
            stroke="currentColor"
            className="text-border/50"
          />
        ))}

        {series.map((s) => {
          let d = "";
          s.points.forEach((p, i) => {
            const px = x(i);
            const py = y(p.ef);
            d += i === 0 ? `M${px.toFixed(1)},${py.toFixed(1)}` : `L${px.toFixed(1)},${py.toFixed(1)}`;
          });
          return (
            <g key={s.label}>
              <path
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeDasharray={s.dashed ? "5 5" : undefined}
                strokeLinecap="round"
                // 虚线本身就是 dasharray，再描绘会把手感毁掉，只让实线描一次
                data-draw={s.dashed ? undefined : true}
              />
              {s.points.map((p, i) => (
                <circle key={p.key} cx={x(i)} cy={y(p.ef)} r="3" fill={s.color} data-pop />
              ))}
              <text
                x={x(s.points.length - 1) - 4}
                y={y(s.points.at(-1)!.ef) + (s.dashed ? 16 : -10)}
                textAnchor="end"
                className="text-[10px] font-semibold"
                fill={s.color}
              >
                {s.label} {s.points.at(-1)!.ef.toFixed(1)}
              </text>
            </g>
          );
        })}

        {labels.map((label, i) => (
          <text
            key={label + i}
            x={x(i)}
            y={H - 10}
            textAnchor="middle"
            className="fill-muted-foreground text-[10px]"
          >
            {label}
          </text>
        ))}

        {[0, 0.5, 1].map((t) => (
          <text
            key={t}
            x={PAD.left - 8}
            y={PAD.top + plotH * t + 4}
            textAnchor="end"
            className="fill-muted-foreground text-[10px]"
          >
            {Math.round(max - span * t)}
          </text>
        ))}
      </svg>

      <div className="mt-1 flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-2.5">
        <div className="flex gap-4">
          {series.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <i
                className="inline-block h-0.5 w-4 rounded-full"
                style={{ background: s.color }}
                aria-hidden="true"
              />
              {s.label} EF {s.latest.toFixed(1)}
              <b
                className={
                  s.deltaPct >= 0
                    ? "font-semibold text-hiking"
                    : "font-semibold text-[var(--brand-ink)]"
                }
              >
                {s.deltaPct >= 0 ? "+" : ""}
                {s.deltaPct.toFixed(1)}%
              </b>
            </span>
          ))}
        </div>
        <span className="text-[10px] text-muted-foreground">仅同路线重复 ≥3 次 · 按月聚合 · 环比上月</span>
      </div>
    </SurfaceCard>
  );
}

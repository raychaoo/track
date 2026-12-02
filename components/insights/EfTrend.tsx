import { SurfaceCard } from "@/components/ui/surface-card";
import type { EfPoint } from "@/lib/data/insights";

const W = 640;
const H = 232;
const PAD = { top: 18, right: 16, bottom: 30, left: 38 };

export function EfTrend({ points }: { points: EfPoint[] }) {
  if (points.length < 2) {
    return (
      <SurfaceCard title="效率因子 EF" desc="速度 / 心率，反映同样心率下能骑多快">
        <p className="py-10 text-center text-[12.5px] text-muted-foreground">
          数据不足，至少需要 2 个月的骑行记录。
        </p>
      </SurfaceCard>
    );
  }

  const values = points.map((p) => p.ef);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (i / (points.length - 1)) * plotW;
  const y = (v: number) => PAD.top + plotH - ((v - min) / span) * plotH;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;

  let line = "";
  for (let i = 0; i < points.length; i += 1) {
    const [px, py] = [x(i), y(points[i].ef)];
    if (i === 0) line = `M${px.toFixed(1)},${py.toFixed(1)}`;
    else {
      const [prevX, prevY] = [x(i - 1), y(points[i - 1].ef)];
      const cx = (prevX + px) / 2;
      line += ` C${cx.toFixed(1)},${prevY.toFixed(1)} ${cx.toFixed(1)},${py.toFixed(1)} ${px.toFixed(1)},${py.toFixed(1)}`;
    }
  }
  const area = `${line} L${x(points.length - 1).toFixed(1)},${PAD.top + plotH} L${PAD.left},${PAD.top + plotH} Z`;
  const last = points[points.length - 1];
  const delta = ((last.ef - points[0].ef) / points[0].ef) * 100;

  return (
    <SurfaceCard
      title="效率因子 EF"
      desc="速度 ÷ 心率，同样心率下越快说明有氧能力越好"
      action={
        <span className="rounded-full bg-secondary/70 px-2.5 py-1 text-[10.5px] font-semibold tabular-nums">
          最近 {last.ef.toFixed(1)} · 较首月 {delta >= 0 ? "+" : ""}
          {delta.toFixed(0)}%
        </span>
      }
      contentClassName="pt-2 pb-3"
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="效率因子趋势">
        <defs>
          <linearGradient id="efFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#dd7454" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#dd7454" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((t) => (
          <line
            key={t}
            x1={PAD.left}
            x2={W - PAD.right}
            y1={PAD.top + plotH * t}
            y2={PAD.top + plotH * t}
            stroke="currentColor"
            className="text-border/50"
            strokeDasharray="4 6"
          />
        ))}

        <path d={area} fill="url(#efFill)" />
        <path
          d={line}
          fill="none"
          stroke="#dd7454"
          strokeWidth="2"
          strokeLinecap="round"
          className="drop-shadow-sm"
        />

        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={y(mean)}
          y2={y(mean)}
          stroke="#a94e2b"
          strokeOpacity="0.4"
          strokeDasharray="3 4"
        />

        {points.map((p, i) => (
          <g key={p.key}>
            <circle cx={x(i)} cy={y(p.ef)} r="2.6" fill="#dd7454" />
            {(i === 0 || i === points.length - 1 || i % Math.max(1, Math.ceil(points.length / 5)) === 0) && (
              <text
                x={x(i)}
                y={H - 10}
                textAnchor="middle"
                className="fill-muted-foreground text-[9px]"
              >
                {p.label}
              </text>
            )}
          </g>
        ))}

        <text x={PAD.left - 6} y={PAD.top + 4} textAnchor="end" className="fill-muted-foreground text-[9px]">
          {max.toFixed(1)}
        </text>
        <text
          x={PAD.left - 6}
          y={PAD.top + plotH}
          textAnchor="end"
          className="fill-muted-foreground text-[9px]"
        >
          {min.toFixed(1)}
        </text>
      </svg>
    </SurfaceCard>
  );
}

import { SurfaceCard } from "@/components/ui/surface-card";
import { sportsWithData } from "@/lib/data/stats";
import { formatNumber, SPORT_LABEL } from "@/lib/format";
import type { ActivitySummary, Sport } from "@/lib/types";

const COLOR: Record<Sport, string> = {
  cycling: "var(--cycling)",
  hiking: "var(--hiking)",
  other: "var(--other)",
};

const W = 700;
const H = 300;
const PAD = { top: 16, right: 30, bottom: 34, left: 48 };

export function AbilityScatter({ activities }: { activities: ActivitySummary[] }) {
  const list = activities.filter((a) => a.distanceKm > 0);
  if (!list.length) return null;

  const maxKm = Math.max(...list.map((a) => a.distanceKm)) * 1.05;
  const maxEle = Math.max(...list.map((a) => a.elevationGainM ?? 0)) * 1.1;
  const maxSpeed = Math.max(1, ...list.map((a) => a.avgSpeedKmh ?? 0));

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (km: number) => PAD.left + (km / maxKm) * plotW;
  const y = (ele: number) => PAD.top + plotH - (ele / maxEle) * plotH;
  const r = (speed: number) => 4 + (speed / maxSpeed) * 9;

  return (
    <SurfaceCard
      fill
      title="能力象限"
      desc="横轴单次距离，纵轴累计爬升；气泡大小代表均速，点击进入轨迹"
      contentClassName="pt-2 pb-3"
      action={
        <div className="flex gap-3">
          {sportsWithData(list).map((sport) => (
            <span
              key={sport}
              className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground"
            >
              <i
                className="inline-block size-2 rounded-full"
                style={{ background: COLOR[sport] }}
                aria-hidden="true"
              />
              {SPORT_LABEL[sport]}
            </span>
          ))}
        </div>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="能力象限">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={PAD.top + plotH * t}
              y2={PAD.top + plotH * t}
              stroke="currentColor"
              className="text-border/40"
            />
            <text
              x={PAD.left - 8}
              y={PAD.top + plotH * t + 3.5}
              textAnchor="end"
              className="fill-muted-foreground text-[9.5px]"
            >
              {Math.round(maxEle * (1 - t))}
            </text>
          </g>
        ))}

        {list.map((a) => (
          <g key={a.slug}>
            <circle
              data-pop
              cx={x(a.distanceKm)}
              cy={y(a.elevationGainM ?? 0)}
              r={r(a.avgSpeedKmh ?? 0)}
              fill={COLOR[a.sport]}
              fillOpacity="0.55"
              stroke={COLOR[a.sport]}
              strokeOpacity="0.9"
              strokeWidth="1"
            >
              <title>{`${a.title} · ${formatNumber(a.distanceKm, 1)} km · 爬升 ${formatNumber(a.elevationGainM ?? 0, 0)} m · 均速 ${formatNumber(a.avgSpeedKmh ?? 0, 1)} km/h`}</title>
            </circle>
          </g>
        ))}

        {[0, 0.5, 1].map((t) => (
          <text
            key={t}
            x={PAD.left + plotW * t}
            y={H - 10}
            textAnchor={t === 0 ? "start" : t === 1 ? "end" : "middle"}
            className="fill-muted-foreground text-[9.5px]"
          >
            {Math.round(maxKm * t)}
          </text>
        ))}
        <text x={W - PAD.right} y={H - 22} textAnchor="end" className="fill-muted-foreground text-[9px]">
          距离 km
        </text>
        <text x={PAD.left} y={11} textAnchor="start" className="fill-muted-foreground text-[9px]">
          累计爬升 m
        </text>
      </svg>
    </SurfaceCard>
  );
}

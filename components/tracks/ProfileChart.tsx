"use client";

import { useMemo, useState } from "react";
import { SurfaceCard } from "@/components/ui/surface-card";
import type { TrackPoint } from "@/lib/types";

type Mode = "ele" | "hr";

const W = 1100;
const H = 240;
const PAD = { top: 18, right: 20, bottom: 28, left: 46 };

interface Props {
  points: TrackPoint[];
  distanceKm: number;
  maxAltitude: number | null;
  avgHr: number | null;
  avgSpeed: number | null;
}

export function ProfileChart({ points, distanceKm, maxAltitude, avgHr, avgSpeed }: Props) {
  const [mode, setMode] = useState<Mode>("ele");

  const { path, area, minVal, maxVal } = useMemo(() => {
    const series = points
      .map((p) => ({
        km: p[4] ?? 0,
        value: mode === "ele" ? p[2] : p[3],
      }))
      .filter((d) => typeof d.value === "number" && Number.isFinite(d.value)) as {
      km: number;
      value: number;
    }[];

    if (series.length < 2) return { path: "", area: "", minVal: 0, maxVal: 0 };

    const values = series.map((d) => d.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const plotW = W - PAD.left - PAD.right;
    const plotH = H - PAD.top - PAD.bottom;
    const totalKm = series.at(-1)!.km || distanceKm || 1;

    let d = "";
    series.forEach((point, i) => {
      const x = PAD.left + (point.km / totalKm) * plotW;
      const y = PAD.top + plotH - ((point.value - min) / span) * plotH;
      d += i === 0 ? `M${x.toFixed(1)},${y.toFixed(1)}` : `L${x.toFixed(1)},${y.toFixed(1)}`;
    });

    return {
      path: d,
      area: `${d} L${PAD.left + plotW},${PAD.top + plotH} L${PAD.left},${PAD.top + plotH} Z`,
      minVal: min,
      maxVal: max,
    };
  }, [points, mode, distanceKm]);

  return (
    <SurfaceCard
      title="海拔 / 心率剖面"
      desc="沿轨迹剖面巡检，看爬升与心率的对应关系"
      action={
        <div className="flex items-center gap-3">
          <div className="hidden items-baseline gap-4 text-[10.5px] text-muted-foreground sm:flex">
            <span>
              距离 <b className="font-semibold tabular-nums text-foreground/80">{distanceKm.toFixed(1)} km</b>
            </span>
            <span>
              最高海拔{" "}
              <b className="font-semibold tabular-nums text-foreground/80">{Math.round(maxAltitude ?? 0)} m</b>
            </span>
            <span>
              均值心率 <b className="font-semibold tabular-nums text-foreground/80">{avgHr ?? "—"} bpm</b>
            </span>
            <span>
              均速{" "}
              <b className="font-semibold tabular-nums text-foreground/80">
                {(avgSpeed ?? 0).toFixed(1)} km/h
              </b>
            </span>
          </div>
          <div className="flex gap-0.5 rounded-full bg-secondary/80 p-0.5">
            {(
              [
                ["ele", "海拔"],
                ["hr", "心率"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setMode(value)}
                aria-pressed={mode === value}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  mode === value
                    ? "bg-card text-foreground shadow-[0_1px_2px_rgba(35,33,29,0.08)]"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      }
      contentClassName="pt-3 pb-2"
    >
      {path ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="剖面图">
          <defs>
            <linearGradient id="profileFill" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={mode === "ele" ? "#8a9b7e" : "#c0674a"}
                stopOpacity="0.28"
              />
              <stop
                offset="100%"
                stopColor={mode === "ele" ? "#8a9b7e" : "#c0674a"}
                stopOpacity="0.02"
              />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((t) => (
            <line
              key={t}
              x1={PAD.left}
              x2={W - PAD.right}
              y1={PAD.top + (H - PAD.top - PAD.bottom) * t}
              y2={PAD.top + (H - PAD.top - PAD.bottom) * t}
              stroke="currentColor"
              className="text-border/40"
            />
          ))}

          <path d={area} fill="url(#profileFill)" />
          <path
            d={path}
            fill="none"
            stroke={mode === "ele" ? "#6e7a55" : "#c0674a"}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />

          <text x={PAD.left - 8} y={PAD.top + 4} textAnchor="end" className="fill-muted-foreground text-[9.5px]">
            {Math.round(maxVal)}
            {mode === "ele" ? " m" : ""}
          </text>
          <text
            x={PAD.left - 8}
            y={H - PAD.bottom}
            textAnchor="end"
            className="fill-muted-foreground text-[9.5px]"
          >
            {Math.round(minVal)}
            {mode === "ele" ? " m" : ""}
          </text>
          <text x={PAD.left} y={H - 8} className="fill-muted-foreground text-[9.5px]">
            0 km
          </text>
          <text x={W - PAD.right} y={H - 8} textAnchor="end" className="fill-muted-foreground text-[9.5px]">
            {distanceKm.toFixed(1)} km
          </text>
        </svg>
      ) : (
        <p className="py-12 text-center text-[12.5px] text-muted-foreground">
          这条轨迹没有{ mode === "ele" ? "海拔" : "心率"}数据。
        </p>
      )}
    </SurfaceCard>
  );
}

"use client";

import { useMemo, useState } from "react";
import { TrackMap, type MapRoute } from "@/components/map/TrackMap";
import { ELE_STOPS, HR_STOPS, ramp, valueRange, type ColorMode } from "@/lib/map/color";

const MODES: { value: ColorMode; label: string }[] = [
  { value: "ele", label: "海拔" },
  { value: "hr", label: "心率" },
  { value: "sport", label: "单色" },
];

export function TrackMapPanel({ route, zoomControls }: { route: MapRoute; zoomControls?: boolean }) {
  const [mode, setMode] = useState<ColorMode>("ele");

  const range = useMemo(() => valueRange(route.points, mode), [route.points, mode]);
  const stops = mode === "hr" ? HR_STOPS : ELE_STOPS;
  const gradient = `linear-gradient(90deg, ${stops.join(", ")})`;
  const unit = mode === "ele" ? "m" : "bpm";

  return (
    <div className="relative h-full w-full">
      <TrackMap routes={[route]} variant="single" zoomControls={zoomControls} colorBy={mode} />

      <div className="absolute top-3 right-3 z-[500] flex items-center gap-2">
        <span className="rounded-full border border-border/70 bg-card/85 px-2.5 py-1 text-[10.5px] font-semibold text-muted-foreground backdrop-blur">
          着色
        </span>
        <div className="flex gap-0.5 rounded-full border border-border/70 bg-card/85 p-0.5 backdrop-blur">
          {MODES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setMode(item.value)}
              aria-pressed={mode === item.value}
              className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                mode === item.value
                  ? "bg-foreground/90 text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {mode !== "sport" && range.max > range.min ? (
        <div className="pointer-events-none absolute inset-x-4 bottom-11 z-[500] flex items-center gap-2">
          <span className="text-[10px] tabular-nums text-foreground/70">
            {Math.round(range.min)}
            {unit}
          </span>
          <span className="h-1.5 flex-1 rounded-full" style={{ background: gradient }} />
          <span className="text-[10px] tabular-nums text-foreground/70">
            {Math.round(range.max)}
            {unit}
          </span>
        </div>
      ) : null}
    </div>
  );
}

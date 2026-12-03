"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { TrackMap, type MapRouteWithPoints, type PlaybackState } from "@/components/map/TrackMap";
import { ELE_STOPS, HR_STOPS, SPEED_STOPS, rangeOf, valueSeries, type ColorMode } from "@/lib/map/color";
import { formatClock } from "@/lib/format";

const MODES: { value: ColorMode; label: string }[] = [
  { value: "ele", label: "海拔" },
  { value: "speed", label: "速度" },
  { value: "hr", label: "心率" },
  { value: "sport", label: "单色" },
];

interface Props {
  route: MapRouteWithPoints;
  ghost?: { route: MapRouteWithPoints; label: string } | null;
  zoomControls?: boolean;
}

export function TrackMapPanel({ route, ghost = null, zoomControls }: Props) {
  const [mode, setMode] = useState<ColorMode>("ele");
  const [playing, setPlaying] = useState(false);
  const [state, setState] = useState<PlaybackState | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const fillRef = useRef<HTMLSpanElement>(null);
  const lastPushRef = useRef(0);

  // 进度条直接写 DOM；读数状态节流到 ~12fps，避免每帧重渲染整块地图
  const onPlayback = useCallback((next: PlaybackState | null) => {
    const fill = fillRef.current;
    if (fill) {
      const progress = Math.min(1, Math.max(0, next?.progress ?? 0));
      fill.style.transform = `scaleX(${progress})`;
    }
    const now = performance.now();
    if (!next || now - lastPushRef.current > 80) {
      lastPushRef.current = now;
      setState(next);
    }
    if (next && next.progress >= 1) setPlaying(false);
  }, []);

  const resetPlayback = () => {
    setPlaying(false);
    onPlayback(null);
    setResetNonce((value) => value + 1);
  };

  const mapRoutes = useMemo(
    () => (ghost ? [route, ghost.route] : [route]),
    [route, ghost]
  );

  const range = useMemo(() => rangeOf(valueSeries(route.points, mode)), [route.points, mode]);
  const stops = mode === "hr" ? HR_STOPS : mode === "speed" ? SPEED_STOPS : ELE_STOPS;
  const gradient = `linear-gradient(90deg, ${stops.join(", ")})`;
  const unit = mode === "ele" ? "m" : mode === "speed" ? "km/h" : "bpm";
  const totalKm = route.points.at(-1)?.[4] ?? 0;

  // 动感单车 / 室内训练没有 GPS：不画空地图，也不显示无效的回放条
  if (route.points.length < 2) {
    return (
      <div className="grid h-full w-full place-items-center bg-card">
        <div className="px-6 text-center">
          <p className="text-sm font-semibold text-foreground">室内活动 · 无轨迹</p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            该活动没有 GPS 记录（如动感单车），
            <br />
            时长、心率、踏频等数据仍然完整。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <TrackMap
        routes={mapRoutes}
        variant={ghost ? "multi" : "single"}
        activeSlug={route.slug}
        ghostSlug={ghost?.route.slug ?? null}
        // 回放不再强制单色，暂停 / 继续不会因为切换着色而重建地图
        colorBy={mode}
        playback={playing}
        playbackReset={resetNonce}
        onPlayback={onPlayback}
        zoomControls={zoomControls}
      />

      <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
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

      {mode !== "sport" && !playing && range.max > range.min ? (
        <div className="pointer-events-none absolute inset-x-4 bottom-[74px] z-10 flex items-center gap-2">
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

      {ghost ? (
        <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-full border border-border/70 bg-card/85 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground backdrop-blur">
          虚线 = {ghost.label}
        </div>
      ) : null}

      {/* 回放控制条 */}
      <div className="absolute inset-x-3 bottom-3 z-10 flex items-center gap-3 rounded-full border border-border/70 bg-card/90 px-3 py-2 backdrop-blur">
        <button
          type="button"
          onClick={() => setPlaying((v) => !v)}
          aria-label={playing ? "暂停回放" : "开始回放"}
          className="grid size-8 flex-none place-items-center rounded-full bg-brand text-white transition-transform hover:scale-105"
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        </button>
        <button
          type="button"
          onClick={resetPlayback}
          aria-label="重置回放"
          className="grid size-7 flex-none place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
        >
          <RotateCcw className="size-3.5" />
        </button>

        <div
          className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3"
          role="progressbar"
          aria-label="回放进度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round((state?.progress ?? 0) * 100)}
        >
          <span
            ref={fillRef}
            className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-brand"
            style={{ transform: "scaleX(0)" }}
          />
        </div>

        <div className="flex flex-none items-baseline gap-3 text-[10.5px] tabular-nums text-muted-foreground">
          <span>
            <b className="font-semibold text-foreground/80">{(state?.km ?? 0).toFixed(1)}</b> /{" "}
            {totalKm.toFixed(1)} km
          </span>
          <span className="max-sm:hidden">{state ? formatClock(state.sec) : "0:00"}</span>
          <span className="max-sm:hidden">{(state?.speedKmh ?? 0).toFixed(1)} km/h</span>
        </div>
      </div>
    </div>
  );
}

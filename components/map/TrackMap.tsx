"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Map as LeafletMap, Polyline, CircleMarker } from "leaflet";
import { AMAP_TILE, wgs84ToGcj02 } from "@/lib/map/gcj02";
import { focusBounds } from "@/lib/map/geo";
import { colorForValue, rangeOf, valueSeries, type ColorMode } from "@/lib/map/color";
import type { TrackPoint } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface MapRoute {
  slug: string;
  sport: string;
  title?: string;
  points: TrackPoint[];
}

export interface PlaybackState {
  km: number;
  sec: number;
  speedKmh: number;
  progress: number;
}

const COLOR: Record<string, string> = {
  cycling: "#c0674a",
  hiking: "#6e7a55",
  other: "#5e7480",
};

const GHOST_COLOR = "#8ca3b0";

interface Props {
  routes: MapRoute[];
  /** multi：全部轨迹叠加，细线；single：单条，粗线 */
  variant?: "multi" | "single";
  className?: string;
  activeSlug?: string | null;
  /** 作为“幽灵”对比的路线，用虚线灰色画在下面 */
  ghostSlug?: string | null;
  onSelect?: (slug: string) => void;
  zoomControls?: boolean;
  /** sport：按运动类型单色；ele / hr / speed：按数值渐变 */
  colorBy?: ColorMode;
  playback?: boolean;
  onPlayback?: (state: PlaybackState | null) => void;
}

export function TrackMap({
  routes,
  variant = "multi",
  className,
  activeSlug = null,
  ghostSlug = null,
  onSelect,
  zoomControls = false,
  colorBy = "sport",
  playback = false,
  onPlayback,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layersRef = useRef<Map<string, Polyline>>(new Map());
  const rafRef = useRef<number | null>(null);
  // 回调放 ref，避免父组件重渲染时重建地图
  const onSelectRef = useRef(onSelect);
  const onPlaybackRef = useRef(onPlayback);
  onSelectRef.current = onSelect;
  onPlaybackRef.current = onPlayback;

  // 初始视野只框住主体路线，异地样本仍然画出来，但不把地图缩到全国
  const focusRoutes = useMemo(() => focusBounds(routes), [routes]);
  const route = routes[0];

  useEffect(() => {
    let disposed = false;

    (async () => {
      const L = await import("leaflet");
      if (disposed || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        zoomControl: zoomControls,
        attributionControl: false,
        preferCanvas: true,
        scrollWheelZoom: false,
        zoomSnap: 0.5,
      });
      mapRef.current = map;

      // 先定视野再叠图层，否则 canvas 渲染器会在没有 viewport 时裁剪而报错
      const focusSlugs = new Set(focusRoutes.map((r) => r.slug));
      const toLatLngs = (r: MapRoute) =>
        r.points.map((p) => wgs84ToGcj02(p[0], p[1]) as [number, number]);

      const focusLatLngs = routes
        .filter((r) => r.points.length > 0 && focusSlugs.has(r.slug))
        .map(toLatLngs);
      const initialLatLngs = focusLatLngs.length
        ? focusLatLngs
        : routes.filter((r) => r.points.length > 0).map(toLatLngs);

      if (initialLatLngs.length) {
        map.fitBounds(L.latLngBounds(initialLatLngs.flat() as [number, number][]), {
          padding: [26, 26],
          maxZoom: variant === "single" ? 15 : 13,
          animate: false,
        });
      } else {
        map.setView([22.54, 114.06], 11, { animate: false });
      }

      L.tileLayer(AMAP_TILE, {
        subdomains: ["1", "2", "3", "4"],
        maxZoom: 18,
        className: "track-tiles",
      }).addTo(map);

      for (const r of routes) {
        if (!r.points.length) continue;
        const latlngs = toLatLngs(r);
        const isActive = activeSlug === r.slug;
        const isGhost = ghostSlug === r.slug;
        const weight = isGhost ? 2.5 : variant === "single" ? 4 : isActive ? 3.5 : 2.5;
        let line: Polyline;

        if (isGhost) {
          line = L.polyline(latlngs, {
            color: GHOST_COLOR,
            weight,
            opacity: 0.55,
            dashArray: "6 7",
            lineCap: "round",
          }).addTo(map);
        } else if (colorBy !== "sport" && variant === "single") {
          // 按数值着色：Leaflet 不支持逐顶点颜色，只能逐段画
          const values = valueSeries(r.points, colorBy);
          const range = rangeOf(values);
          const group = L.layerGroup().addTo(map);
          for (let i = 1; i < r.points.length; i += 1) {
            const a = latlngs[i - 1];
            const b = latlngs[i];
            if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) continue;
            L.polyline([a, b], {
              color: colorForValue(colorBy, values[i], range, r.sport),
              weight: weight + 0.5,
              opacity: 0.98,
              lineCap: "round",
            }).addTo(group);
          }
          line = L.polyline(latlngs, { color: "#000", weight: 14, opacity: 0 }).addTo(map);
        } else {
          line = L.polyline(latlngs, {
            color: COLOR[r.sport] ?? COLOR.other,
            weight,
            opacity: variant === "single" ? 0.95 : isActive ? 1 : 0.85,
            lineJoin: "round",
            lineCap: "round",
          }).addTo(map);
        }

        if (onSelectRef.current) {
          line.on("click", () => onSelectRef.current?.(r.slug));
          line.on("mouseover", () => line.setStyle({ weight: weight + 1.5 }));
          line.on("mouseout", () => line.setStyle({ weight }));
        }

        layersRef.current.set(r.slug, line);
      }

      /* ---------- 轨迹回放 ---------- */
      if (playback && route?.points.length > 2) {
        const points = route.points;
        const totalSec = points.at(-1)?.[5] ?? 0;
        const durationMs = 20000; // 20 秒播完整条轨迹

        const marker: CircleMarker = L.circleMarker(toLatLngs(route)[0], {
          radius: 7,
          color: "#ffffff",
          weight: 2.5,
          fillColor: "#dd7454",
          fillOpacity: 1,
        }).addTo(map);

        const started = performance.now();

        const tick = () => {
          if (disposed) return;
          const t = Math.min(1, (performance.now() - started) / durationMs);
          const targetSec = totalSec * t;

          let idx = points.findIndex((p) => (p[5] ?? 0) >= targetSec);
          if (idx < 0) idx = points.length - 1;

          const p = points[idx];
          const [lat, lon] = wgs84ToGcj02(p[0], p[1]);
          marker.setLatLng([lat, lon]);

          const prev = points[Math.max(0, idx - 1)];
          const dt = (p[5] ?? 0) - (prev[5] ?? 0);
          const dk = (p[4] ?? 0) - (prev[4] ?? 0);
          onPlaybackRef.current?.({
            km: p[4] ?? 0,
            sec: p[5] ?? 0,
            speedKmh: dt > 0 ? (dk / dt) * 3600 : 0,
            progress: t,
          });

          if (t < 1) rafRef.current = requestAnimationFrame(tick);
          else rafRef.current = null;
        };

        rafRef.current = requestAnimationFrame(tick);
      }

      setTimeout(() => map.invalidateSize(), 120);
    })();

    return () => {
      disposed = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      layersRef.current.clear();
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorBy, playback]);

  return (
    <div
      ref={containerRef}
      className={cn("track-map isolate z-0 h-full w-full bg-surface-2", className)}
      role="img"
      aria-label="轨迹地图"
    />
  );
}

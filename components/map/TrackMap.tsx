"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Map as LeafletMap, Polyline } from "leaflet";
import { AMAP_TILE, wgs84ToGcj02 } from "@/lib/map/gcj02";
import { focusBounds } from "@/lib/map/geo";
import { segmentColor, valueRange, type ColorMode } from "@/lib/map/color";
import type { TrackPoint } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface MapRoute {
  slug: string;
  sport: string;
  title?: string;
  points: TrackPoint[];
}

const COLOR: Record<string, string> = {
  cycling: "#c0674a",
  hiking: "#6e7a55",
  other: "#5e7480",
};

interface Props {
  routes: MapRoute[];
  /** multi：全部轨迹叠加，细线；single：单条，粗线 */
  variant?: "multi" | "single";
  className?: string;
  activeSlug?: string | null;
  onSelect?: (slug: string) => void;
  zoomControls?: boolean;
  /** sport：按运动类型单色；ele / hr：按数值渐变 */
  colorBy?: ColorMode;
}

export function TrackMap({
  routes,
  variant = "multi",
  className,
  activeSlug = null,
  onSelect,
  zoomControls = false,
  colorBy = "sport",
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layersRef = useRef<Map<string, Polyline>>(new Map());
  // 事件回调放 ref，避免父组件重渲染时重建地图
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // 初始视野只框住主体路线，异地样本仍然画出来，但不把地图缩到全国
  const focusRoutes = useMemo(() => focusBounds(routes), [routes]);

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

      // 先把视野定下来再叠图层。否则 canvas 渲染器会在没有 viewport 时裁剪，
      // 抛 Bounds.intersects(undefined)。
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

      for (const route of routes) {
        if (!route.points.length) continue;
        const latlngs = toLatLngs(route);
        const isActive = activeSlug === route.slug;
        const weight = variant === "single" ? 4 : isActive ? 3.5 : 2.5;
        let line: Polyline;

        if (colorBy !== "sport" && variant === "single") {
          // 按数值着色：Leaflet 不支持逐顶点颜色，只能逐段画
          const range = valueRange(route.points, colorBy);
          const group = L.layerGroup().addTo(map);
          for (let i = 1; i < route.points.length; i += 1) {
            const a = latlngs[i - 1];
            const b = latlngs[i];
            if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) continue;
            L.polyline([a, b], {
              color: segmentColor(route.points[i], colorBy, range, route.sport),
              weight: weight + 0.5,
              opacity: 0.98,
              lineCap: "round",
            }).addTo(group);
          }
          line = L.polyline(latlngs, { color: "#000", weight: 14, opacity: 0 }).addTo(map);
        } else {
          line = L.polyline(latlngs, {
            color: COLOR[route.sport] ?? COLOR.other,
            weight,
            opacity: variant === "single" ? 0.95 : isActive ? 1 : 0.85,
            lineJoin: "round",
            lineCap: "round",
          }).addTo(map);
        }

        if (onSelectRef.current) {
          line.on("click", () => onSelectRef.current?.(route.slug));
          line.on("mouseover", () => line.setStyle({ weight: weight + 1.5 }));
          line.on("mouseout", () => line.setStyle({ weight }));
        }

        layersRef.current.set(route.slug, line);
      }

      setTimeout(() => map.invalidateSize(), 120);
    })();

    return () => {
      disposed = true;
      layersRef.current.clear();
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorBy]);

  return (
    <div
      ref={containerRef}
      className={cn("track-map h-full w-full bg-surface-2", className)}
      role="img"
      aria-label="轨迹地图"
    />
  );
}

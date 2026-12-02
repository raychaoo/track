"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Map as LeafletMap, Polyline } from "leaflet";
import { AMAP_TILE, wgs84ToGcj02 } from "@/lib/map/gcj02";
import { focusBounds } from "@/lib/map/geo";
import { cn } from "@/lib/utils";

export interface MapRoute {
  slug: string;
  sport: string;
  title?: string;
  /** [lat, lon, ele, hr, km] */
  points: [number, number, number | null, number | null, number | null][];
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
  /** 单条路线时给一个高亮色（默认按运动类型） */
  activeSlug?: string | null;
  onSelect?: (slug: string) => void;
  zoomControls?: boolean;
}

export function TrackMap({
  routes,
  variant = "multi",
  className,
  activeSlug = null,
  onSelect,
  zoomControls = false,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layersRef = useRef<Map<string, Polyline>>(new Map());
  // 初始视野只框住主体路线，离群的异地样本仍然画出来，但不把地图缩到全国
  const focusRoutes = useMemo(() => focusBounds(routes), [routes]);
  // 事件回调放 ref，避免每次父组件重渲染都重建地图
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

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

      L.tileLayer(AMAP_TILE, {
        subdomains: ["1", "2", "3", "4"],
        maxZoom: 18,
        className: "track-tiles",
      }).addTo(map);

      const bounds = L.latLngBounds([]);
      const focusSlugs = new Set(focusRoutes.map((r) => r.slug));

      for (const route of routes) {
        if (!route.points.length) continue;
        const latlngs = route.points.map((p) => wgs84ToGcj02(p[0], p[1]) as [number, number]);
        const isActive = activeSlug === route.slug;
        const weight = variant === "single" ? 4 : isActive ? 3.5 : 2.5;
        const line = L.polyline(latlngs, {
          color: COLOR[route.sport] ?? COLOR.other,
          weight,
          opacity: variant === "single" ? 0.95 : isActive ? 1 : 0.85,
          lineJoin: "round",
          lineCap: "round",
        }).addTo(map);

        if (onSelectRef.current) {
          line.on("click", () => onSelectRef.current?.(route.slug));
          line.on("mouseover", () => line.setStyle({ weight: weight + 1.5 }));
          line.on("mouseout", () => line.setStyle({ weight }));
        }

        layersRef.current.set(route.slug, line);
        if (focusSlugs.has(route.slug)) bounds.extend(line.getBounds());
      }

      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [26, 26], maxZoom: variant === "single" ? 15 : 13 });
      } else {
        map.setView([22.54, 114.06], 11);
      }

      // 容器尺寸在 RSC 首屏后可能还在变，再校一次
      setTimeout(() => map.invalidateSize(), 120);
    })();

    return () => {
      disposed = true;
      layersRef.current.clear();
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={containerRef}
      className={cn("track-map h-full w-full bg-surface-2", className)}
      role="img"
      aria-label="轨迹地图"
    />
  );
}

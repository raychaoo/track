"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LatLngBounds, LayerGroup, Map as LeafletMap, Polyline, CircleMarker } from "leaflet";
import { AMAP_TILE, wgs84ToGcj02 } from "@/lib/map/gcj02";
import { focusBounds } from "@/lib/map/geo";
import { resolvePoints } from "@/lib/map/outline";
import { colorForValue, rangeOf, valueSeries, type ColorMode } from "@/lib/map/color";
import type { TrackPoint } from "@/lib/types";
import { cn } from "@/lib/utils";
import { hasAmapKey } from "@/lib/map/amap";
import { AmapTrackMap } from "./AmapTrackMap";
import type { MapRoute, MapRouteWithPoints, PlaybackState, TrackMapProps } from "./types";

export type { MapRoute, MapRouteWithPoints, PlaybackState, TrackMapProps };

const COLOR: Record<string, string> = {
  cycling: "#fc4c02",
  hiking: "#0f8b7e",
  other: "#2d6cdf",
};

const GHOST_COLOR = "#a89b8d";

/** 未选中轨迹保留运动类型色，用低透明度退到背景，避免选中后整张图只剩一条线 */
const MUTED_OPACITY = 0.4;
/** 荧光叠加：深蓝晕 + 青柠芯，浅银瓦片和反相暗瓦片上都立得住 */
const GLOW_LINE = "#ffb020";
const GLOW_ACTIVE = "#ffd98a";
const GLOW_HALO = "#0f8b7e";

function LeafletTrackMap({
  routes,
  variant = "multi",
  className,
  activeSlug = null,
  focusSlug = null,
  focusNonce = 0,
  ghostSlug = null,
  onSelect,
  zoomControls = false,
  mapStyle = "standard",
  colorBy = "sport",
  playback = false,
  playbackReset = 0,
  onPlayback,
}: TrackMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layersRef = useRef<Map<string, Polyline>>(new Map());
  /** 数值着色时每条轨迹还带一条透明加粗的“点击热区”，调样式时要跳过它 */
  const hitLinesRef = useRef<Set<string>>(new Set());
  /** 全部路线的边界，用于取消选中后回到总览 */
  const allBoundsRef = useRef<LatLngBounds | null>(null);
  /** 初始视野边界（focusBounds 去掉异地离群点），取消选中时回到这里 */
  const overviewBoundsRef = useRef<LatLngBounds | null>(null);
  /** 每条线当前的基准线宽，hover 加减线宽时用它还原 */
  const baseWeightsRef = useRef<Map<string, number>>(new Map());
  /** 每条线的坐标，选中时用来重描一条带描边的“强调线” */
  const latlngsRef = useRef<Map<string, [number, number][]>>(new Map());
  /** 选中轨迹的强调层：白色描边 + 原色主线，保证在底图路网里一眼可辨 */
  const highlightRef = useRef<LayerGroup | null>(null);
  /** 荧光模式的合并光晕层：所有轨迹先垫一层半透明暖色 */
  const haloRef = useRef<Polyline | null>(null);
  /** 每条轨迹的运动类型，切换描边样式 / 选中态时重新上色用 */
  const sportRef = useRef<Map<string, string>>(new Map());
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const focusSlugRef = useRef<string | null>(focusSlug);
  focusSlugRef.current = focusSlug;
  const lastFocusRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const playbackMarkerRef = useRef<CircleMarker | null>(null);
  const playbackProgressRef = useRef(0);
  const lastResetRef = useRef(playbackReset);
  /** 地图和图层建好后 +1，让回放 / 描边 effect 在地图就绪后再跑 */
  const [ready, setReady] = useState(0);
  // 回调放 ref，避免父组件重渲染时重建地图
  const onSelectRef = useRef(onSelect);
  const onPlaybackRef = useRef(onPlayback);
  onSelectRef.current = onSelect;
  onPlaybackRef.current = onPlayback;

  // 初始视野只框住主体路线，异地样本仍然画出来，但不把地图缩到全国
  //
  // 点集来源：列表页给的是 polyline outline，这里在客户端解码一次；
  // 详情页给的是真点集。解码结果缓存在 ref 里，地图初始化只读 ref，
  // 这样父组件重渲染（新数组）也不会重建整张地图。
  const decoded = useMemo<MapRouteWithPoints[]>(
    () =>
      routes.map((item) => ({
        ...item,
        points: resolvePoints(item.points, item.outline, item.hideStartM, item.hideEndM),
      })),
    [routes]
  );
  const decodedRef = useRef(decoded);
  decodedRef.current = decoded;

  const focusRoutes = useMemo(() => focusBounds(decoded), [decoded]);
  const route = decoded[0];

  useEffect(() => {
    let disposed = false;

    (async () => {
      const L = await import("leaflet");
      if (disposed || !containerRef.current) return;
      leafletRef.current = L;

      layersRef.current.clear();
      hitLinesRef.current.clear();
      latlngsRef.current.clear();
      baseWeightsRef.current.clear();
      sportRef.current.clear();

      const map = L.map(containerRef.current, {
        zoomControl: zoomControls,
        attributionControl: false,
        preferCanvas: true,
        // 地图本身就是主要交互区：允许滚轮直接缩放，不再依赖右下角 +/- 控件
        scrollWheelZoom: true,
        wheelDebounceTime: 40,
        wheelPxPerZoomLevel: 90,
        zoomSnap: 0.5,
      });
      mapRef.current = map;

      // 先定视野再叠图层，否则 canvas 渲染器会在没有 viewport 时裁剪而报错
      const list = decodedRef.current;
      const first = list[0];
      const focusSlugs = new Set(focusRoutes.map((r) => r.slug));
      const toLatLngs = (r: MapRouteWithPoints) =>
        r.points.map((p) => wgs84ToGcj02(p[0], p[1]) as [number, number]);

      const focusLatLngs = list
        .filter((r) => r.points.length > 0 && focusSlugs.has(r.slug))
        .map(toLatLngs);
      const initialLatLngs = focusLatLngs.length
        ? focusLatLngs
        : list.filter((r) => r.points.length > 0).map(toLatLngs);

      if (initialLatLngs.length) {
        const overviewBounds = L.latLngBounds(initialLatLngs.flat() as [number, number][]);
        overviewBoundsRef.current = overviewBounds;
        map.fitBounds(overviewBounds, {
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

      const allLatLngs: [number, number][] = [];
      const prepared = list
        .filter((r) => r.points.length > 0)
        .map((r) => ({ r, latlngs: toLatLngs(r) }));

      // 荧光模式先铺一层合并光晕；分类着色模式下这条线保持隐藏
      const halo = L.polyline(
        prepared.map((item) => item.latlngs),
        {
          color: GLOW_HALO,
          weight: mapStyle === "glow" ? 10 : 0,
          opacity: mapStyle === "glow" ? 0.26 : 0,
          lineCap: "round",
          lineJoin: "round",
          interactive: false,
        }
      ).addTo(map);
      haloRef.current = halo;

      for (const { r, latlngs } of prepared) {
        latlngs.forEach((ll) => allLatLngs.push(ll));
        const isActive = activeSlug === r.slug;
        const isGhost = ghostSlug === r.slug;
        const weight = isGhost ? 2.5 : variant === "single" ? 4 : isActive ? 4.6 : 2.5;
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
          hitLinesRef.current.add(r.slug);
        } else {
          line = L.polyline(latlngs, {
            color: mapStyle === "glow" ? GLOW_LINE : (COLOR[r.sport] ?? COLOR.other),
            weight,
            opacity:
              variant === "single" ? 0.95 : isActive ? 1 : mapStyle === "glow" ? 0.9 : 0.85,
            lineJoin: "round",
            lineCap: "round",
          }).addTo(map);
        }

        if (onSelectRef.current) {
          line.on("click", () => onSelectRef.current?.(r.slug));
          line.on("mouseover", () =>
            line.setStyle({ weight: (baseWeightsRef.current.get(r.slug) ?? weight) + 1.5 })
          );
          line.on("mouseout", () =>
            line.setStyle({ weight: baseWeightsRef.current.get(r.slug) ?? weight })
          );
        }

        layersRef.current.set(r.slug, line);
        latlngsRef.current.set(r.slug, latlngs);
        sportRef.current.set(r.slug, r.sport);
        baseWeightsRef.current.set(r.slug, weight);
      }

      // 强调层要盖在全部轨迹之上
      highlightRef.current = L.layerGroup().addTo(map);

      allBoundsRef.current = allLatLngs.length ? L.latLngBounds(allLatLngs) : null;

      // 极端情况下用户在 Leaflet 初始化完成前就点了列表：这里补一次聚焦
      const pending = focusSlugRef.current;
      if (pending) {
        const line = layersRef.current.get(pending);
        const bounds = line?.getBounds();
        if (bounds?.isValid()) {
          map.fitBounds(bounds, { padding: [64, 64], maxZoom: variant === "single" ? 15 : 14, animate: false });
          lastFocusRef.current = pending;
        }
      }

      /* ---------- 回放定位点：先建好并隐藏，播放 / 暂停只控制动画 ---------- */
      playbackMarkerRef.current = null;
      if (first?.points.length > 2) {
        const marker = L.circleMarker(toLatLngs(first)[0], {
          radius: 7,
          color: "#ffffff",
          weight: 2.5,
          fillColor: "#fc4c02",
          opacity: 0,
          fillOpacity: 0,
        }).addTo(map);
        playbackMarkerRef.current = marker;
      }

      setTimeout(() => map.invalidateSize(), 120);
      setReady((value) => value + 1);
    })();

    return () => {
      disposed = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      layersRef.current.clear();
      latlngsRef.current.clear();
      baseWeightsRef.current.clear();
      sportRef.current.clear();
      highlightRef.current = null;
      haloRef.current = null;
      playbackMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorBy]);

  /**
   * 回放动画与地图初始化解耦：暂停只取消 rAF，进度留在 ref 里，
   * 再次播放从暂停点继续，不会重建地图也不会闪一下。
   */
  useEffect(() => {
    const marker = playbackMarkerRef.current;
    const points = route?.points;
    if (!marker || !points || points.length < 3) return;

    if (lastResetRef.current !== playbackReset) {
      lastResetRef.current = playbackReset;
      playbackProgressRef.current = 0;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      const [lat, lon] = wgs84ToGcj02(points[0][0], points[0][1]);
      marker.setLatLng([lat, lon]);
      marker.setStyle({ opacity: 0, fillOpacity: 0 });
      return;
    }

    if (!playback) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      return;
    }

    marker.setStyle({ opacity: 1, fillOpacity: 1 });
    const totalSec = points.at(-1)?.[5] ?? 0;
    const durationMs = 20000;
    const startedAt = performance.now() - playbackProgressRef.current * durationMs;

    const tick = () => {
      if (!mapRef.current) return;
      const t = Math.min(1, (performance.now() - startedAt) / durationMs);
      playbackProgressRef.current = t;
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

      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        playbackProgressRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback, playbackReset, route, ready]);

  /**
   * 描边样式 + 选中态：只改颜色 / 线宽，不重建地图。
   * 有选中时其余轨迹统一褪成中性灰，选中轨迹保留彩色并加描边。
   */
  useEffect(() => {
    const glow = mapStyle === "glow";

    const hasFocus = variant === "multi" && Boolean(activeSlug);
    const baseWeight = variant === "single" ? 4 : 2.5;

    haloRef.current?.setStyle(
      glow
        ? { color: GLOW_HALO, weight: hasFocus ? 7 : 10, opacity: hasFocus ? 0.12 : 0.26 }
        : { weight: 0, opacity: 0 }
    );

    layersRef.current.forEach((line, slug) => {
      if (hitLinesRef.current.has(slug)) return;
      if (slug === ghostSlug) return;

      const isActive = slug === activeSlug;
      const sport = sportRef.current.get(slug) ?? "other";
      const baseColor = glow ? GLOW_LINE : (COLOR[sport] ?? COLOR.other);

      let weight = baseWeight;
      let opacity = glow ? 0.9 : 0.85;
      let color = baseColor;

      if (variant === "single") {
        opacity = 0.95;
      } else if (hasFocus) {
        if (isActive) {
          weight = 4.6;
          opacity = 1;
          color = glow ? GLOW_ACTIVE : baseColor;
        } else {
          // 其它路线只做“退后”处理：保留类型色，降低不透明度和线宽
          weight = 1.8;
          opacity = MUTED_OPACITY;
          color = baseColor;
        }
      }

      baseWeightsRef.current.set(slug, weight);
      line.setStyle({ color, weight, opacity });
      if (isActive) line.bringToFront();
    });

    const L = leafletRef.current;
    const highlight = highlightRef.current;
    if (!L || !highlight) return;
    highlight.clearLayers();
    if (variant !== "multi" || !activeSlug) return;

    const latlngs = latlngsRef.current.get(activeSlug);
    if (!latlngs) return;
    const sport = sportRef.current.get(activeSlug) ?? "other";
    const color = glow ? GLOW_ACTIVE : (COLOR[sport] ?? COLOR.other);

    // 底图路网本身就是橙色系，细线会和道路糊在一起；先描一圈暖白边再压原色
    L.polyline(latlngs, {
      color: "#f7f5f2",
      weight: 9.5,
      opacity: 0.95,
      lineCap: "round",
      lineJoin: "round",
      interactive: false,
    }).addTo(highlight);
    L.polyline(latlngs, {
      color,
      weight: 4.8,
      opacity: 1,
      lineCap: "round",
      lineJoin: "round",
      interactive: false,
    }).addTo(highlight);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlug, ghostSlug, variant, routes, mapStyle]);

  /** 列表点击 → 地图飞向这条轨迹；取消选中 → 回到全部轨迹视野 */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (focusSlug) {
      const line = layersRef.current.get(focusSlug);
      const bounds = line?.getBounds();
      if (!bounds?.isValid()) return;
      map.flyToBounds(bounds, {
        padding: [64, 64],
        maxZoom: variant === "single" ? 15 : 14,
        duration: 0.7,
      });
      lastFocusRef.current = focusSlug;
      return;
    }

    if (!lastFocusRef.current) return;
    lastFocusRef.current = null;
    const bounds = overviewBoundsRef.current ?? allBoundsRef.current;
    if (bounds?.isValid()) {
      map.flyToBounds(bounds, {
        padding: [26, 26],
        maxZoom: 13,
        duration: 0.7,
      });
    }
    // focusNonce 让「再次点击同一条轨迹」也能重新聚焦
  }, [focusSlug, focusNonce, variant]);

  return (
    <div
      ref={containerRef}
      className={cn("track-map isolate z-0 h-full w-full bg-surface-2", className)}
      role="img"
      aria-label="轨迹地图"
    />
  );
}

/**
 * 地图入口：配了高德 JS API Key 就用官方主题底图（月光银 / 幻影黑），
 * 否则回退到 Leaflet + 高德栅格瓦片。
 */
export function TrackMap(props: TrackMapProps) {
  return hasAmapKey() ? <AmapTrackMap {...props} /> : <LeafletTrackMap {...props} />;
}

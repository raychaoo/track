"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MapRouteWithPoints, TrackMapProps } from "./types";
import { amapThemeStyle, loadAmap } from "@/lib/map/amap";
import { colorForValue, rangeOf, valueSeries } from "@/lib/map/color";
import { wgs84ToGcj02 } from "@/lib/map/gcj02";
import { focusBounds } from "@/lib/map/geo";
import { resolvePoints } from "@/lib/map/outline";
import { cn } from "@/lib/utils";

const COLOR: Record<string, string> = {
  cycling: "#fc4c02",
  hiking: "#0f8b7e",
  other: "#2d6cdf",
};

const GHOST_COLOR = "#a89b8d";
/** 未选中轨迹保留运动类型色，用低透明度退到背景，避免选中后整张图只剩一条线 */
const MUTED_OPACITY = 0.38;
/** 荧光叠加：深蓝晕 + 青柠芯，浅银瓦片和反相暗瓦片上都立得住 */
const GLOW_LINE = "#ffb020";
const GLOW_ACTIVE = "#ffd98a";
const GLOW_HALO = "#0f8b7e";
const HIGHLIGHT_CASING = "#f7f5f2";

/** AMap.Polyline 的实例类型太宽，这里只约束我们会用到的部分 */
interface AMapPolyline {
  on: (event: string, handler: () => void) => void;
  setOptions: (options: Record<string, unknown>) => void;
  getBounds: () => unknown;
  show: () => void;
  hide: () => void;
  setMap: (map: unknown) => void;
}

interface AMapMap {
  add: (overlays: unknown | unknown[]) => void;
  remove: (overlays: unknown | unknown[]) => void;
  setMapStyle: (style: string) => void;
  setBounds: (bounds: unknown, immediately?: boolean, avoid?: number[]) => void;
  setZoomAndCenter: (zoom: number, center: [number, number]) => void;
  getZoom: () => number;
  destroy: () => void;
}

interface PlaybackMarker {
  setCenter: (center: [number, number]) => void;
  show: () => void;
  hide: () => void;
}

function lngLatPath(points: [number, number, ...unknown[]][]): [number, number][] {
  return points.map((p) => {
    const [lat, lon] = wgs84ToGcj02(p[0], p[1]);
    return [lon, lat];
  });
}

export function AmapTrackMap({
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
  const mapRef = useRef<AMapMap | null>(null);
  const amapRef = useRef<Record<string, unknown> | null>(null);
  const overlaysRef = useRef<Map<string, AMapPolyline>>(new Map());
  /** 荧光模式每条轨迹的光晕（按 slug 索引，选中时只保留选中那条） */
  const halosRef = useRef<Map<string, AMapPolyline>>(new Map());
  const highlightRef = useRef<unknown[]>([]);
  const latlngsRef = useRef<Map<string, [number, number][]>>(new Map());
  const sportRef = useRef<Map<string, string>>(new Map());
  const baseWeightsRef = useRef<Map<string, number>>(new Map());
  const overviewBoundsRef = useRef<unknown>(null);
  const lastFocusRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const playbackMarkerRef = useRef<PlaybackMarker | null>(null);
  const playbackProgressRef = useRef(0);
  const lastResetRef = useRef(playbackReset);
  const focusSlugRef = useRef<string | null>(focusSlug);
  focusSlugRef.current = focusSlug;

  const onSelectRef = useRef(onSelect);
  const onPlaybackRef = useRef(onPlayback);
  onSelectRef.current = onSelect;
  onPlaybackRef.current = onPlayback;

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
  /** 地图和图层建好后 +1，让描边 / 选中态 effect 再跑一次 */
  const [ready, setReady] = useState(0);
  // zoomControls 目前由高德默认控件负责，保留参数以兼容调用方
  void zoomControls;

  useEffect(() => {
    let disposed = false;
    let map: AMapMap | null = null;

    (async () => {
      let AMap: Record<string, unknown>;
      try {
        AMap = await loadAmap();
      } catch (error) {
        console.error("[track] 高德底图加载失败，请检查 Key / 域名白名单", error);
        return;
      }
      if (disposed || !containerRef.current) return;
      amapRef.current = AMap;

      overlaysRef.current.clear();
      latlngsRef.current.clear();
      sportRef.current.clear();
      baseWeightsRef.current.clear();
      halosRef.current.clear();
      highlightRef.current = [];

      const toLngLat = (p: [number, number, ...unknown[]]): [number, number] => {
        const [lat, lon] = wgs84ToGcj02(p[0], p[1]);
        return [lon, lat];
      };
      const BoundsCtor = AMap.Bounds as new (sw: [number, number], ne: [number, number]) => unknown;
      const boundsOf = (paths: [number, number][][]) => {
        let minLng = Infinity;
        let maxLng = -Infinity;
        let minLat = Infinity;
        let maxLat = -Infinity;
        for (const path of paths) {
          for (const [lng, lat] of path) {
            minLng = Math.min(minLng, lng);
            maxLng = Math.max(maxLng, lng);
            minLat = Math.min(minLat, lat);
            maxLat = Math.max(maxLat, lat);
          }
        }
        return new BoundsCtor([minLng, minLat], [maxLng, maxLat]);
      };

      const list = decodedRef.current;
      const first = list[0];
      const prepared = list
        .filter((r) => r.points.length > 0)
        .map((r) => ({ r, path: lngLatPath(r.points) }));
      const focusSlugs = new Set(focusRoutes.map((r) => r.slug));
      const focusPaths = prepared.filter((p) => focusSlugs.has(p.r.slug)).map((p) => p.path);
      const initialPaths = focusPaths.length ? focusPaths : prepared.map((p) => p.path);
      const initialBounds = initialPaths.length ? boundsOf(initialPaths) : null;
      overviewBoundsRef.current = initialBounds;

      const firstPoint = prepared[0]?.path[0] ?? [114.06, 22.54];
      map = new (AMap.Map as new (el: HTMLElement, opts: Record<string, unknown>) => AMapMap)(
        containerRef.current,
        {
          viewMode: "2D",
          zooms: [3, 18],
          zoom: initialPaths.length ? 12 : 11,
          center: firstPoint,
          mapStyle: amapThemeStyle(),
          showLabel: true,
          isHotspot: false,
          resizeEnable: true,
          jogEnable: false,
          showBuildingBlock: false,
          // 地图本身就是主要交互区：允许滚轮直接缩放
          scrollWheel: true,
          // 触屏双指缩放，移动端不再只靠按钮
          touchZoom: true,
        }
      );
      mapRef.current = map;

      const PolylineCtor = AMap.Polyline as new (opts: Record<string, unknown>) => AMapPolyline;

      // 荧光光晕层始终创建，用显示 / 隐藏切换，避免切样式时重建地图
      for (const { r, path } of prepared) {
        const halo = new PolylineCtor({
          path,
          strokeColor: GLOW_HALO,
          strokeWeight: 10,
          strokeOpacity: 0.26,
          lineCap: "round",
          lineJoin: "round",
          zIndex: 10,
          bubble: false,
        });
        halosRef.current.set(r.slug, halo);
        map.add(halo);
        if (mapStyle !== "glow") halo.hide();
      }

      for (const { r, path } of prepared) {
        const isGhost = ghostSlug === r.slug;
        const isActive = activeSlug === r.slug;
        const weight = isGhost ? 2.5 : variant === "single" ? 4 : isActive ? 4.6 : 2.5;
        let line: AMapPolyline;

        if (isGhost) {
          line = new PolylineCtor({
            path,
            strokeColor: GHOST_COLOR,
            strokeWeight: weight,
            strokeOpacity: 0.55,
            strokeStyle: "dashed",
            strokeDasharray: [6, 7],
            lineCap: "round",
            zIndex: 30,
            bubble: false,
          });
        } else if (colorBy !== "sport" && variant === "single") {
          // 逐段着色：AMap 同样不支持单条线渐变，只能拆成短线段
          const values = valueSeries(r.points, colorBy);
          const range = rangeOf(values);
          for (let i = 1; i < path.length; i += 1) {
            const a = path[i - 1];
            const b = path[i];
            if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) continue;
            const segment = new PolylineCtor({
              path: [a, b],
              strokeColor: colorForValue(colorBy, values[i], range, r.sport),
              strokeWeight: weight + 0.5,
              strokeOpacity: 0.98,
              lineCap: "round",
              zIndex: 30,
              bubble: false,
            });
            map.add(segment);
          }
          // 透明的点击热区，保持和 Leaflet 版一致的交互
          line = new PolylineCtor({
            path,
            strokeColor: "#000000",
            strokeWeight: 16,
            strokeOpacity: 0,
            zIndex: 31,
            bubble: false,
          });
        } else {
          line = new PolylineCtor({
            path,
            strokeColor: mapStyle === "glow" ? GLOW_LINE : (COLOR[r.sport] ?? COLOR.other),
            strokeWeight: weight,
            strokeOpacity:
              variant === "single" ? 0.95 : isActive ? 1 : mapStyle === "glow" ? 0.9 : 0.85,
            lineCap: "round",
            lineJoin: "round",
            zIndex: isActive ? 32 : 30,
            bubble: false,
          });
        }

        line.on("click", () => onSelectRef.current?.(r.slug));
        line.on("mouseover", () =>
          line.setOptions({ strokeWeight: (baseWeightsRef.current.get(r.slug) ?? weight) + 1.5 })
        );
        line.on("mouseout", () =>
          line.setOptions({ strokeWeight: baseWeightsRef.current.get(r.slug) ?? weight })
        );

        map.add(line);
        overlaysRef.current.set(r.slug, line);
        latlngsRef.current.set(r.slug, path);
        sportRef.current.set(r.slug, r.sport);
        baseWeightsRef.current.set(r.slug, weight);
      }

      // 初始视野 / 已在列表里选中过的轨迹
      if (map) {
        const pending = focusSlugRef.current;
        const target = pending ? latlngsRef.current.get(pending) : null;
        if (target) {
          map.setBounds(boundsOf([target]), true, [70, 70, 70, 70]);
          if (map.getZoom() > (variant === "single" ? 16 : 14)) {
            map.setZoomAndCenter(variant === "single" ? 16 : 14, target[0]);
          }
          lastFocusRef.current = pending;
        } else if (initialBounds) {
          map.setBounds(initialBounds, true, [30, 30, 30, 30]);
          if (map.getZoom() > 13) map.setZoomAndCenter(13, firstPoint);
        }
      }

      // 回放定位点：先建好并隐藏，播放 / 暂停只控制动画，不重建地图
      playbackMarkerRef.current = null;
      if (first && first.points.length > 2) {
        const CircleMarkerCtor = AMap.CircleMarker as new (
          opts: Record<string, unknown>
        ) => PlaybackMarker;
        const marker = new CircleMarkerCtor({
          center: toLngLat(first.points[0]),
          radius: 7,
          strokeColor: "#ffffff",
          strokeWeight: 2.5,
          fillColor: "#fc4c02",
          fillOpacity: 1,
          zIndex: 60,
          bubble: false,
        });
        map.add(marker);
        marker.hide();
        playbackMarkerRef.current = marker;
      }

      if (!disposed) setReady((value) => value + 1);
    })();

    return () => {
      disposed = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      overlaysRef.current.clear();
      latlngsRef.current.clear();
      sportRef.current.clear();
      baseWeightsRef.current.clear();
      halosRef.current.clear();
      highlightRef.current = [];
      playbackMarkerRef.current = null;
      map?.destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorBy]);

  /** 跟随站点主题切换官方底图主题（月光银 / 幻影黑） */
  useEffect(() => {
    const observer = new MutationObserver(() => {
      mapRef.current?.setMapStyle(amapThemeStyle());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  /**
   * 回放动画：与地图初始化解耦。
   * 暂停只是取消 rAF，进度留在 ref 里；再次播放从暂停点继续，不重建地图。
   */
  useEffect(() => {
    const marker = playbackMarkerRef.current;
    const points = route?.points;
    if (!marker || !points || points.length < 3) return;

    // 「重置回放」：回到起点并隐藏定位点
    if (lastResetRef.current !== playbackReset) {
      lastResetRef.current = playbackReset;
      playbackProgressRef.current = 0;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      const [lat, lon] = wgs84ToGcj02(points[0][0], points[0][1]);
      marker.setCenter([lon, lat]);
      marker.hide();
      return;
    }

    if (!playback) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      return;
    }

    marker.show();
    const totalSec = points.at(-1)?.[5] ?? 0;
    const durationMs = 20000;
    // 减去已播放的进度：暂停后继续，而不是从头再来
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
      marker.setCenter([lon, lat]);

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
        // 播完回到 0，下次点击播放重新开始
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

  /** 描边样式 + 选中态：改颜色 / 线宽，不重建地图 */
  useEffect(() => {
    const AMap = amapRef.current;
    const map = mapRef.current;
    if (!AMap || !map) return;
    const glow = mapStyle === "glow";
    const hasFocus = variant === "multi" && Boolean(activeSlug);
    const baseWeight = variant === "single" ? 4 : 2.5;

    // 荧光模式有选中时，只保留选中轨迹的光晕，否则整屏都是橙色模糊圈
    halosRef.current.forEach((halo, slug) => {
      if (glow && (!hasFocus || slug === activeSlug)) halo.show();
      else halo.hide();
    });

    overlaysRef.current.forEach((line, slug) => {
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
          // 其它路线保留类型色，只降低不透明度和线宽
          weight = 1.8;
          opacity = MUTED_OPACITY;
          color = baseColor;
        }
      }

      baseWeightsRef.current.set(slug, weight);
      line.setOptions({ strokeColor: color, strokeWeight: weight, strokeOpacity: opacity });
    });

    // 重描强调线：暖白描边 + 原色主线
    for (const item of highlightRef.current) map.remove(item);
    highlightRef.current = [];
    if (variant !== "multi" || !activeSlug) return;

    const path = latlngsRef.current.get(activeSlug);
    const sport = sportRef.current.get(activeSlug) ?? "other";
    if (!path) return;
    const PolylineCtor = AMap.Polyline as new (opts: Record<string, unknown>) => unknown;
    const color = glow ? GLOW_ACTIVE : (COLOR[sport] ?? COLOR.other);

    const casing = new PolylineCtor({
      path,
      strokeColor: HIGHLIGHT_CASING,
      strokeWeight: 9.5,
      strokeOpacity: 0.95,
      lineCap: "round",
      lineJoin: "round",
      zIndex: 40,
      bubble: false,
    });
    const core = new PolylineCtor({
      path,
      strokeColor: color,
      strokeWeight: 4.8,
      strokeOpacity: 1,
      lineCap: "round",
      lineJoin: "round",
      zIndex: 41,
      bubble: false,
    });
    highlightRef.current = [casing, core];
    map.add([casing, core]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlug, ghostSlug, variant, routes, mapStyle, ready]);

  /** 列表点击 → 地图聚焦；取消选中 → 回到总览视野 */
  useEffect(() => {
    const map = mapRef.current;
    const AMap = amapRef.current;
    if (!map || !AMap) return;
    const BoundsCtor = AMap.Bounds as new (sw: [number, number], ne: [number, number]) => unknown;
    const boundsOf = (path: [number, number][]) => {
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const [lng, lat] of path) {
        minLng = Math.min(minLng, lng);
        maxLng = Math.max(maxLng, lng);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
      }
      return new BoundsCtor([minLng, minLat], [maxLng, maxLat]);
    };

    if (focusSlug) {
      const path = latlngsRef.current.get(focusSlug);
      if (!path) return;
      map.setBounds(boundsOf(path), true, [70, 70, 70, 70]);
      const cap = variant === "single" ? 16 : 14;
      if (map.getZoom() > cap) map.setZoomAndCenter(cap, path[0]);
      lastFocusRef.current = focusSlug;
      return;
    }

    if (!lastFocusRef.current) return;
    lastFocusRef.current = null;
    if (overviewBoundsRef.current) {
      map.setBounds(overviewBoundsRef.current, true, [30, 30, 30, 30]);
    }
    // focusNonce 让「再次点击同一条」也能重新聚焦
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { maskRouteForVisitor } from "@/lib/privacy";
import type { TrackPoint } from "@/lib/types";

/**
 * 详情页的全量点由浏览器单独取一次，再分发给地图 / 剖面 / 对比三块。
 *
 * 服务端只渲染「指标 + 分段 + 区间」这些小字段（HTML 里没有任何点），
 * 点数据走 `/api/tracks/<slug>/points`（R2 流式 + immutable 缓存）。
 * 三个消费者共用一个 fetch：省一次流量，也避免三块各自闪一下。
 */
interface PointsState {
  points: TrackPoint[] | null;
  ghostPoints: TrackPoint[] | null;
  status: "loading" | "ready" | "error";
}

const IDLE: PointsState = { points: null, ghostPoints: null, status: "loading" };

const PointsContext = createContext<PointsState>(IDLE);

async function fetchPoints(slug: string): Promise<TrackPoint[] | null> {
  const res = await fetch(`/api/tracks/${encodeURIComponent(slug)}/points`);
  if (!res.ok) return null;
  const json = (await res.json()) as { points?: TrackPoint[] };
  return Array.isArray(json.points) && json.points.length ? json.points : null;
}

export function TrackPointsProvider({
  slug,
  ghostSlug,
  hideStartM = 0,
  hideEndM = 0,
  children,
}: {
  slug: string;
  ghostSlug: string | null;
  /** 访客视角隐私裁剪（米）；主理人传 0，看到完整轨迹 */
  hideStartM?: number;
  hideEndM?: number;
  children: ReactNode;
}) {
  const [state, setState] = useState<PointsState>(IDLE);

  useEffect(() => {
    let cancelled = false;
    setState(IDLE);

    (async () => {
      try {
        const [points, ghostPoints] = await Promise.all([
          fetchPoints(slug),
          ghostSlug ? fetchPoints(ghostSlug) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setState({
          points,
          ghostPoints,
          status: points ? "ready" : "error",
        });
      } catch {
        if (!cancelled) setState({ points: null, ghostPoints: null, status: "error" });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [slug, ghostSlug]);

  // 访客视角：按站长配置裁掉起点 / 终点附近（主理人拿到的是 0，不裁剪）
  const value = useMemo<PointsState>(() => {
    if (!state.points || (!hideStartM && !hideEndM)) return state;
    return {
      ...state,
      points: maskRouteForVisitor(state.points, { hideStartM, hideEndM }),
    };
  }, [state, hideStartM, hideEndM]);

  return <PointsContext.Provider value={value}>{children}</PointsContext.Provider>;
}

export function useTrackPoints(): PointsState {
  return useContext(PointsContext);
}

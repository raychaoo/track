import type { Activity, ActivitySummary } from "@/lib/types";

export interface ActivityStore {
  /** 摘要列表（不含轨迹点），按开始时间倒序 */
  listSummaries(): Promise<ActivitySummary[]>;
  /** 单条活动（含轨迹），用于详情页 */
  getBySlug(slug: string): Promise<Activity | null>;
  /** 地图 / 探索度只需要 slug / sport / 点集 */
  listRoutes(): Promise<RouteSummary[]>;
}

export interface RouteSummary {
  slug: string;
  sport: string;
  title: string;
  startedAt: string;
  distanceKm: number;
  durationSec: number;
  points: Activity["route"]["points"];
  bounds: Activity["route"]["bounds"];
}

import type { Activity, ActivitySummary, TrackPoint } from "@/lib/types";

export interface ActivityStore {
  /** 摘要列表（不含轨迹点），按开始时间倒序 */
  listSummaries(): Promise<ActivitySummary[]>;
  /** 单条活动（含轨迹），用于详情页 */
  getBySlug(slug: string): Promise<Activity | null>;
  /** 地图 / 探索度只需要 slug / sport / 点集 */
  listRoutes(): Promise<RouteSummary[]>;
  /** 列表页用的轻量投影：只带抽稀几何与派生字段，不读 route_json */
  listCards(): Promise<RouteCard[]>;
  /** 同路线匹配只需要起点与统计值，同样不读 route_json */
  listHeads(): Promise<RouteHead[]>;
  /** 同一个 route_group 里的全部活动（详情页「同路线」列表用） */
  listGroup(group: string): Promise<RouteHead[]>;
}

export interface RouteSummary {
  slug: string;
  sport: string;
  title: string;
  startedAt: string;
  distanceKm: number;
  durationSec: number;
  visible: boolean;
  hideStartM: number;
  hideEndM: number;
  points: Activity["route"]["points"];
  bounds: Activity["route"]["bounds"];
}

/** 导入时算好的列表投影 */
export interface RouteCard {
  slug: string;
  sport: string;
  title: string;
  startedAt: string;
  distanceKm: number;
  durationSec: number;
  pointCount: number;
  /** 各心率区间的秒数（导入时算好） */
  hrZoneSeconds: number[];
  region: ActivitySummary["region"];
  visible: boolean;
  hideStartM: number;
  hideEndM: number;
  /** 抽稀后的几何，只含经纬度 */
  points: TrackPoint[];
}

/** 同路线匹配用的轻量行 */
export interface RouteHead {
  slug: string;
  sport: string;
  title: string;
  startedAt: string;
  distanceKm: number;
  durationSec: number;
  avgHr: number | null;
  startLat: number | null;
  startLon: number | null;
  routeGroup: string | null;
  visible: boolean;
  hideStartM: number;
  hideEndM: number;
}

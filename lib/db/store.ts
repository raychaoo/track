import type { Activity, ActivitySummary, RouteBounds, TrackPoint } from "@/lib/types";

export interface ActivityStore {
  /** 摘要列表（不含轨迹点），按开始时间倒序 */
  listSummaries(): Promise<ActivitySummary[]>;
  /** 单条活动（含派生字段），用于详情页；不含轨迹点 */
  getBySlug(slug: string): Promise<Activity | null>;
  /** 全量点只在开发态可用（生产走 R2，见 lib/gpx/points.ts） */
  getPoints(slug: string): Promise<TrackPoint[] | null>;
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
  points: TrackPoint[];
  bounds: RouteBounds | null;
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
  /** 地图轮廓，polyline 编码（客户端解码，服务端零解析） */
  outline: string;
  /** 100m 探索网格，base64(Int32 对) */
  cells: string;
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
}

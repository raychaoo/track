import type { RouteRegion } from "@/lib/geo/regions";
import type { EncodedSplits } from "@/lib/data/splits";
import type { GpxStats } from "@/lib/gpx/parse";
import type { RouteBounds, Sport, TrackPoint } from "@/lib/types";

/** `POST /api/activities/preview` 的返回：解析完成但还没有写库 */
export interface GpxPreview {
  fileName: string;
  /** 从 <trk><name> 取到的标题，取不到就用文件名 */
  title: string;
  /** 优先用第一个轨迹点的时间；没有时间时由服务端补一个当天 08:00 */
  startedAt: string;
  /** 解析出的运动类型建议，前端仍可手动改 */
  suggestedSport: Sport;
  /** GPX 文件里的 creator / trk type / metadata time 原值 */
  creator: string | null;
  gpxType: string | null;
  metadataTime: string | null;
  /** 由轨迹点反查的省份 / 途经城市，用于预填“活动地点” */
  location: string | null;
  points: TrackPoint[];
  bounds: RouteBounds;
  /** 列表缩略图路径（≤160 点、整数坐标） */
  preview: string;
  /** 列表地图轮廓，polyline 编码（30m 间距 / ≤300 点） */
  outline: string;
  /** 100m 探索网格，base64(Int32 对) */
  cells: string;
  /** 1/5/10km 分段，导入时算好（详情页只解码） */
  splits: EncodedSplits;
  /** Z1–Z5 各区间秒数 */
  hrZones: number[];
  /** 抽稀后真正写库的点数 */
  pointCount: number;
  /** 原始 GPX 里的 trkpt 数量，用于描述文案 */
  rawPointCount: number;
  stats: GpxStats;
}

/** `POST /api/activities/import` 的确认载荷 */
export interface ImportPayload {
  title: string;
  sport: Sport;
  location: string | null;
  startedAt: string;
  notes: string | null;
  points: TrackPoint[];
  /** 浏览器里算好的 1/5/10km 分段（服务端只校验，不重算） */
  splits?: EncodedSplits;
  /** 浏览器里算好的 Z1–Z5 区间秒数 */
  hrZones?: number[];
  /** 列表缩略图路径（紧凑版） */
  preview?: string;
  /** 列表地图轮廓，polyline 编码 */
  outline?: string;
  /** 100m 探索网格，base64(Int32 对) */
  cells?: string;
  /** 浏览器里算好的省份 / 城市归属，服务端只负责存 */
  region?: RouteRegion | null;
  /** 原始经纬度（与源数据一致，不抽稀），列表页地图用 */
  overview?: [number, number][];
  /** 用户在导入页选择的路线组；null 表示新建一组 */
  routeGroup?: string | null;
  gpxCreator?: string | null;
  gpxName?: string | null;
  gpxType?: string | null;
}

export interface ImportPhotoResult {
  saved: boolean;
  message?: string;
}

export interface ImportConfirmResult {
  ok: true;
  slug: string;
  stats: GpxStats;
  photo: ImportPhotoResult;
  /** 原始 GPX 是否成功留档（没绑定 R2 时为 false，导出会退回重建） */
  gpxSource?: boolean;
}

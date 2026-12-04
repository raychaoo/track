export type Sport = "cycling" | "hiking" | "other";

/** 轨迹点：压缩成定长元组，避免每点一个对象把 payload 撑大。 */
export type TrackPoint = [
  lat: number,
  lon: number,
  ele: number | null,
  hr: number | null,
  /** 距起点的累计公里数 */
  km: number | null,
  /** 距起点的秒数（用于分段 / 回放 / 速度着色） */
  sec: number | null,
  /** 功率 W（来自 GPX extensions；旧数据没有这一项） */
  power?: number | null,
  /** 踏频 rpm（来自 GPX extensions；旧数据没有这一项） */
  cadence?: number | null,
  /** 环境温度 °C（来自 gpxtpx:atemp；旧数据没有这一项） */
  temperature?: number | null,
];

export interface RouteBounds {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

export interface RouteData {
  /** 无 GPS 的活动（动感单车、室内训练）没有边界，地图侧要按空轨迹降级 */
  bounds: RouteBounds | null;
  /** 1024×1024 画布上的紧凑折线（≤160 点、整数坐标），列表与海报共用 */
  preview: string;
  /** polyline 编码的地图轮廓；海报在访客视角下要按隐私裁剪重画，需要它 */
  outline?: string;
}

export interface WeatherDaily {
  activityId: string;
  /** YYYY-MM-DD */
  date: string;
  tempMaxC: number | null;
  tempMinC: number | null;
  tempMeanC: number | null;
  precipitationMm: number | null;
  precipitationHours: number | null;
  windMaxKmh: number | null;
  /** WMO weather code */
  weatherCode: number | null;
  sunrise: string | null;
  sunset: string | null;
  fetchedAt: string;
}

export interface Photo {
  id: string;
  /** R2 object key */
  key: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  takenAt: string | null;
}

import type { Split } from "@/lib/data/splits";
import type { RouteRegion } from "@/lib/geo/regions";

/** 详情页的分段数据：按步长（1 / 5 / 10 km）分组 */
export type SplitGroups = Record<number, Split[]>;

export interface Activity {
  id: string;
  slug: string;
  title: string;
  sport: Sport;
  /** ISO 8601，带时区偏移 */
  startedAt: string;
  /** 最后一个轨迹点的时间；没有时间数据的旧记录为 null */
  endedAt: string | null;
  location: string | null;
  distanceKm: number;
  /** 移动时间 */
  durationSec: number;
  elapsedSec: number | null;
  elevationGainM: number | null;
  /** 5 点中值滤波后的累计下降 */
  descentM: number | null;
  maxAltitudeM: number | null;
  minAltitudeM: number | null;
  avgSpeedKmh: number | null;
  maxSpeedKmh: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgTempC: number | null;
  minTempC: number | null;
  maxTempC: number | null;
  avgCadence: number | null;
  maxCadence: number | null;
  avgPower: number | null;
  maxPower: number | null;
  /** GPX 文件里的 creator / trk name / trk type 原值，保留导入来源 */
  gpxCreator: string | null;
  gpxName: string | null;
  gpxType: string | null;
  calories: number | null;
  source: string;
  notes: string | null;
  route: RouteData;
  /** 是否留存了全量点（R2 points_key）；没有时详情页只显示指标 */
  hasPoints: boolean;
  /** 导入时算好的 1 / 5 / 10km 分段，详情页只解码不再逐点切分 */
  splits: SplitGroups;
  /** 导入时算好的各心率区间秒数（Z1–Z5） */
  hrZoneSeconds: number[];
  /** 导入时用轨迹点离线反查出的省份 / 城市，读库时只做 JSON.parse */
  region?: RouteRegion | null;
  /** 同一条路线的分组 id（导入时按起点/距离/运动类型归组） */
  routeGroup?: string | null;
  /** 站长是否公开这条轨迹；不可见的轨迹不参与任何统计，访客也看不到 */
  visible: boolean;
  /** 访客视角：起点周围按直线距离隐藏多少米（0 = 不隐藏，100m 步进） */
  hideStartM: number;
  /** 访客视角：终点周围按直线距离隐藏多少米（0 = 不隐藏，100m 步进） */
  hideEndM: number;
  /** 这条活动是否允许评论；全站总开关关掉时一律不渲染（见 lib/comments/settings.ts） */
  commentsEnabled: boolean;
  weather: WeatherDaily | null;
  photos: Photo[];
}

/** 列表页用的轻量投影：不带轨迹点，也不带详情页才需要的评论开关。 */
export type ActivitySummary = Omit<
  Activity,
  "route" | "photos" | "splits" | "hrZoneSeconds" | "hasPoints" | "commentsEnabled"
> & {
  preview: string;
  photoCount: number;
};

export interface OverviewStats {
  count: number;
  totalDistance: number;
  totalDuration: number;
  totalElevation: number;
  avgHr: number;
  longest: ActivitySummary | null;
  fastest: ActivitySummary | null;
  highestHr: ActivitySummary | null;
  highestAltitude: ActivitySummary | null;
}

import type { ColorMode } from "@/lib/map/color";
import type { TrackPoint } from "@/lib/types";

export interface MapRoute {
  slug: string;
  sport: string;
  title?: string;
  /** 完整点集（详情页 / 导入预览）；列表页用 outline 代替 */
  points?: TrackPoint[];
  /** polyline 编码的地图轮廓，客户端解码（列表页为了省 CPU 走这条路） */
  outline?: string;
  /** 访客视角隐私裁剪（米）：>0 时客户端按直线距离裁掉起点 / 终点 */
  hideStartM?: number;
  hideEndM?: number;
}

/** 需要真点集的场景（详情地图、回放、按数值着色）用它收敛类型 */
export type MapRouteWithPoints = MapRoute & { points: TrackPoint[] };

export interface PlaybackState {
  km: number;
  sec: number;
  speedKmh: number;
  progress: number;
}

export interface TrackMapProps {
  routes: MapRoute[];
  /** multi：全部轨迹叠加，细线；single：单条，粗线 */
  variant?: "multi" | "single";
  className?: string;
  activeSlug?: string | null;
  /** 点击列表后要聚焦的路线；变化时地图飞向该轨迹的边界 */
  focusSlug?: string | null;
  /** 每次点击都递增，让「再次点击同一条」也能重新聚焦 */
  focusNonce?: number;
  /** 作为“幽灵”对比的路线，用虚线灰色画在下面 */
  ghostSlug?: string | null;
  onSelect?: (slug: string) => void;
  zoomControls?: boolean;
  /** standard：按运动类型分类着色；glow：全部轨迹叠成暖橙荧光 */
  mapStyle?: "standard" | "glow";
  /** sport：按运动类型单色；ele / hr / speed：按数值渐变 */
  colorBy?: ColorMode;
  playback?: boolean;
  /** 每次点击「重置回放」递增，地图把进度归零并隐藏定位点 */
  playbackReset?: number;
  onPlayback?: (state: PlaybackState | null) => void;
}

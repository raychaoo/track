import type { ActivitySummary } from "@/lib/types";

/**
 * 交给客户端视图前，把只有列表行才用到的缩略图路径剥掉。
 *
 * 统计 / 筛选全部在客户端做，但 `preview` 单条可以到 9KB，几十条就是几百 KB；
 * 需要缩略图的页面（全部轨迹）会用隐私裁剪后的点集在客户端重新画。
 */
export function stripPreview(list: ActivitySummary[]): ActivitySummary[] {
  return list.map((activity) => (activity.preview ? { ...activity, preview: "" } : activity));
}

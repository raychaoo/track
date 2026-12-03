/**
 * 地点占位值判断。
 *
 * 独立成一个小模块：`regions.ts` 会连带加载 868KB 的城市边界数据，
 * 客户端组件只需要这一个判断，不能把整份边界数据打进浏览器包。
 */
const PLACEHOLDER_LOCATIONS = new Set(["StravaGPX导入轨迹"]);

export function isPlaceholderLocation(value: string | null | undefined): boolean {
  const trimmed = value?.trim();
  return !trimmed || PLACEHOLDER_LOCATIONS.has(trimmed);
}

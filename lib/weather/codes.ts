/** WMO weather code → 中文文案 + 图标 */
const MAP: Record<number, { label: string; icon: string }> = {
  0: { label: "晴", icon: "☀" },
  1: { label: "少云", icon: "🌤" },
  2: { label: "多云", icon: "⛅" },
  3: { label: "阴", icon: "☁" },
  45: { label: "雾", icon: "🌫" },
  48: { label: "雾凇", icon: "🌫" },
  51: { label: "小毛毛雨", icon: "🌦" },
  53: { label: "毛毛雨", icon: "🌦" },
  55: { label: "强毛毛雨", icon: "🌦" },
  61: { label: "小雨", icon: "🌧" },
  63: { label: "中雨", icon: "🌧" },
  65: { label: "大雨", icon: "🌧" },
  71: { label: "小雪", icon: "🌨" },
  73: { label: "中雪", icon: "🌨" },
  75: { label: "大雪", icon: "❄" },
  80: { label: "阵雨", icon: "🌦" },
  81: { label: "强阵雨", icon: "🌧" },
  82: { label: "暴雨", icon: "⛈" },
  95: { label: "雷阵雨", icon: "⛈" },
  96: { label: "雷阵雨伴冰雹", icon: "⛈" },
  99: { label: "强雷暴", icon: "⛈" },
};

export function weatherLabel(code: number | null | undefined): { label: string; icon: string } {
  if (code === null || code === undefined) return { label: "无数据", icon: "·" };
  return MAP[code] ?? { label: `天气码 ${code}`, icon: "·" };
}

export const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const nf1 = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatNumber(value: number, digits: 0 | 1 = 1): string {
  return digits === 0 ? nf0.format(value) : nf1.format(value);
}

/** 459h 38m —— 与原型保持一致，向下取整，避免 38m59s 显示成 39m */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export function formatClock(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.round(totalSeconds % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

const CN_TIME_ZONE = "Asia/Shanghai";

/**
 * 日期格式化必须显式钉死时区：Worker 跑在 UTC、浏览器在 +08，
 * 用运行时本地时区会让「北京时间 0–8 点」的晨骑在服务端渲染成前一天，
 * 客户端再渲染成当天，于是 hydration 文本对不上（React #418）。
 */
const cnDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: CN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const cnDateShort = new Intl.DateTimeFormat("zh-CN", {
  timeZone: CN_TIME_ZONE,
  month: "numeric",
  day: "numeric",
});

export function formatDate(iso: string): string {
  return cnDate.format(new Date(iso));
}

export function formatDateShort(iso: string): string {
  const parts = cnDateShort.formatToParts(new Date(iso));
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  return `${month}月${day}日`;
}

/** GPX 时间通常是 UTC，统一按站点所在时区展示 */export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("zh-CN", {
    timeZone: CN_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", {
    timeZone: CN_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatTimeRange(startIso: string, endIso: string | null): string {
  return endIso ? `${formatTime(startIso)} → ${formatTime(endIso)}` : formatTime(startIso);
}

export function formatRelativeDay(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const days = Math.floor((now - then) / 86400000);
  if (days <= 0) return "今天";
  if (days === 1) return "昨天";
  if (days < 7) return `${days} 天前`;
  if (days < 30) return `${Math.floor(days / 7)} 周前`;
  if (days < 365) return `${Math.floor(days / 30)} 个月前`;
  return `${Math.floor(days / 365)} 年前`;
}

export const SPORT_LABEL: Record<string, string> = {
  cycling: "骑行",
  hiking: "徒步",
  other: "越野",
};

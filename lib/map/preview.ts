import type { TrackPoint } from "@/lib/types";

/**
 * 1024×1024 归一化折线：列表缩略图与导入预览共用。
 * 放在这里而不是 GPX 解析器里，客户端（隐私裁剪后的缩略图）也能直接调用。
 */
export function routePreviewPath(points: readonly TrackPoint[]): string {
  if (!points.length) return "";
  const lats = points.map((p) => p[0]);
  const lons = points.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const size = 1024;
  const pad = 64;
  const spanLat = Math.max(maxLat - minLat, 1e-6);
  const spanLon = Math.max(maxLon - minLon, 1e-6);
  // 经度按纬度余弦压缩，避免高纬度轨迹被拉扁
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const scale = Math.min((size - pad * 2) / (spanLon * kx), (size - pad * 2) / spanLat);
  const offsetX = (size - spanLon * kx * scale) / 2;
  const offsetY = (size - spanLat * scale) / 2;

  let d = "";
  for (let i = 0; i < points.length; i += 1) {
    const x = offsetX + (points[i][1] - minLon) * kx * scale;
    const y = size - (offsetY + (points[i][0] - minLat) * scale);
    d += `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

/**
 * 缩略图折线的紧凑化。
 *
 * `previewPath()` 会为每条轨迹在 1024×1024 画布上逐点输出 "M x y" / "L x y"，
 * 一条轨迹能到 9KB。列表页一次要给几十条，光这一项就能把 RSC payload 撑大几百 KB。
 *
 * 缩略图实际只有几十到一百多像素，这里按点数等步长抽稀、坐标取整到像素，
 * 视觉上看不出差别，体积能降到 1/5 以下。
 */
export function compactPreview(path: string, maxPoints = 160): string {
  if (!path) return "";

  const numbers = path.match(/-?\d+(?:\.\d+)?/g);
  if (!numbers || numbers.length < 4) return path;

  const total = Math.floor(numbers.length / 2);
  const keep = Math.min(total, Math.max(2, maxPoints));
  const stride = keep === 1 ? 1 : (total - 1) / (keep - 1);

  let d = "";
  for (let i = 0; i < keep; i += 1) {
    const index = Math.round(i * stride) * 2;
    d += `${i === 0 ? "M" : "L"}${Math.round(Number(numbers[index]))} ${Math.round(
      Number(numbers[index + 1])
    )}`;
  }
  return d;
}

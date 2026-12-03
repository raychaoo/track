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

/**
 * Google Polyline 编码（精度 1e5 ≈ 1.1m）。
 *
 * 列表页要一次性画 82 条轨迹轮廓，之前是把 overview_json 解析成
 * TrackPoint[] 再塞给客户端（1.3MB → JSON.parse 11ms，直接顶穿免费版
 * 10ms CPU 配额）。改成 polyline 字符串后 Worker 只做字符串搬运，
 * 解码发生在浏览器里，服务端零成本。
 *
 * 这里只承载「轮廓」用途：30m 间距 + 最多 300 点，配合 1e5 精度
 * 在城市尺度上的偏移不到一个像素。
 */

type LatLon = readonly [number, number, ...unknown[]];

function encodeSigned(value: number): string {
  // 负数左移取反是 polyline 的标准 zigzag 变体
  let rest = value < 0 ? ~(value << 1) : value << 1;
  let out = "";
  while (rest >= 0x20) {
    out += String.fromCharCode((0x20 | (rest & 0x1f)) + 63);
    rest >>= 5;
  }
  return out + String.fromCharCode(rest + 63);
}

export function encodePolyline(points: readonly LatLon[], precision = 1e5): string {
  let lastLat = 0;
  let lastLon = 0;
  let out = "";
  for (const point of points) {
    const lat = Math.round(point[0] * precision);
    const lon = Math.round(point[1] * precision);
    out += encodeSigned(lat - lastLat) + encodeSigned(lon - lastLon);
    lastLat = lat;
    lastLon = lon;
  }
  return out;
}

export function decodePolyline(encoded: string, precision = 1e5): [number, number][] {
  const out: [number, number][] = [];
  if (!encoded) return out;

  let index = 0;
  let lat = 0;
  let lon = 0;
  const length = encoded.length;

  while (index < length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < length);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < length);
    lon += result & 1 ? ~(result >> 1) : result >> 1;

    out.push([lat / precision, lon / precision]);
  }

  return out;
}

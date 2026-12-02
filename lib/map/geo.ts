export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * 轨迹跨度太大时（比如混进了异地样本），整张图会缩到全国，线条全糊成一个点。
 * 这里取起点分布的“中位点”，优先框住 300km 内的大多数路线；离群的仍然会画出来，
 * 只是不作为初始视野。
 */
export function focusBounds<T extends { points: [number, number, ...unknown[]][] }>(
  routes: T[],
  radiusKm = 300
): T[] {
  const withPoints = routes.filter((r) => r.points.length > 0);
  if (withPoints.length <= 3) return withPoints;

  const lat = median(withPoints.map((r) => r.points[0][0]));
  const lon = median(withPoints.map((r) => r.points[0][1]));
  const near = withPoints.filter(
    (r) => haversineKm(lat, lon, r.points[0][0], r.points[0][1]) <= radiusKm
  );

  return near.length >= Math.max(3, withPoints.length * 0.5) ? near : withPoints;
}

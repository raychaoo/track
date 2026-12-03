import cityGeo from "@/data/china-cities.json";
import type { TrackPoint } from "@/lib/types";
import { wgs84ToGcj02 } from "@/lib/map/gcj02";

interface CityPolygonData {
  code: string;
  province: string;
  name: string;
  center: [number, number];
  bbox: [number, number, number, number];
  polygons: [number, number][][];
}

interface CityGeoFile {
  source: string;
  generatedAt: string;
  cities: CityPolygonData[];
}

export interface RouteRegion {
  /** 里程占比最高的省份全称，例如「广东省」 */
  province: string;
  /** 用于筛选 chip 的短名，例如「广东」 */
  provinceShort: string;
  /** 按经过顺序排列的城市全称，例如 ["深圳市", "东莞市"] */
  cities: string[];
  /** 城市短名，和 cities 一一对应 */
  cityShorts: string[];
  /** 「广东省 · 深圳市 / 东莞市」 */
  label: string;
  /** 「广东 · 深圳 / 东莞」 */
  shortLabel: string;
}

const DATA = cityGeo as CityGeoFile;
const CITIES = DATA.cities;
/** 同一片区域会被多条轨迹反复查询，按 ~100m 网格缓存反查结果 */
const lookupCache = new Map<string, CityPolygonData | null>();
const LOOKUP_CACHE_LIMIT = 30_000;

/** 去掉行政区划后缀，只留便于阅读的地名 */
export function shortProvince(name: string): string {
  return name
    .replace(/壮族自治区$/, "")
    .replace(/回族自治区$/, "")
    .replace(/维吾尔自治区$/, "")
    .replace(/特别行政区$/, "")
    .replace(/自治区$/, "")
    .replace(/[省市]$/, "");
}

export function shortCity(name: string): string {
  return name
    .replace(/特别行政区$/, "")
    .replace(/(?:土家族|苗族|侗族|布依族|彝族|藏族|羌族|白族|傣族|景颇族|傈僳族|哈尼族|回族|蒙古族|朝鲜族|满族|哈萨克族|柯尔克孜族)+自治州$/, "")
    .replace(/自治州$/, "")
    .replace(/地区$/, "")
    .replace(/[市盟]$/, "");
}

function pointInRing(lng: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function cityAt(lat: number, lng: number): CityPolygonData | null {
  // 边界数据是 GCJ-02，GPX 是 WGS-84；先纠偏再判断，误差才会小于 1km
  const [gLat, gLng] = wgs84ToGcj02(lat, lng);
  let nearest: CityPolygonData | null = null;
  let nearestKm = Infinity;

  for (const city of CITIES) {
    const [minLng, minLat, maxLng, maxLat] = city.bbox;
    if (gLng >= minLng && gLng <= maxLng && gLat >= minLat && gLat <= maxLat) {
      for (const ring of city.polygons) {
        if (pointInRing(gLng, gLat, ring)) return city;
      }
    }

    const [cLng, cLat] = city.center;
    const dx = (cLng - gLng) * 111 * Math.cos((gLat * Math.PI) / 180);
    const dy = (cLat - gLat) * 111;
    const km = Math.hypot(dx, dy);
    if (km < nearestKm) {
      nearestKm = km;
      nearest = city;
    }
  }

  // 抽稀后的边界之间会有几十米的缝隙，靠近边界时用 15km 内的最近城市兜底
  return nearestKm <= 15 ? nearest : null;
}

function cityAtCached(lat: number, lng: number): CityPolygonData | null {
  const key = `${Math.round(lat * 1000)}:${Math.round(lng * 1000)}`;
  if (lookupCache.has(key)) return lookupCache.get(key) ?? null;

  const city = cityAt(lat, lng);
  if (lookupCache.size > LOOKUP_CACHE_LIMIT) lookupCache.clear();
  lookupCache.set(key, city);
  return city;
}

function distanceKm(a: TrackPoint, b: TrackPoint): number {
  const aKm = a[4];
  const bKm = b[4];
  if (typeof aKm === "number" && typeof bKm === "number" && bKm >= aKm) return bKm - aKm;
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

interface Hit {
  city: CityPolygonData;
  km: number;
  order: number;
}

/**
 * 把一条轨迹归类到「省份 + 途经城市」。
 * 按轨迹点采样，累计每个城市内的里程；能识别一条轨迹跨多个城市 / 省份的情况。
 */
export function describeRoute(points: TrackPoint[]): RouteRegion | null {
  const valid = points.filter(
    (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])
  );
  if (!valid.length) return null;

  // 最多采样 120 个点。这个数是 CPU 与精度的折中：免费版 Workers 单请求只有 10ms CPU，
  // 82 条轨迹 × 320 个采样点会顶到上限（Error 1102）；按里程加权判定省份时 120 个点足够，
  // 边界城市偶尔会少识别一个，但不会影响主省份。
  const stride = Math.max(1, Math.ceil(valid.length / 120));
  const hits = new Map<string, Hit>();
  let totalKm = 0;
  let previous: TrackPoint | null = null;

  for (let i = 0; i < valid.length; i += stride) {
    const point = valid[i];
    const delta = previous ? distanceKm(previous, point) : 0;
    totalKm += delta;
    previous = point;

    const city = cityAtCached(point[0], point[1]);
    if (!city) continue;
    const hit = hits.get(city.code);
    if (hit) {
      hit.km += delta;
    } else {
      hits.set(city.code, { city, km: delta, order: i });
    }
  }

  if (!hits.size) return null;

  // 只蹭到城市边界几十米的采样点不当作“经过”，避免城市列表抖动
  const threshold = Math.max(0.2, totalKm * 0.01);
  let meaningful = [...hits.values()].filter((hit) => hit.km >= threshold);
  if (!meaningful.length) meaningful = [...hits.values()].sort((a, b) => b.km - a.km).slice(0, 1);

  meaningful.sort((a, b) => a.order - b.order);

  const provinceKm = new Map<string, number>();
  for (const hit of meaningful) {
    provinceKm.set(hit.city.province, (provinceKm.get(hit.city.province) ?? 0) + hit.km);
  }
  const province =
    [...provinceKm.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? meaningful[0].city.province;

  const cities = meaningful.map((hit) => hit.city.name);
  const cityShorts = cities.map(shortCity);

  // 跨省时给城市补上省份前缀，避免「深圳 / 赣州」这种看不出归属的列表
  const byProvince = new Map<string, { full: string[]; short: string[] }>();
  for (const hit of meaningful) {
    const key = hit.city.province;
    const group = byProvince.get(key) ?? { full: [], short: [] };
    group.full.push(hit.city.name);
    group.short.push(shortCity(hit.city.name));
    byProvince.set(key, group);
  }

  const buildLabel = (short: boolean) => {
    if (byProvince.size <= 1) {
      const p = short ? shortProvince(province) : province;
      const names = short ? cityShorts : cities;
      // 直辖市 / 特别行政区：城市名和省份名相同，不重复写两遍
      if (names.length === 1 && names[0] === p) return p;
      return `${p} · ${names.join(" / ")}`;
    }
    return [...byProvince.entries()]
      .map(([prov, group]) => {
        const p = short ? shortProvince(prov) : prov;
        const names = short ? group.short : group.full;
        if (names.length === 1 && names[0] === p) return p;
        return `${p} · ${names.join(" / ")}`;
      })
      .join("；");
  };

  return {
    province,
    provinceShort: shortProvince(province),
    cities,
    cityShorts,
    label: buildLabel(false),
    shortLabel: buildLabel(true),
  };
}

/** 数据库里没写地点时，用轨迹推算；已有手写地点则优先保留 */
const PLACEHOLDER_LOCATIONS = new Set(["StravaGPX导入轨迹"]);

export function isPlaceholderLocation(value: string | null | undefined): boolean {
  const trimmed = value?.trim();
  return !trimmed || PLACEHOLDER_LOCATIONS.has(trimmed);
}

export function resolveLocation(
  stored: string | null | undefined,
  points: TrackPoint[]
): string | null {
  if (!isPlaceholderLocation(stored)) return stored!.trim();
  return describeRoute(points)?.label ?? null;
}

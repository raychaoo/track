/**
 * 生成离线地级市边界数据（data/china-cities.json）。
 *
 * 数据源：阿里云 DataV GeoAtlas 行政区划边界（GCJ-02）。
 * 只保留地级市外环，并按 ~1.5km 容差做 Douglas-Peucker 抽稀，
 * 用于把 GPX 轨迹点离线归类到省份 / 城市，避免运行时依赖外部 API。
 *
 * 用法：node scripts/build-city-geo.mjs
 */
import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "data", "china-cities.json");
const BASE = "https://geo.datav.aliyun.com/areas_v3/bound";
const PROVINCE_URL = `${BASE}/100000_full.json`;
const CONCURRENCY = 6;
const TOLERANCE = 0.015; // 度，约 1.5km

/** 省级直辖 / 特别行政区没有地级市，合并成一个“城市” */
const DIRECT = new Set(["110000", "120000", "310000", "500000", "710000", "810000", "820000"]);

function simplifyRing(ring, tolerance) {
  if (ring.length <= 4) return ring;
  // 环是闭合的，去掉重复的尾点再抽稀，最后补回
  const points = ring.slice(0, -1);
  if (points.length <= 3) return ring;
  const sqTol = tolerance * tolerance;

  const sqSegDist = (p, a, b) => {
    let x = a[0];
    let y = a[1];
    let dx = b[0] - x;
    let dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) {
        x = b[0];
        y = b[1];
      } else if (t > 0) {
        x += dx * t;
        y += dy * t;
      }
    }
    dx = p[0] - x;
    dy = p[1] - y;
    return dx * dx + dy * dy;
  };

  const simplifyStep = (first, last, out) => {
    let maxSq = sqTol;
    let index = -1;
    for (let i = first + 1; i < last; i += 1) {
      const d = sqSegDist(points[i], points[first], points[last]);
      if (d > maxSq) {
        maxSq = d;
        index = i;
      }
    }
    if (index !== -1) {
      if (index - first > 1) simplifyStep(first, index, out);
      out.push(points[index]);
      if (last - index > 1) simplifyStep(index, last, out);
    }
  };

  const out = [points[0]];
  simplifyStep(0, points.length - 1, out);
  out.push(points[points.length - 1]);
  out.push(out[0]);
  return out;
}

function ringArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(area / 2);
}

function roundPoint([lng, lat]) {
  return [Math.round(lng * 10000) / 10000, Math.round(lat * 10000) / 10000];
}

function collectPolygons(geometry) {
  const raw =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : [];
  const polygons = [];
  for (const polygon of raw) {
    const outer = polygon[0];
    if (!outer || outer.length < 4) continue;
    if (ringArea(outer) < 0.001) continue;
    const simplified = simplifyRing(outer, TOLERANCE).map(roundPoint);
    if (simplified.length < 4) continue;
    polygons.push(simplified);
  }
  return polygons;
}

function bboxOf(polygons) {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const ring of polygons) {
    for (const [lng, lat] of ring) {
      minLng = Math.min(minLng, lng);
      maxLng = Math.max(maxLng, lng);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    }
  }
  return [minLng, minLat, maxLng, maxLat].map((v) => Math.round(v * 10000) / 10000);
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const provinces = (await fetchJson(PROVINCE_URL)).features
  .filter((f) => f.properties?.adcode && f.properties.name)
  .map((f) => ({ code: String(f.properties.adcode), name: f.properties.name }));

const cities = [];

await mapLimit(provinces, CONCURRENCY, async (province) => {
  let detail;
  try {
    detail = await fetchJson(`${BASE}/${province.code}_full.json`);
  } catch (error) {
    console.warn(`[skip] ${province.name}: ${error.message}`);
    return;
  }

  const features = (detail.features ?? []).filter((f) => f.geometry);
  if (!features.length) return;

  if (DIRECT.has(province.code) || features.every((f) => f.properties?.level !== "city")) {
    // 直辖市 / 特别行政区：把下级区县合成一个城市，名称沿用省级名
    const polygons = features.flatMap((f) => collectPolygons(f.geometry));
    if (!polygons.length) return;
    cities.push({
      code: province.code,
      province: province.name,
      name: province.name,
      center: features[0].properties?.center ?? features[0].properties?.centroid ?? [0, 0],
      bbox: bboxOf(polygons),
      polygons,
    });
    return;
  }

  for (const feature of features) {
    const props = feature.properties ?? {};
    if (!props.name) continue;
    const polygons = collectPolygons(feature.geometry);
    if (!polygons.length) continue;
    cities.push({
      code: String(props.adcode ?? ""),
      province: province.name,
      name: props.name,
      center: props.center ?? props.centroid ?? [0, 0],
      bbox: bboxOf(polygons),
      polygons,
    });
  }
});

cities.sort((a, b) => a.code.localeCompare(b.code));

const payload = {
  source: "阿里云 DataV GeoAtlas 行政区划边界（GCJ-02），约 1.5km 抽稀",
  generatedAt: new Date().toISOString().slice(0, 10),
  cities,
};

await fs.mkdir(path.dirname(OUT), { recursive: true });
await fs.writeFile(OUT, JSON.stringify(payload));

const stat = await fs.stat(OUT);
console.log(
  `wrote ${path.relative(ROOT, OUT)} · ${cities.length} cities · ${(stat.size / 1024).toFixed(1)} KB`
);
// 线上读的是 R2 里那份（geo/china-cities.json.gz），改完记得重新上传
console.log("下一步：npm run geo:remote（R2 里的那份不会自动更新）");

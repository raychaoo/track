/**
 * 把 prototype/ 里那套 demo 数据（真实 Strava GPX + 克隆样本）归一化成
 * data/seed.json —— 新项目只读这份种子，不再依赖 prototype 目录。
 *
 *   node scripts/build-seed.mjs
 *
 * prototype/ 不进 git（见 .gitignore），所以 data/seed.json 是提交进仓库的产物。
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const proto = path.join(root, "prototype");

const sandbox = { window: {}, console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

for (const file of ["real_tracks.js", "data.js", "data_more.js"]) {
  const full = path.join(proto, file);
  if (!fs.existsSync(full)) {
    console.error(`missing ${full}`);
    process.exit(1);
  }
  vm.runInContext(fs.readFileSync(full, "utf8"), sandbox, { filename: file });
}

const raw = [
  ...(sandbox.window.TRACK_REAL_ACTIVITIES || []),
  ...(sandbox.window.TRACK_SAMPLE_DATA || []),
];

/** 15m 阈值的 Douglas-Peucker 会更准，但这里按累计距离抽稀已经足够，
 *  目标只是别把 2 万个点原样塞进 RSC payload。 */
function decimate(points, minMeters = 15) {
  if (points.length <= 2) return points;
  const out = [points[0]];
  let lastKm = points[0][5] ?? 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const km = points[i][5];
    if (typeof km !== "number") continue;
    if ((km - lastKm) * 1000 >= minMeters) {
      out.push(points[i]);
      lastKm = km;
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function toTrackPoint(p) {
  const lat = Math.round(p[0] * 1e5) / 1e5;
  const lon = Math.round(p[1] * 1e5) / 1e5;
  const ele = typeof p[2] === "number" ? Math.round(p[2]) : null;
  const hr = typeof p[3] === "number" ? Math.round(p[3]) : null;
  const km = typeof p[5] === "number" ? Math.round(p[5] * 1000) / 1000 : null;
  const sec = typeof p[6] === "number" ? Math.round(p[6]) : null;
  return [lat, lon, ele, hr, km, sec];
}

function buildPreview(points) {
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

const activities = raw
  .map((a) => {
    const points = decimate(a.points || []).map(toTrackPoint);
    if (points.length < 2) return null;
    const lats = points.map((p) => p[0]);
    const lons = points.map((p) => p[1]);
    const id = String(a.id);
    const startedAt = a.startTime
      ? `${a.date}T${a.startTime}`
      : `${a.date}T08:00:00+08:00`;

    return {
      id,
      slug: id.replace(/^act-/, ""),
      title: a.title,
      sport: a.type === "cycling" || a.type === "hiking" ? a.type : "other",
      startedAt,
      location: a.location || null,
      distanceKm: round(a.distanceKm, 3),
      durationSec: Math.round(a.durationSec || 0),
      elapsedSec: a.elapsedTimeSec ? Math.round(a.elapsedTimeSec) : null,
      elevationGainM: round(a.elevationGainM, 0),
      maxAltitudeM: round(a.maxAltitudeM, 0),
      avgSpeedKmh: round(a.avgSpeedKmh, 1),
      maxSpeedKmh: round(a.maxSpeedKmh, 1),
      avgHr: a.avgHr ? Math.round(a.avgHr) : null,
      maxHr: a.maxHr ? Math.round(a.maxHr) : null,
      calories: a.calories ? Math.round(a.calories) : null,
      source: a.source || "GPX",
      notes: a.notes || null,
      route: {
        points,
        bounds: {
          minLat: Math.min(...lats),
          minLon: Math.min(...lons),
          maxLat: Math.max(...lats),
          maxLon: Math.max(...lons),
        },
        preview: buildPreview(points),
      },
      weather: null,
      photos: [],
    };
  })
  .filter(Boolean)
  .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));

function round(v, digits) {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

// 保留上一次已经回填好的天气，避免重跑 seed 时丢掉
const previousWeather = new Map();
const prevPath = path.join(root, "data", "seed.json");
if (fs.existsSync(prevPath)) {
  try {
    const prev = JSON.parse(fs.readFileSync(prevPath, "utf8"));
    for (const a of prev.activities ?? []) {
      if (a.weather) previousWeather.set(a.id, a.weather);
    }
  } catch {}
}
for (const a of activities) {
  const w = previousWeather.get(a.id);
  if (w) a.weather = w;
}

const outDir = path.join(root, "data");
fs.mkdirSync(outDir, { recursive: true });
const payload = {
  generatedAt: new Date().toISOString(),
  source: "prototype demo dataset (real Strava GPX + synthetic repeats)",
  activities,
};
fs.writeFileSync(path.join(outDir, "seed.json"), JSON.stringify(payload));

const totalPoints = activities.reduce((s, a) => s + a.route.points.length, 0);
console.log(
  `wrote data/seed.json — ${activities.length} activities, ${totalPoints} points, ` +
    `${(fs.statSync(path.join(outDir, "seed.json")).size / 1024).toFixed(0)} KB`
);
console.log("kinds:", [...new Set(activities.map((a) => a.sport))].join(", "));
console.log("range:", activities.at(-1).startedAt, "->", activities[0].startedAt);

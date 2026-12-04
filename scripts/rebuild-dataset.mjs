/**
 * 把「源数据」重建成新数据模型（阶段 5/A/B/C 之后的形状）。
 *
 *   node scripts/rebuild-dataset.mjs
 *
 * 只读输入（红线：这些目录只允许读，不允许删改）：
 *   .strava-raw/streams/<id>.json   官方逐点流（全量点，1 秒采样）
 *   .strava-raw/index.json          活动索引（可选，仅用于核对条数）
 * 其他输入：
 *   data/seed.json                  现有元数据（标题 / 统计 / 天气 / 照片）
 *   data/.cache/existing-meta.json  从线上 D1 导出的 region_json / route_group（可选）
 *
 * 输出：
 *   data/points/<slug>.json.gz      全量点（gzip），随后上传到 R2
 *   data/seed.json                  新的种子（派生字段齐全，仍保留抽稀点给本地开发）
 *   data/seed.sql                   D1 可执行 SQL（由 scripts/seed-d1.mjs 生成）
 *
 * 派生字段一律调用 lib/ 里的同一份纯函数（见 scripts/lib/ts-load.mjs），
 * 不在脚本里复制一份 logic，避免线上与脚本口径漂移。
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { loadLib } from "./lib/ts-load.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STREAMS = path.join(ROOT, ".strava-raw", "streams");
const SEED_FILE = path.join(ROOT, "data", "seed.json");
const META_FILE = path.join(ROOT, "data", ".cache", "existing-meta.json");
const POINTS_DIR = path.join(ROOT, "data", "points");

const derive = await loadLib("gpx/derive");
const parseMod = await loadLib("gpx/parse");
const regions = await loadLib("geo/regions");
const format = await loadLib("gpx/points-format");
const previewMod = await loadLib("map/preview");

const seed = JSON.parse(fs.readFileSync(SEED_FILE, "utf8"));
const metaById = new Map();
if (fs.existsSync(META_FILE)) {
  for (const row of JSON.parse(fs.readFileSync(META_FILE, "utf8"))) {
    metaById.set(String(row.id), row);
  }
}

const round = (v, d = 0) => {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const f = 10 ** d;
  return Math.round(v * f) / f;
};

/**
 * streams → 全量点。元组布局必须与 lib/gpx/parse.ts 一致：
 * [lat, lon, ele, hr, km, sec, power?, cadence?, temp?]
 */
function pointsFromStreams(streams) {
  const latlng = streams.latlng ?? [];
  if (!latlng.length) return [];

  const distance = streams.distance ?? [];
  const altitude = streams.altitude ?? [];
  const hr = streams.heartrate ?? [];
  const time = streams.time ?? [];
  const cadence = streams.cadence ?? [];
  const watts = streams.watts ?? [];
  const temp = streams.temp ?? [];

  const points = [];
  for (let i = 0; i < latlng.length; i += 1) {
    const ll = latlng[i];
    if (!Array.isArray(ll) || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) continue;
    const point = [
      round(ll[0], 5),
      round(ll[1], 5),
      typeof altitude[i] === "number" ? Math.round(altitude[i]) : null,
      typeof hr[i] === "number" && hr[i] > 0 ? Math.round(hr[i]) : null,
      typeof distance[i] === "number" ? round(distance[i] / 1000, 3) : null,
      typeof time[i] === "number" ? Math.round(time[i]) : null,
    ];
    const c = typeof cadence[i] === "number" ? Math.round(cadence[i]) : null;
    const w = typeof watts[i] === "number" ? Math.round(watts[i]) : null;
    const t = typeof temp[i] === "number" ? Math.round(temp[i] * 10) / 10 : null;
    if (w !== null || c !== null || t !== null) {
      point.push(w);
      if (c !== null || t !== null) {
        point.push(c);
        if (t !== null) point.push(t);
      }
    }
    points.push(point);
  }
  return points;
}

fs.mkdirSync(POINTS_DIR, { recursive: true });

const rebuilt = [];
const report = {
  total: seed.activities.length,
  withGps: 0,
  withoutGps: 0,
  fullPoints: 0,
  seedPoints: 0,
  pointsBytes: 0,
  gzBytes: 0,
  missingStreams: [],
};

for (const activity of seed.activities) {
  const streamFile = path.join(STREAMS, `${activity.id}.json`);
  if (!fs.existsSync(streamFile)) {
    report.missingStreams.push(activity.id);
    continue;
  }
  const streams = JSON.parse(fs.readFileSync(streamFile, "utf8"));
  const full = pointsFromStreams(streams);

  let geometry;
  if (full.length > 1) {
    report.withGps += 1;
    report.fullPoints += full.length;
    geometry = derive.deriveGeometry(full, activity.durationSec);

    const payload = format.encodePoints(full);
    const gz = zlib.gzipSync(Buffer.from(payload, "utf8"), { level: 9 });
    fs.writeFileSync(path.join(POINTS_DIR, `${activity.slug}.json.gz`), gz);
    report.pointsBytes += payload.length;
    report.gzBytes += gz.length;
  } else {
    report.withoutGps += 1;
    // 室内活动（动感单车等）：没有 GPS，几何全空，页面按「无轨迹」降级
    geometry = derive.deriveGeometry([], activity.durationSec);
  }

  // 本地开发用的抽稀点（≤1200 点，1 秒采样的轨迹压到 ~1/5）
  const seedPoints = full.length > 1 ? parseMod.decimateWithin(full, 1200, 15) : [];
  report.seedPoints += seedPoints.length;

  const meta = metaById.get(String(activity.id));
  const region = meta?.region_json
    ? JSON.parse(meta.region_json)
    : ((await regions.describeRoute(full)) ?? null);

  rebuilt.push({
    ...activity,
    // 元数据沿用现有值（Strava 口径），派生字段全部由全量点重算
    region,
    routeGroup: meta?.route_group ?? null,
    pointCount: geometry.pointCount,
    startLat: full[0]?.[0] ?? null,
    startLon: full[0]?.[1] ?? null,
    routeSig: geometry.routeSig,
    hrZones: geometry.hrZones,
    splits: geometry.splits,
    outline: geometry.outline,
    cells: geometry.cells,
    pointsKey: full.length > 1 ? `points/${activity.slug}/points.json.gz` : null,
    route: {
      points: seedPoints,
      bounds: geometry.bounds,
      preview: previewMod.compactPreview(parseMod.previewPath(seedPoints), 160),
    },
  });
}

fs.writeFileSync(
  SEED_FILE,
  JSON.stringify({
    generatedAt: new Date().toISOString(),
    source: "Strava 全量流数据（.strava-raw/streams）+ 现有元数据重建",
    activities: rebuilt,
  })
);

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(`活动 ${rebuilt.length}/${report.total}（有 GPS ${report.withGps}，无 GPS ${report.withoutGps}）`);
console.log(`全量点 ${report.fullPoints}（JSON ${kb(report.pointsBytes)} → gzip ${kb(report.gzBytes)}）`);
console.log(`本地 seed 抽稀点 ${report.seedPoints}`);
console.log(`seed.json ${kb(fs.statSync(SEED_FILE).size)}`);
if (report.missingStreams.length) {
  console.log(`缺少流数据 ${report.missingStreams.length}：${report.missingStreams.join(", ")}`);
}

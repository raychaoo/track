/**
 * data/strava-activities.json → data/seed.json（track 的 Activity 结构）
 *
 *   node scripts/strava-to-seed.mjs [--keep-synthetic] [--out data/seed.json]
 *
 * 默认用真实 Strava 数据【替换】原来的合成 demo 数据：
 *   - 原文件先备份成 data/seed.synthetic.json（只备份一次）
 *   - 保留已有活动的 weather 回填结果（按 id 匹配）
 *
 * --keep-synthetic 则把合成数据一起保留（用于对比/演示）。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const keepSynthetic = args.includes("--keep-synthetic");
const outIdx = args.indexOf("--out");
const outFile = path.join(root, outIdx >= 0 ? args[outIdx + 1] : "data/seed.json");

const SRC = path.join(root, "data", "strava-activities.json");
if (!fs.existsSync(SRC)) {
  console.error(`✗ 缺少 ${SRC}，先跑 scripts/strava-import.mjs --stage build`);
  process.exit(1);
}

const strava = JSON.parse(fs.readFileSync(SRC, "utf8"));
const existing = fs.existsSync(outFile)
  ? JSON.parse(fs.readFileSync(outFile, "utf8"))
  : { activities: [] };

// 备份一次原始合成数据
const backupFile = path.join(root, "data", "seed.synthetic.json");
if (!fs.existsSync(backupFile) && existing.activities?.length) {
  fs.writeFileSync(backupFile, JSON.stringify(existing.activities.filter((a) => /^(rep-)?act-/.test(a.id)), null, 0));
  console.log(`↩ 合成数据已备份 → ${path.relative(root, backupFile)}`);
}

const weatherById = new Map();
for (const a of existing.activities ?? []) {
  if (a.weather) weatherById.set(a.id, a.weather);
}

/* ---------- 照片：拷到 data/uploads 并登记本地映射 ---------- */
const PHOTOS_SRC = path.join(root, "data", "photos");
const UPLOAD_DIR = path.join(root, "data", "uploads");
const LOCAL_PHOTOS = path.join(root, "data", "local-photos.json");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const localPhotoMap = fs.existsSync(LOCAL_PHOTOS)
  ? JSON.parse(fs.readFileSync(LOCAL_PHOTOS, "utf8"))
  : {};

let copiedPhotos = 0;
function buildPhotos(a) {
  const dir = path.join(PHOTOS_SRC, a.id);
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  const photos = [];
  for (const file of files) {
    const mediaId = file.replace(/\.[^.]+$/, "");
    const ext = path.extname(file).toLowerCase() || ".jpg";
    const localName = `strava-${a.id}-${mediaId}${ext}`;
    const localPath = path.join(UPLOAD_DIR, localName);
    if (!fs.existsSync(localPath)) {
      fs.copyFileSync(path.join(dir, file), localPath);
      copiedPhotos += 1;
    }
    const meta = (a.photos ?? []).find((p) => String(p.mediaId) === mediaId) ?? {};
    photos.push({
      id: `sp-${mediaId}`,
      // R2 的 key；本地模式由 local-photos.json 覆盖成 local: 前缀
      key: `activities/${a.slug}/${mediaId}${ext}`,
      caption: meta.caption ?? null,
      width: meta.width ?? null,
      height: meta.height ?? null,
      takenAt: null,
    });
  }
  photos.sort((x, y) => x.id.localeCompare(y.id));
  return photos;
}

const activities = strava.activities.map((a) => ({
  id: a.id,
  slug: a.slug,
  title: a.title,
  sport: a.sport,
  startedAt: a.startedAt,
  endedAt: a.endedAt,
  location: a.location,
  distanceKm: a.distanceKm,
  durationSec: a.durationSec,
  elapsedSec: a.elapsedSec,
  elevationGainM: a.elevationGainM,
  descentM: a.descentM,
  maxAltitudeM: a.maxAltitudeM,
  minAltitudeM: a.minAltitudeM,
  avgSpeedKmh: a.avgSpeedKmh,
  maxSpeedKmh: a.maxSpeedKmh,
  avgHr: a.avgHr,
  maxHr: a.maxHr,
  avgTempC: a.avgTempC,
  minTempC: a.minTempC,
  maxTempC: a.maxTempC,
  avgCadence: a.avgCadence,
  maxCadence: a.maxCadence,
  avgPower: a.avgPower,
  maxPower: a.maxPower,
  gpxCreator: a.strava?.device ?? "Strava",
  gpxName: a.title,
  gpxType: a.stravaType,
  calories: a.calories,
  source: a.source ?? "Strava",
  notes: a.description,
  route: {
    points: a.route.points,
    bounds: a.route.bounds,
    preview: a.route.preview,
  },
  weather: weatherById.get(a.id) ?? null,
  photos: buildPhotos(a),
}));

const synthetic = keepSynthetic
  ? (existing.activities ?? []).filter((a) => !activities.some((n) => n.id === a.id))
  : [];

const merged = [...activities, ...synthetic].sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1));

const payload = {
  generatedAt: new Date().toISOString(),
  source: keepSynthetic
    ? "Strava 全量导入（真实流数据）+ 合成 demo"
    : "Strava 全量导入（官方流数据，Ride + Walk）",
  activities: merged,
};
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(payload));

/* ---------- 本地照片索引：/api/photos/[id] 在无 D1 时按这个查 ---------- */
for (const a of activities) {
  if (!a.photos.length) continue;
  localPhotoMap[a.slug] = a.photos.map((p) => {
    const mediaId = p.id.replace(/^sp-/, "");
    const ext = path.extname(p.key) || ".jpg";
    return {
      id: p.id,
      key: `local:strava-${a.id}-${mediaId}${ext}`,
      caption: p.caption ?? null,
      width: p.width ?? null,
      height: p.height ?? null,
      takenAt: null,
    };
  });
}
fs.writeFileSync(LOCAL_PHOTOS, JSON.stringify(localPhotoMap, null, 2));

const noTrack = activities.filter((a) => !a.route.points.length).length;
console.log(`✓ 写出 ${path.relative(root, outFile)}`);
console.log(`  活动 ${merged.length} 条（真实 ${activities.length}，合成 ${synthetic.length}）`);
console.log(`  其中无轨迹（动感单车等）${noTrack} 条`);
console.log(`  体积 ${(fs.statSync(outFile).size / 1024 / 1024).toFixed(1)} MB`);

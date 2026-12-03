/**
 * 把 data/seed.json 转成 D1 可执行的 SQL：
 *
 *   node scripts/seed-d1.mjs                       # 输出 data/seed.sql
 *   wrangler d1 execute track-db --local  --file=data/seed.sql
 *   wrangler d1 execute track-db --remote --file=data/seed.sql
 *
 * 幂等：全部用 INSERT OR REPLACE，重复执行不会产生重复行。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seed = JSON.parse(fs.readFileSync(path.join(root, "data", "seed.json"), "utf8"));
const activities = seed.activities ?? [];

const outFile = process.argv[2] || path.join(root, "data", "seed.sql");

const str = (v) => (v === null || v === undefined || v === "" ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
/** preview 列是 NOT NULL，空轨迹要写空串而不是 NULL */
const strRaw = (v) => `'${String(v ?? "").replace(/'/g, "''")}'`;
const num = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? "NULL" : Number(v));

const lines = [
  `-- generated ${new Date().toISOString()} · ${activities.length} activities`,
  // 不包 BEGIN/COMMIT：远端 D1 的执行接口会拒绝显式事务语句
  // （D1 每批导入自身保证原子性），包上会直接报错。
];

for (const a of activities) {
  lines.push(
    "INSERT OR REPLACE INTO activities (id, slug, title, sport, started_at, ended_at, location, distance_km, duration_sec, elapsed_sec, elevation_gain_m, descent_m, max_altitude_m, min_altitude_m, avg_speed_kmh, max_speed_kmh, avg_hr, max_hr, avg_temp_c, min_temp_c, max_temp_c, avg_cadence, max_cadence, avg_power, max_power, gpx_creator, gpx_name, gpx_type, calories, source, notes, route_json, bounds_json, preview) VALUES (" +
      [
        str(a.id),
        str(a.slug),
        str(a.title),
        str(a.sport),
        str(a.startedAt),
        str(a.endedAt),
        str(a.location),
        num(a.distanceKm),
        num(a.durationSec),
        num(a.elapsedSec),
        num(a.elevationGainM),
        num(a.descentM),
        num(a.maxAltitudeM),
        num(a.minAltitudeM),
        num(a.avgSpeedKmh),
        num(a.maxSpeedKmh),
        num(a.avgHr),
        num(a.maxHr),
        num(a.avgTempC),
        num(a.minTempC),
        num(a.maxTempC),
        num(a.avgCadence),
        num(a.maxCadence),
        num(a.avgPower),
        num(a.maxPower),
        str(a.gpxCreator),
        str(a.gpxName),
        str(a.gpxType),
        num(a.calories),
        str(a.source),
        str(a.notes),
        str(JSON.stringify(a.route.points)),
        str(JSON.stringify(a.route.bounds)),
        strRaw(a.route.preview),
      ].join(", ") +
      ");"
  );

  for (const [index, photo] of (a.photos ?? []).entries()) {
    lines.push(
      "INSERT OR REPLACE INTO activity_photos (id, activity_id, r2_key, caption, width, height, taken_at, sort) VALUES (" +
        [
          str(photo.id),
          str(a.id),
          str(photo.key),
          str(photo.caption),
          num(photo.width),
          num(photo.height),
          str(photo.takenAt),
          index,
        ].join(", ") +
        ");"
    );
  }

  if (a.weather) {
    const w = a.weather;
    lines.push(
      "INSERT OR REPLACE INTO activity_weather (activity_id, date, temp_max_c, temp_min_c, temp_mean_c, precipitation_mm, precipitation_hours, wind_max_kmh, weather_code, sunrise, sunset, fetched_at) VALUES (" +
        [
          str(a.id),
          str(w.date),
          num(w.tempMaxC),
          num(w.tempMinC),
          num(w.tempMeanC),
          num(w.precipitationMm),
          num(w.precipitationHours),
          num(w.windMaxKmh),
          num(w.weatherCode),
          str(w.sunrise),
          str(w.sunset),
          str(w.fetchedAt),
        ].join(", ") +
        ");"
    );
  }
}

lines.push("");

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, lines.join("\n"));

const size = (fs.statSync(outFile).size / 1024 / 1024).toFixed(2);
console.log(`wrote ${path.relative(root, outFile)} — ${activities.length} activities, ${size} MB`);
console.log(`下一步：wrangler d1 execute track-db --remote --file=${path.relative(root, outFile)}`);

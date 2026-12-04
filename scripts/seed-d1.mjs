/**
 * 把 data/seed.json 转成 D1 可执行的 SQL：
 *
 *   node scripts/seed-d1.mjs                       # 输出 data/seed.sql
 *   wrangler d1 execute track-db --local  --file=data/seed.sql
 *   wrangler d1 execute track-db --remote --file=data/seed.sql
 *
 * 幂等：全部用 INSERT OR REPLACE，重复执行不会产生重复行。
 *
 * 注意：这里写的是「0010 之后」的表结构 —— 大字段 route_json / overview_json
 * 已经删掉，几何改成 outline / cells / splits 这些预计算列，全量点在 R2
 * （points_key）。所以执行顺序是：迁移 0009 → 0010 → 0011 → 本脚本。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seed = JSON.parse(fs.readFileSync(path.join(root, "data", "seed.json"), "utf8"));
const activities = seed.activities ?? [];

const outFile = process.argv[2] || path.join(root, "data", "seed.sql");

const str = (v) => (v === null || v === undefined || v === "" ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
/** preview / outline / cells 是 NOT NULL，空轨迹要写空串而不是 NULL */
const strRaw = (v) => `'${String(v ?? "").replace(/'/g, "''")}'`;
const num = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? "NULL" : Number(v));

const columns = [
  "id",
  "slug",
  "title",
  "sport",
  "started_at",
  "ended_at",
  "location",
  "distance_km",
  "duration_sec",
  "elapsed_sec",
  "elevation_gain_m",
  "descent_m",
  "max_altitude_m",
  "min_altitude_m",
  "avg_speed_kmh",
  "max_speed_kmh",
  "avg_hr",
  "max_hr",
  "avg_temp_c",
  "min_temp_c",
  "max_temp_c",
  "avg_cadence",
  "max_cadence",
  "avg_power",
  "max_power",
  "gpx_creator",
  "gpx_name",
  "gpx_type",
  "calories",
  "source",
  "notes",
  // 0011 新增：单条活动的评论开关。seed.json 里没有这一列时按默认 1（开启）写，
  // 显式带上它，重放 seed 后不必依赖 ALTER TABLE 的 DEFAULT 是否还在。
  "comments_enabled",
  "bounds_json",
  "preview",
  "region_json",
  "route_group",
  "point_count",
  "start_lat",
  "start_lon",
  "route_sig_json",
  "hr_zones_json",
  "splits_json",
  "outline",
  "cells",
  "points_key",
];

function valuesOf(a) {
  const points = a.route?.points ?? [];
  const bounds = a.route?.bounds ?? null;
  const first = points[0];
  return [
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
    num(a.commentsEnabled === false ? 0 : 1),
    str(JSON.stringify(bounds)),
    strRaw(a.route?.preview ?? ""),
    str(JSON.stringify(a.region ?? null)),
    str(a.routeGroup ?? null),
    num(a.pointCount ?? points.length),
    num(a.startLat ?? first?.[0]),
    num(a.startLon ?? first?.[1]),
    str(JSON.stringify(a.routeSig ?? [])),
    str(JSON.stringify(a.hrZones ?? [])),
    str(JSON.stringify(a.splits ?? null)),
    strRaw(a.outline ?? ""),
    strRaw(a.cells ?? ""),
    str(a.pointsKey ?? null),
  ];
}

const lines = [`-- generated ${new Date().toISOString()} · ${activities.length} activities`];

for (const a of activities) {
  lines.push(
    `INSERT OR REPLACE INTO activities (${columns.join(", ")}) VALUES (${valuesOf(a).join(", ")});`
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
console.log(
  `下一步：node node_modules/wrangler/bin/wrangler.js d1 execute track-db --remote --file=${path.relative(root, outFile)}`
);

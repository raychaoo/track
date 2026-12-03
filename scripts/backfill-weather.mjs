/**
 * 天气回填：Open-Meteo Historical（ERA5）+ 近 5 天走 forecast past_days。
 *
 *   node scripts/backfill-weather.mjs                  # 写回 data/seed.json
 *   node scripts/backfill-weather.mjs --sql data/weather.sql   # 顺便导出 D1 SQL
 *   node scripts/backfill-weather.mjs --refresh        # 已有天气也重刷
 *
 * 幂等：同一天 + 同一格坐标只请求一次，重复执行只补缺失。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = path.join(root, "data", "seed.json");

const args = process.argv.slice(2);
const refresh = args.includes("--refresh");
const dryRun = args.includes("--dry-run");
const sqlIndex = args.indexOf("--sql");
const sqlOut = sqlIndex >= 0 ? args[sqlIndex + 1] : null;

const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
const activities = seed.activities ?? [];
if (!activities.length) {
  console.error("data/seed.json 里没有 activities");
  process.exit(1);
}

const pending = refresh ? activities : activities.filter((a) => !a.weather);
console.log(
  `${activities.length} 条活动，${pending.length} 条待回填${refresh ? "（强制重刷）" : ""}`
);
if (!pending.length) process.exit(0);

/** 取轨迹中点作为取数坐标；同一天同一格坐标合并成一次请求 */
function midpoint(points) {
  const mid = points[Math.floor(points.length / 2)] ?? points[0];
  return [Number(mid[0].toFixed(2)), Number(mid[1].toFixed(2))];
}

const today = new Date().toISOString().slice(0, 10);
const recentCutoff = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);

const groups = new Map();
const noTrack = [];
for (const act of pending) {
  // 动感单车等室内活动没有坐标，天气无从谈起，直接跳过
  if (!Array.isArray(act.route?.points) || !act.route.points.length) {
    noTrack.push(act.id);
    continue;
  }
  const date = act.startedAt.slice(0, 10);
  const [lat, lon] = midpoint(act.route.points);
  const key = `${date}|${lat}|${lon}`;
  if (!groups.has(key)) groups.set(key, { date, lat, lon, ids: [] });
  groups.get(key).ids.push(act.id);
}
if (noTrack.length) console.log(`跳过 ${noTrack.length} 条无轨迹活动（室内/无 GPS）`);

console.log(`合并成 ${groups.size} 次请求`);

const DAILY =
  "temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum," +
  "precipitation_hours,wind_speed_10m_max,weather_code,sunrise,sunset";

async function fetchWeather({ date, lat, lon }, attempt = 1) {
  const recent = date >= recentCutoff;
  const base = recent
    ? "https://api.open-meteo.com/v1/forecast"
    : "https://archive-api.open-meteo.com/v1/archive";
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    daily: DAILY,
    timezone: "Asia/Shanghai",
  });
  if (recent) {
    params.set("start_date", date);
    params.set("end_date", date);
  } else {
    params.set("start_date", date);
    params.set("end_date", date);
  }

  try {
    const res = await fetch(`${base}?${params}`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const d = json.daily;
    if (!d || !d.time?.length) throw new Error("empty daily payload");
    const hour = (v) => (v ? String(v).slice(11, 16) : null);
    return {
      date,
      tempMaxC: d.temperature_2m_max?.[0] ?? null,
      tempMinC: d.temperature_2m_min?.[0] ?? null,
      tempMeanC: d.temperature_2m_mean?.[0] ?? null,
      precipitationMm: d.precipitation_sum?.[0] ?? null,
      precipitationHours: d.precipitation_hours?.[0] ?? null,
      windMaxKmh: d.wind_speed_10m_max?.[0] ?? null,
      weatherCode: d.weather_code?.[0] ?? null,
      sunrise: hour(d.sunrise?.[0]),
      sunset: hour(d.sunset?.[0]),
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    if (attempt < 3) {
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      return fetchWeather({ date, lat, lon }, attempt + 1);
    }
    console.warn(`  失败 ${date} @${lat},${lon} → ${err.message}`);
    return null;
  }
}

const results = new Map();
let done = 0;

for (const group of groups.values()) {
  if (dryRun) {
    console.log(`  [dry] ${group.date} @${group.lat},${group.lon} → ${group.ids.length} 条`);
    continue;
  }
  const weather = await fetchWeather(group);
  done += 1;
  if (weather) {
    for (const id of group.ids) results.set(id, weather);
  }
  if (done % 10 === 0) console.log(`  已请求 ${done}/${groups.size}`);
  await new Promise((r) => setTimeout(r, 220)); // 温和限速
}

if (dryRun) process.exit(0);

for (const act of activities) {
  const weather = results.get(act.id);
  if (weather) act.weather = { activityId: act.id, ...weather };
}

seed.weatherBackfilledAt = new Date().toISOString();
fs.writeFileSync(seedPath, JSON.stringify(seed));

const filled = activities.filter((a) => a.weather).length;
console.log(`写回 data/seed.json：${filled}/${activities.length} 条已有天气`);

if (sqlOut) {
  const esc = (v) => (v === null || v === undefined ? "NULL" : Number(v));
  const str = (v) => (v ? `'${String(v).replace(/'/g, "''")}'` : "NULL");
  const lines = [
    "-- 由 scripts/backfill-weather.mjs 生成",
    "BEGIN;",
    ...activities
      .filter((a) => a.weather)
      .map(
        (a) =>
          `INSERT OR REPLACE INTO activity_weather (activity_id, date, temp_max_c, temp_min_c, temp_mean_c, precipitation_mm, precipitation_hours, wind_max_kmh, weather_code, sunrise, sunset, fetched_at) VALUES (` +
          [
            `'${a.id}'`,
            `'${a.weather.date}'`,
            esc(a.weather.tempMaxC),
            esc(a.weather.tempMinC),
            esc(a.weather.tempMeanC),
            esc(a.weather.precipitationMm),
            esc(a.weather.precipitationHours),
            esc(a.weather.windMaxKmh),
            esc(a.weather.weatherCode),
            str(a.weather.sunrise),
            str(a.weather.sunset),
            `'${a.weather.fetchedAt}'`,
          ].join(", ") +
          ");"
      ),
    "COMMIT;",
    "",
  ];
  fs.writeFileSync(path.join(root, sqlOut), lines.join("\n"));
  console.log(`导出 SQL：${sqlOut}`);
}

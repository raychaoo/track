/**
 * Strava → track 全量导入流水线。
 *
 *   node scripts/strava-import.mjs --stage index     # 活动索引（含标题/说明/距离/爬升/均速）
 *   node scripts/strava-import.mjs --stage streams   # 每条活动的官方流数据（逐点，权威）
 *   node scripts/strava-import.mjs --stage pages     # 详情页：照片 / 设备 / 补充统计
 *   node scripts/strava-import.mjs --stage build     # 归一化成 data/strava-activities.json
 *   node scripts/strava-import.mjs --stage all       # 依次跑完
 *
 * 设计要点：
 * 1. 统计口径直接采信 Strava —— distance / moving_time / elev_gain 来自索引接口，
 *    max_speed 来自 velocity_smooth 流，avg_hr 来自 heartrate 流。不拿 GPX 反推。
 * 2. 每个阶段都有缓存，中断后重跑只补缺的部分（--force 可强制重抓）。
 * 3. 凭证来自 .strava-session.json，只在本进程内使用，不打印。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://www.strava.com";
const RAW = path.join(root, ".strava-raw");
const STREAMS = path.join(RAW, "streams");
const PAGES = path.join(RAW, "pages");
const OUT_JSON = path.join(root, "data", "strava-activities.json");

const ATHLETE_ID = "154712934";

/**
 * 只要骑行和健走。
 * - Ride  → cycling（含动感单车：有运动时间但无距离/无 GPS）
 * - Walk  → hiking（Strava 的"健走"归到徒步）
 * 其余 Workout / Swim / WeightTraining / Hike 一律不进站。
 */
const KEPT_TYPES = new Set(["Ride", "Walk"]);
const STREAM_TYPES = [
  "latlng",
  "distance",
  "altitude",
  "heartrate",
  "velocity_smooth",
  "grade_smooth",
  "time",
  "moving",
  "cadence",
  "watts",
  "temp",
];

const args = process.argv.slice(2);
const stage = (args[args.indexOf("--stage") + 1] ?? "all").toLowerCase();
const force = args.includes("--force");

// ---------------------------------------------------------------- session

function loadSession() {
  const file = path.join(root, ".strava-session.json");
  if (!fs.existsSync(file)) fail("缺少 .strava-session.json");
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

const session = loadSession();

function headersFor(accept = "application/json, text/plain, */*", extra = {}) {
  return {
    cookie: session.cookie,
    "user-agent": session.userAgent,
    accept,
    "accept-language": "zh-CN,zh;q=0.9",
    "x-requested-with": "XMLHttpRequest",
    referer: `${BASE}/dashboard`,
    ...extra,
  };
}

function fail(msg) {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(urlPath) {
  const maxAttempts = 10;
  let lastErr = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const res = await fetch(BASE + urlPath, { headers: headersFor() });
      if (res.status === 429) {
        // Strava 的限流窗口通常按分钟回滚，指数退避 + 尊重 Retry-After
        const retryAfter = Number(res.headers.get("retry-after"));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : Math.min(120_000, 15_000 * 2 ** attempt);
        console.log(`  ⏳ 429 限流，等待 ${Math.round(waitMs / 1000)}s …`);
        await sleep(waitMs);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (text.trimStart().startsWith("<")) throw new Error("返回 HTML（会话可能失效）");
      return JSON.parse(text);
    } catch (err) {
      lastErr = err;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr ?? new Error("重试耗尽");
}

async function getText(urlPath) {
  const maxAttempts = 10;
  let lastErr = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const res = await fetch(BASE + urlPath, { headers: headersFor("text/html,*/*") });
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get("retry-after"));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : Math.min(120_000, 15_000 * 2 ** attempt);
        console.log(`  ⏳ 429 限流，等待 ${Math.round(waitMs / 1000)}s …`);
        await sleep(waitMs);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (/<title>\s*Log In\s*\|\s*Strava/i.test(text)) throw new Error("被踢回登录页");
      return text;
    } catch (err) {
      lastErr = err;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr ?? new Error("重试耗尽");
}

function ensure(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------- stage: index

async function stageIndex() {
  const file = path.join(RAW, "index.json");
  if (!force && fs.existsSync(file)) {
    const cached = readJson(file);
    console.log(`索引已存在（${cached.length} 条），跳过。--force 可重抓。`);
    return cached;
  }
  ensure(RAW);
  const nowSec = Math.round(Date.now() / 1000);
  console.log("拉取活动索引…");
  const data = await getJson(
    `/frontend/athletes/${ATHLETE_ID}/training/log/entries?start_timestamp_utc=${nowSec}&num_weeks=200`
  );
  const activities = (data.entries ?? []).flatMap((e) => e.entry?.activities ?? []);
  // 去重（同一活动可能跨周边界出现）
  const seen = new Map();
  for (const a of activities) seen.set(String(a.id), a);
  const list = [...seen.values()].sort((x, y) => y.start_date - x.start_date);
  fs.writeFileSync(file, JSON.stringify(list, null, 2));
  console.log(`✓ ${list.length} 条活动 → ${path.relative(root, file)}`);
  return list;
}

// ---------------------------------------------------------------- stage: streams

async function stageStreams(index) {
  ensure(STREAMS);
  const query = STREAM_TYPES.map((t) => `stream_types[]=${t}`).join("&");
  const todo = index.filter((a) => force || !fs.existsSync(path.join(STREAMS, `${a.id}.json`)));
  console.log(`流数据：${index.length - todo.length} 已缓存，需抓 ${todo.length} 条`);

  let ok = 0;
  const failed = [];
  const concurrency = 1;
  let cursor = 0;

  async function worker() {
    while (cursor < todo.length) {
      const a = todo[cursor++];
      try {
        const data = await getJson(`/activities/${a.id}/streams?${query}`);
        fs.writeFileSync(path.join(STREAMS, `${a.id}.json`), JSON.stringify(data));
        ok += 1;
        if (ok % 10 === 0) console.log(`  ${ok}/${todo.length} …`);
      } catch (err) {
        failed.push(`${a.id}: ${err.message}`);
        console.log(`  ✗ ${a.id} ${err.message}`);
      }
      await sleep(1300);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));
  console.log(`✓ 流数据完成 ${ok}/${todo.length}`);
  if (failed.length) console.log("失败：\n  " + failed.join("\n  "));
}

// ---------------------------------------------------------------- stage: pages

/** 解析 data-react-props 里的 HTML 实体转义 JSON */
function decodeReactProps(raw) {
  const html = raw
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
  try {
    return JSON.parse(html);
  } catch {
    return null;
  }
}

/**
 * 照片实际藏在 MediaThumbnailList 的 data-react-props 里（不是 <img> 标签）。
 * media_type: 1 = 图片，2 = 视频；视频按要求不入库。
 */
function extractMedia(html, activityId) {
  const seen = new Set();
  const photos = [];
  let viewableCount = null;

  const re = /data-react-class='MediaThumbnailList'\s+data-react-props='([^']+)'/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const props = decodeReactProps(m[1]);
    if (!props) continue;
    if (typeof props.viewableCount === "number") viewableCount = props.viewableCount;
    for (const item of props.items ?? []) {
      if (item.media_type && item.media_type !== 1) continue; // 跳过视频
      const key = item.photo_id ?? String(item.id);
      if (seen.has(key)) continue;
      seen.add(key);
      photos.push({
        mediaId: String(item.id),
        photoId: item.photo_id ?? null,
        src: item.large ?? item.thumbnail ?? null,
        thumb: item.thumbnail ?? item.large ?? null,
        width: item.dimensions?.large?.width ?? null,
        height: item.dimensions?.large?.height ?? null,
        caption: item.caption_escaped ?? null,
        lat: item.lat ?? null,
        lng: item.lng ?? null,
        activityId,
      });
    }
  }
  return { photos, viewableCount };
}

function parsePageStats(html) {
  const strip = (h) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const out = {};

  const inline = html.match(/<ul class=['"]inline-stats[^'"]*['"]>([\s\S]*?)<\/ul>/);
  if (inline) {
    const re = /<li>\s*<strong>([\s\S]*?)<\/strong>\s*<div class=['"]label['"]>([\s\S]*?)<\/div>/g;
    let m;
    while ((m = re.exec(inline[1])) !== null) out[strip(m[2])] = strip(m[1]);
  }
  const rowRe =
    /<div class=['"]spans5['"]>\s*([\s\S]*?)\s*<\/div>\s*<div class=['"]spans3['"]>\s*<strong>([\s\S]*?)<\/strong>/g;
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const label = strip(m[1]);
    if (label && !(label in out)) out[label] = strip(m[2]);
  }
  return out;
}

function pickNum(stats, labels) {
  for (const label of labels) {
    const value = stats[label];
    if (typeof value === "string") {
      const found = value.replace(/,/g, "").match(/-?[\d.]+/);
      if (found) {
        const n = Number(found[0]);
        if (Number.isFinite(n)) return n;
      }
    }
  }
  return null;
}

/** 从活动详情页提取照片候选与设备名。 */
function extractPage(html, activityId) {
  const photos = [];
  const idx = html.indexOf("activity-photos-container");
  const segment = idx >= 0 ? html.slice(idx, html.indexOf("private-note-container", idx) + 1) : "";
  const imgRe = /<img[^>]+src="([^"]+)"[^>]*>/gi;
  let m;
  while ((m = imgRe.exec(segment)) !== null) {
    const src = m[1];
    // 过滤订阅推广图 / svg 图标
    if (/d3nn82uaxijpm6\.cloudfront\.net/.test(src)) continue;
    if (/\.svg(\?|$)/i.test(src)) continue;
    if (!/dgalywyr863hv|cloudfront|amazonaws|fbcdn/i.test(src)) continue;
    photos.push(src);
  }
  // 页面里 data-react-props 可能带原始尺寸信息
  const sizeRe = /"(?:width|height)":(\d+)/g;
  const sizes = [...segment.matchAll(sizeRe)].map((x) => Number(x[1])).filter((n) => n > 0);

  const deviceMatch = html.match(/device-section[\s\S]{0,400}?<span[^>]*>([^<]{2,60})<\/span>/);
  const raw = parsePageStats(html);
  const media = extractMedia(html, activityId);
  // 老式页面会直接把 <img> 塞进 container，保留作为兜底
  for (const src of photos) {
    if (media.photos.some((p) => p.src === src)) continue;
    media.photos.push({
      mediaId: `img-${media.photos.length}`,
      photoId: null,
      src,
      thumb: src,
      width: null,
      height: null,
      caption: null,
      lat: null,
      lng: null,
      activityId,
    });
  }

  const stats = {
    elevation: pickNum(raw, ["海拔", "Elevation"]),
    calories: pickNum(raw, ["卡路里", "Calories"]),
    steps: pickNum(raw, ["步数", "Steps"]),
    avgHr: pickNum(raw, ["平均心率", "Avg HR", "Average Heart Rate"]),
    maxHr: pickNum(raw, ["最大心率", "Max HR", "Max Heart Rate"]),
    maxSpeed: pickNum(raw, ["最大速度", "Max Speed"]),
    cadence: pickNum(raw, ["踏频", "Cadence", "Average Cadence"]),
    raw,
  };
  return {
    activityId,
    photos: media.photos,
    viewableCount: media.viewableCount,
    sizes: sizes.slice(0, 40),
    device: deviceMatch?.[1]?.trim() ?? null,
    stats,
  };
}

async function stagePages(index) {
  ensure(PAGES);
  const todo = index.filter((a) => force || !fs.existsSync(path.join(PAGES, `${a.id}.json`)));
  console.log(`详情页：${index.length - todo.length} 已缓存，需抓 ${todo.length} 条`);

  let withPhotos = 0;
  for (let i = 0; i < todo.length; i += 1) {
    const a = todo[i];
    try {
      const html = await getText(`/activities/${a.id}`);
      const info = extractPage(html, String(a.id));
      if (info.photos.length) {
        withPhotos += 1;
        console.log(`  ★ ${a.id} ${a.name} 发现 ${info.photos.length} 张照片`);
      }
      fs.writeFileSync(path.join(PAGES, `${a.id}.json`), JSON.stringify(info));
    } catch (err) {
      console.log(`  ✗ ${a.id} ${err.message}`);
    }
    if ((i + 1) % 20 === 0) console.log(`  ${i + 1}/${todo.length} …`);
    await sleep(350);
  }
  console.log(`✓ 详情页完成，含照片活动 ${withPhotos} 条`);
}

// ---------------------------------------------------------------- stage: photos

const PHOTOS_DIR = path.join(root, "data", "photos");

async function stagePhotos(index) {
  ensure(PHOTOS_DIR);
  let total = 0;
  let saved = 0;
  const got = [];

  for (const a of index) {
    const page = readJson(path.join(PAGES, `${a.id}.json`));
    const photos = page?.photos ?? [];
    if (!photos.length) continue;

    for (const p of photos) {
      total += 1;
      const dir = path.join(PHOTOS_DIR, String(a.id));
      ensure(dir);
      const file = path.join(dir, `${p.mediaId}.jpg`);
      if (!force && fs.existsSync(file)) {
        saved += 1;
        continue;
      }
      if (!p.src) continue;
      try {
        const res = await fetch(p.src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        fs.writeFileSync(file, buf);
        saved += 1;
        got.push(`${a.id}/${p.mediaId}`);
        console.log(`  ✓ ${a.id} ${p.mediaId} ${(buf.length / 1024).toFixed(0)} KB`);
      } catch (err) {
        console.log(`  ✗ ${a.id}/${p.mediaId} ${err.message}`);
      }
      await sleep(400);
    }
  }
  console.log(`✓ 照片 ${saved}/${total} 张`);
  if (got.length) console.log(`  新增 ${got.length} 张`);
}

// ---------------------------------------------------------------- stage: gpx

const GPX_DIR = path.join(root, "data", "gpx");

/**
 * 极简 GPX 解析：只取 trkpt 的经纬度 / 海拔 / 时间 / 心率 / 踏频。
 * Strava 导出的 GPX 把心率放在 gpxtpx 扩展里。
 */
function parseGpxTrack(xml) {
  const pointRe = /<trkpt\b[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi;
  const raw = [];
  let m;
  while ((m = pointRe.exec(xml)) !== null) {
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const block = m[3] ?? "";
    const pick = (re) => {
      const hit = block.match(re);
      return hit ? Number(hit[1]) : null;
    };
    raw.push({
      lat,
      lon,
      ele: pick(/<ele>([-\d.]+)<\/ele>/i),
      time: block.match(/<time>([^<]+)<\/time>/i)?.[1] ?? null,
      hr: pick(/<gpxtpx:hr>([-\d.]+)<\/gpxtpx:hr>/i) ?? pick(/<(?:ns3:)?hr>([-\d.]+)<\/(?:ns3:)?hr>/i),
      cad: pick(/<gpxtpx:cad>([-\d.]+)<\/gpxtpx:cad>/i) ?? pick(/<(?:ns3:)?cad>([-\d.]+)<\/(?:ns3:)?cad>/i),
    });
  }
  if (!raw.length) return [];

  const toRad = (d) => (d * Math.PI) / 180;
  const haversineKm = (a, b) => {
    const R = 6371;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  };

  const t0 = raw.find((p) => p.time) ? Date.parse(raw.find((p) => p.time).time) : Number.NaN;
  const points = [];
  let km = 0;
  for (let i = 0; i < raw.length; i += 1) {
    if (i > 0) km += haversineKm(raw[i - 1], raw[i]);
    const t = raw[i].time ? Date.parse(raw[i].time) : Number.NaN;
    const sec = Number.isFinite(t0) && Number.isFinite(t) ? Math.max(0, Math.round((t - t0) / 1000)) : null;
    points.push([
      Math.round(raw[i].lat * 1e5) / 1e5,
      Math.round(raw[i].lon * 1e5) / 1e5,
      raw[i].ele === null ? null : Math.round(raw[i].ele),
      raw[i].hr && raw[i].hr > 0 ? Math.round(raw[i].hr) : null,
      Math.round(km * 1000) / 1000,
      sec,
    ]);
  }
  return points;
}

/** 没有 streams 的活动用官方 GPX 兜底；export_gpx 不在 streams 的限流桶里，但仍要放慢节奏。 */
const GPX_DELAY_MS = (() => {
  const i = args.indexOf("--delay");
  const v = i >= 0 ? Number(args[i + 1]) : NaN;
  return Number.isFinite(v) && v > 0 ? v * 1000 : 20_000; // 默认 20 秒一条，保守防限流
})();

async function stageGpx(index) {
  ensure(GPX_DIR);
  const todo = index.filter((a) => {
    const id = String(a.id);
    const hasStreams = fs.existsSync(path.join(STREAMS, `${id}.json`));
    const hasGpx = fs.existsSync(path.join(GPX_DIR, `strava-${id}.gpx`));
    return !hasStreams && (force || !hasGpx);
  });
  console.log(`GPX 兜底：需抓 ${todo.length} 条`);

  let ok = 0;
  for (let i = 0; i < todo.length; i += 1) {
    const a = todo[i];
    try {
      const res = await fetch(`${BASE}/activities/${a.id}/export_gpx`, {
        headers: headersFor("*/*"),
        redirect: "follow",
      });
      if (res.status === 429) {
        console.log("  ⏳ 429，等 90s");
        await sleep(90_000);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.includes("<gpx")) throw new Error("不是 GPX");
      fs.writeFileSync(path.join(GPX_DIR, `strava-${a.id}.gpx`), text);
      ok += 1;
      console.log(`  ✓ ${a.id} ${(text.length / 1024).toFixed(0)} KB`);
    } catch (err) {
      console.log(`  ✗ ${a.id} ${err.message}`);
    }
    await sleep(GPX_DELAY_MS);
  }
  console.log(`✓ GPX ${ok}/${todo.length}`);
}

// ---------------------------------------------------------------- stage: build

const SPORT_MAP = {
  Ride: "cycling",
  EBikeRide: "cycling",
  VirtualRide: "cycling",
  GravelRide: "cycling",
  MountainBikeRide: "cycling",
  Walk: "hiking",
  Hike: "hiking",
};

/**
 * 按累计距离抽稀，并保证序列化后不超过 maxBytes。
 * D1 的单条 SQL 语句有长度上限，route_json 必须留足余量。
 */
function decimate(points, { maxPoints = 12000, minMeters = 15, maxBytes = 78000 } = {}) {
  if (points.length <= 2) return points;
  const totalMeters = (points.at(-1)[4] ?? 0) * 1000;

  const pick = (step) => {
    const out = [points[0]];
    let lastKm = points[0][4] ?? 0;
    for (let i = 1; i < points.length - 1; i += 1) {
      const km = points[i][4];
      if (km === null) continue;
      if ((km - lastKm) * 1000 >= step) {
        out.push(points[i]);
        lastKm = km;
      }
    }
    out.push(points.at(-1));
    return out;
  };

  let step = Math.max(minMeters, Math.ceil(totalMeters / Math.max(2, maxPoints)));
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const out = pick(step);
    if (out.length <= 2) return out;
    if (JSON.stringify(out).length <= maxBytes) return out;
    step = Math.ceil(step * 1.6);
  }
  return pick(step);
}

function previewPath(points) {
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

function timestampToIso(epochSec, utcOffsetSec) {
  const local = new Date((epochSec + utcOffsetSec) * 1000);
  const p = (n) => String(n).padStart(2, "0");
  const sign = utcOffsetSec < 0 ? "-" : "+";
  const abs = Math.abs(utcOffsetSec);
  const off = `${sign}${p(Math.floor(abs / 3600))}:${p(Math.floor((abs % 3600) / 60))}`;
  return (
    `${local.getUTCFullYear()}-${p(local.getUTCMonth() + 1)}-${p(local.getUTCDate())}` +
    `T${p(local.getUTCHours())}:${p(local.getUTCMinutes())}:${p(local.getUTCSeconds())}${off}`
  );
}

function stats(values, predicate = () => true) {
  const nums = values.filter((v) => typeof v === "number" && Number.isFinite(v) && predicate(v));
  if (!nums.length) return { avg: null, min: null, max: null, count: 0 };
  const sum = nums.reduce((a, b) => a + b, 0);
  return {
    avg: sum / nums.length,
    min: Math.min(...nums),
    max: Math.max(...nums),
    count: nums.length,
  };
}

const round = (v, d = 1) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

function buildActivity(a, streams, page) {
  const latlng = streams.latlng ?? [];
  const distance = streams.distance ?? [];
  const altitude = streams.altitude ?? [];
  const hr = streams.heartrate ?? [];
  const velocity = streams.velocity_smooth ?? [];
  const time = streams.time ?? [];
  const moving = streams.moving ?? [];
  const cadence = streams.cadence ?? [];
  const watts = streams.watts ?? [];
  const temp = streams.temp ?? [];
  const grade = streams.grade_smooth ?? [];

  const hasGps = latlng.length > 0;
  if (!hasGps && !distance.length && !time.length) return null;

  const points = hasGps
    ? latlng.map((ll, i) => {
    const p = [
      Math.round(ll[0] * 1e5) / 1e5,
      Math.round(ll[1] * 1e5) / 1e5,
      typeof altitude[i] === "number" ? Math.round(altitude[i]) : null,
      typeof hr[i] === "number" && hr[i] > 0 ? Math.round(hr[i]) : null,
      typeof distance[i] === "number" ? Math.round(distance[i] / 10) / 100 : null,
      typeof time[i] === "number" ? Math.round(time[i]) : null,
    ];
    const c = typeof cadence[i] === "number" ? Math.round(cadence[i]) : null;
    const w = typeof watts[i] === "number" ? Math.round(watts[i]) : null;
    const t = typeof temp[i] === "number" ? Math.round(temp[i] * 10) / 10 : null;
    if (w !== null || c !== null || t !== null) {
      p.push(w);
      if (c !== null || t !== null) {
        p.push(c);
        if (t !== null) p.push(t);
      }
    }
    return p;
    })
    : [];

  // route_json 和 preview 会被拼进同一条 INSERT，两者合计要留在 D1 的语句上限内
  let budget = 78000;
  let kept = hasGps ? decimate(points, { maxBytes: budget }) : [];
  let preview = previewPath(kept);
  for (let guard = 0; guard < 8; guard += 1) {
    const total = JSON.stringify(kept).length + preview.length;
    if (total <= 86000 || kept.length <= 8) break;
    budget = Math.floor(budget * 0.65);
    kept = decimate(points, { maxBytes: budget });
    preview = previewPath(kept);
  }
  const bounds = kept.length
    ? {
        minLat: Math.min(...kept.map((p) => p[0])),
        minLon: Math.min(...kept.map((p) => p[1])),
        maxLat: Math.max(...kept.map((p) => p[0])),
        maxLon: Math.max(...kept.map((p) => p[1])),
      }
    : null;

  // —— 距离：以活动记录为准。Strava 页面显示的是设备上报距离，
  // 与 GPS 流累加值可能不同（徒步时手表计步 vs GPS 常差 2~3%）。
  const distanceKm =
    typeof a.distance === "number" && a.distance > 0
      ? a.distance / 1000
      : typeof distance.at(-1) === "number"
        ? distance.at(-1) / 1000
        : 0;
  const durationSec = a.moving_time;
  const elapsedSec = a.elapsed_time;
  const elev = stats(altitude);
  const hrStats = stats(hr, (v) => v > 0);
  const movingHrStats = moving.some((m) => m) ? stats(hr.filter((_, i) => moving[i]), (v) => v > 0) : hrStats;
  const speedStats = stats(velocity, (v) => v >= 0);
  const cadStats = stats(cadence, (v) => v > 0);
  const wattStats = stats(watts, (v) => v > 0);
  const tempStats = stats(temp);
  const gradeAbsMax = grade.length ? Math.max(...grade.map((g) => Math.abs(g))) : null;

  const startedAt = timestampToIso(a.start_date, a.utc_offset);
  const endedAt =
    typeof time.at(-1) === "number" ? timestampToIso(a.start_date + time.at(-1), a.utc_offset) : null;

  const destination = (() => {
    const loc = streams.location ?? null;
    return loc;
  })();

  return {
    id: String(a.id),
    slug: `strava-${a.id}`,
    title: a.name ?? "未命名活动",
    sport: SPORT_MAP[a.type] ?? "other",
    stravaType: a.type ?? null,
    startedAt,
    endedAt,
    location: destination,
    description: a.description ?? null,
    distanceKm: round(distanceKm, 3),
    durationSec,
    elapsedSec,
    elevationGainM:
      page?.stats?.elevation ??
      (typeof a.elev_gain === "number" ? Math.round(a.elev_gain) : null),
    descentM: null,
    maxAltitudeM: elev.max === null ? null : Math.round(elev.max),
    minAltitudeM: elev.min === null ? null : Math.round(elev.min),
    avgSpeedKmh: durationSec > 0 ? round((distanceKm / durationSec) * 3600, 2) : null,
    maxSpeedKmh: speedStats.max === null ? null : round(speedStats.max * 3.6, 1),
    avgHr: movingHrStats.avg === null ? null : Math.round(movingHrStats.avg),
    maxHr: hrStats.max === null ? null : Math.round(hrStats.max),
    avgCadence: cadStats.avg === null ? null : Math.round(cadStats.avg),
    maxCadence: cadStats.max === null ? null : Math.round(cadStats.max),
    avgPower: wattStats.avg === null ? null : Math.round(wattStats.avg),
    maxPower: wattStats.max === null ? null : Math.round(wattStats.max),
    avgTempC: tempStats.avg === null ? null : round(tempStats.avg, 1),
    minTempC: tempStats.min === null ? null : round(tempStats.min, 1),
    maxTempC: tempStats.max === null ? null : round(tempStats.max, 1),
    maxGradePct: gradeAbsMax === null ? null : round(gradeAbsMax, 1),
    calories: page?.stats?.calories ?? null,
    source: streams.__fromGpx ? "Strava · GPX 兜底" : "Strava",
    notes: null,
    strava: {
      id: String(a.id),
      type: a.type,
      movingTime: a.moving_time,
      elapsedTime: a.elapsed_time,
      elevGain: a.elev_gain,
      avgSpeedMps: a.speed,
      averageWatts: a.avg_watts ?? null,
      device: page?.device ?? null,
      metricsSource: streams.__fromGpx ? "gpx" : "streams",
    },
    route: {
      points: kept,
      bounds,
      preview,
      pointCount: points.length,
      hasGps,
    },
    photos: (page?.photos ?? []).map((p, i) => ({ ...p, sort: i })),
  };
}

/** 把解析出的 GPX 点包装成 streams 形状，让 buildActivity 复用同一套逻辑。 */
function streamsFromGpx(points) {
  const latlng = points.map((p) => [p[0], p[1]]);
  const distance = points.map((p) => (p[4] === null ? null : p[4] * 1000));
  const altitude = points.map((p) => p[2]);
  const heartrate = points.map((p) => p[3]);
  const time = points.map((p) => p[5]);
  const velocity_smooth = [];
  const grade_smooth = [];
  const n = points.length;

  // 逐段速度 → ±2 点均值平滑 → 取最大值（实测平均偏差 4.4%，见 lib/gpx/parse.ts 注释）
  const segSpeeds = [];
  for (let i = 1; i < n; i += 1) {
    const dt = (time[i] ?? 0) - (time[i - 1] ?? 0);
    const dd = (distance[i] ?? 0) - (distance[i - 1] ?? 0);
    segSpeeds.push(dt > 0 && dd >= 0 ? dd / dt : 0);
  }
  for (let i = 0; i < segSpeeds.length; i += 1) {
    const from = Math.max(0, i - 2);
    const to = Math.min(segSpeeds.length - 1, i + 2);
    let sum = 0;
    for (let j = from; j <= to; j += 1) sum += segSpeeds[j];
    velocity_smooth.push(sum / (to - from + 1));
  }
  // 坡度仍用 ±3 点窗口的位移差，避免噪声放大
  for (let i = 0; i < n; i += 1) {
    const a = Math.max(0, i - 3);
    const b = Math.min(n - 1, i + 3);
    const dd = (distance[b] ?? 0) - (distance[a] ?? 0);
    const de = (altitude[b] ?? 0) - (altitude[a] ?? 0);
    grade_smooth.push(dd > 1 ? (de / dd) * 100 : 0);
  }
  return { latlng, distance, altitude, heartrate, time, velocity_smooth, grade_smooth, moving: [], __fromGpx: true };
}

function stageBuild(index) {
  ensure(path.join(root, "data"));
  const out = [];
  const skipped = [];

  for (const a of index) {
    const id = String(a.id);
    let streams = readJson(path.join(STREAMS, `${id}.json`));
    if (!streams) {
      // streams 桶限流时，用官方导出的 GPX 兜底（轨迹与心率可靠，
      // 最大速度/坡度由 GPX 平滑推算，等 streams 恢复后重建会更准）
      const gpxFile = path.join(GPX_DIR, `strava-${id}.gpx`);
      if (fs.existsSync(gpxFile)) {
        const gpxPoints = parseGpxTrack(fs.readFileSync(gpxFile, "utf8"));
        if (gpxPoints.length) streams = streamsFromGpx(gpxPoints);
      }
    }
    if (!streams) {
      skipped.push(`${id} 无流数据且无 GPX`);
      continue;
    }
    const page = readJson(path.join(PAGES, `${id}.json`));
    const built = buildActivity(a, streams, page);
    if (!built) {
      skipped.push(`${id} 无轨迹点`);
      continue;
    }
    out.push(built);
  }

  out.sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1));
  const payload = {
    generatedAt: new Date().toISOString(),
    source: "Strava 全量导入（官方流数据）",
    athleteId: ATHLETE_ID,
    activities: out,
  };
  fs.writeFileSync(OUT_JSON, JSON.stringify(payload));

  const totalPoints = out.reduce((s, a) => s + a.route.points.length, 0);
  const totalKm = out.reduce((s, a) => s + a.distanceKm, 0);
  console.log(`\n✓ 写出 ${path.relative(root, OUT_JSON)}`);
  console.log(`  活动 ${out.length} 条｜轨迹点 ${totalPoints}｜总里程 ${totalKm.toFixed(1)} km`);
  console.log(`  体积 ${(fs.statSync(OUT_JSON).size / 1024 / 1024).toFixed(1)} MB`);
  const bySport = {};
  for (const a of out) bySport[a.sport] = (bySport[a.sport] ?? 0) + 1;
  console.log(`  分布 ${JSON.stringify(bySport)}`);
  console.log(`  范围 ${out.at(-1)?.startedAt} → ${out[0]?.startedAt}`);
  const photoCount = out.reduce((s, a) => s + a.photos.length, 0);
  console.log(`  照片 ${photoCount} 张（${out.filter((a) => a.photos.length).length} 条活动带图）`);
  if (skipped.length) console.log(`  跳过 ${skipped.length}：\n    ${skipped.join("\n    ")}`);
}

// ---------------------------------------------------------------- main

const all = await stageIndex();
const index = all.filter((a) => KEPT_TYPES.has(a.type));
const dropped = all.filter((a) => !KEPT_TYPES.has(a.type));
console.log(`类型过滤：保留 ${index.length} 条（Ride + Walk），排除 ${dropped.length} 条`);
if (dropped.length) {
  const byType = {};
  for (const a of dropped) byType[a.type] = (byType[a.type] ?? 0) + 1;
  console.log(`  排除明细 ${JSON.stringify(byType)}`);
}

if (stage === "streams" || stage === "all") await stageStreams(index);
if (stage === "pages" || stage === "all") await stagePages(index);
if (stage === "photos" || stage === "all") await stagePhotos(index);
if (stage === "gpx" || stage === "all") await stageGpx(index);
if (stage === "build" || stage === "all") stageBuild(index);

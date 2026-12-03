/**
 * 等待限流恢复并补齐缺失的流数据。
 *
 *   node scripts/strava-wait-streams.mjs [--interval 10] [--max-hours 3]
 *
 * 策略：每轮先探一条，429 就整轮睡 interval 分钟；一旦通了就按 1.5s 节奏
 * 串行补抓，再次遇到 429 立即停下等下一轮。全部齐了就退出。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAW = path.join(root, ".strava-raw");
const STREAMS = path.join(RAW, "streams");
const PAGES = path.join(RAW, "pages");

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : fallback;
};
const intervalMin = argOf("interval", 10);
// 每条请求之间的间隔（秒）：Strava 对 streams 限流很紧，默认 60 秒一条
const perRequestSec = argOf("delay", 60);
const maxHours = argOf("max-hours", 3);

const session = JSON.parse(fs.readFileSync(path.join(root, ".strava-session.json"), "utf8"));
const H = {
  cookie: session.cookie,
  "user-agent": session.userAgent,
  accept: "application/json, text/plain, */*",
  "accept-language": "zh-CN,zh;q=0.9",
  "x-requested-with": "XMLHttpRequest",
};

const KEPT = new Set(["Ride", "Walk"]);
const TYPES = [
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
const query = TYPES.map((t) => `stream_types[]=${t}`).join("&");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const index = JSON.parse(fs.readFileSync(path.join(RAW, "index.json"), "utf8")).filter((a) =>
  KEPT.has(a.type)
);

function missing() {
  return index.filter((a) => !fs.existsSync(path.join(STREAMS, `${a.id}.json`)));
}

async function fetchOne(id) {
  const res = await fetch(`https://www.strava.com/activities/${id}/streams?${query}`, { headers: H });
  if (res.status === 429) return "rate-limited";
  if (!res.ok) return `http-${res.status}`;
  const text = await res.text();
  if (text.trimStart().startsWith("<")) return "html";
  fs.writeFileSync(path.join(STREAMS, `${id}.json`), text);
  return "ok";
}

const startedAt = Date.now();
const deadline = startedAt + maxHours * 3600_000;

console.log(`起始缺失 ${missing().length} 条｜每条间隔 ${perRequestSec}s｜限流重试间隔 ${intervalMin} 分钟｜最长 ${maxHours} 小时`);

while (Date.now() < deadline) {
  const todo = missing();
  if (!todo.length) {
    console.log("✓ 流数据已齐全");
    process.exit(0);
  }

  const probe = await fetchOne(todo[0].id);
  if (probe === "rate-limited") {
    console.log(`⏳ ${new Date().toLocaleTimeString("zh-CN")} 仍限流（剩 ${todo.length} 条），${intervalMin} 分钟后再试`);
    await sleep(intervalMin * 60_000);
    continue;
  }
  if (probe !== "ok") {
    console.log(`  探测失败 ${probe}，稍后重试`);
    await sleep(60_000);
    continue;
  }

  console.log(`▶ 恢复，开始补抓（剩 ${todo.length - 1} 条）`);
  let stop = false;
  for (const a of todo.slice(1)) {
    const r = await fetchOne(a.id);
    if (r === "rate-limited") {
      console.log("  又限流了，进入等待");
      stop = true;
      break;
    }
    if (r !== "ok") console.log(`  ✗ ${a.id} ${r}`);
    await sleep(perRequestSec * 1000);
  }
  if (!stop) console.log("  本轮完成");
}

const left = missing().length;
console.log(left ? `⚠ 超时，还剩 ${left} 条未抓` : "✓ 流数据已齐全");
process.exit(left ? 2 : 0);

/**
 * 用浏览器会话 cookie 从 strava.com 抓取自己的页面 / GPX。
 *
 *   node scripts/strava-fetch.mjs --check                 # 验证 cookie 是否有效
 *   node scripts/strava-fetch.mjs --page dashboard        # 存 .strava-raw/dashboard.html
 *   node scripts/strava-fetch.mjs --page athlete          # 存 .strava-raw/athlete.html
 *   node scripts/strava-fetch.mjs --url "/athletes/123/activities?page=1"
 *   node scripts/strava-fetch.mjs --gpx 12345678901       # 存 data/gpx/strava-12345678901.gpx
 *   node scripts/strava-fetch.mjs --gpx-file data/ids.txt # 批量，每行一个 activity id
 *
 * 凭证来源（优先级从高到低）：
 *   1. 环境变量 STRAVA_COOKIE / STRAVA_UA
 *   2. 仓库根目录的 .strava-session.json  { "cookie": "...", "userAgent": "..." }
 *
 * 说明：cookie 只在本进程内用于发请求，不会被打印、也不会写进任何输出文件。
 * 该脚本只做 GET，不调用任何写接口。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://www.strava.com";
const RAW_DIR = path.join(root, ".strava-raw");
const GPX_DIR = path.join(root, "data", "gpx");

/** 你的 athlete id；用于 --page athlete 和后续的列表抓取。 */
const ATHLETE_ID = "154712934";

// ---------------------------------------------------------------- credentials

function loadSession() {
  const envCookie = process.env.STRAVA_COOKIE?.trim();
  if (envCookie) {
    return { cookie: envCookie, userAgent: process.env.STRAVA_UA?.trim() || null };
  }
  const file = path.join(root, ".strava-session.json");
  if (!fs.existsSync(file)) {
    fail(
      "缺少凭证。请在仓库根目录创建 .strava-session.json：\n" +
        '  { "cookie": "_strava4_session=...", "userAgent": "Mozilla/5.0 ..." }\n' +
        "或者设置环境变量 STRAVA_COOKIE（可选 STRAVA_UA）。"
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    fail(`.strava-session.json 不是合法 JSON：${err.message}`);
  }
  const cookie = String(parsed.cookie ?? "").trim();
  if (!cookie) fail(".strava-session.json 里 cookie 为空。");
  return { cookie, userAgent: parsed.userAgent ? String(parsed.userAgent) : null };
}

// ---------------------------------------------------------------- http

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function headersFor(session, extra = {}) {
  return {
    cookie: session.cookie,
    // 没有 UA 时给个像浏览器的默认值，降低被 Cloudflare 拦的概率
    "user-agent":
      session.userAgent ||
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
    "cache-control": "no-cache",
    pragma: "no-cache",
    ...extra,
  };
}

async function get(session, urlPath, extraHeaders = {}, redirect = "follow") {
  const url = urlPath.startsWith("http") ? urlPath : BASE + urlPath;
  const res = await fetch(url, {
    method: "GET",
    headers: headersFor(session, extraHeaders),
    redirect,
  });
  return res;
}

/** 判断响应是不是"被踢回登录页"。跟随重定向后看最终 URL。 */
function looksLoggedOut(res, bodyText) {
  if (res.url && /\/login(\?|$)/.test(new URL(res.url).pathname)) return `最终落到 ${res.url}`;
  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get("location") || "";
    if (loc.includes("/login")) return `302 → ${loc}`;
  }
  if (res.status === 401 || res.status === 403) return `HTTP ${res.status}`;
  if (!bodyText) return null;
  if (/<title>\s*Log In\s*\|\s*Strava/i.test(bodyText)) return "返回了登录页（title 命中）";
  if (/<h1[^>]*>\s*Log In\s*<\/h1>/i.test(bodyText) && !/dashboard/i.test(bodyText)) {
    return "返回了登录页（h1 命中）";
  }
  return null;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// ---------------------------------------------------------------- actions

async function check(session) {
  console.log("验证 cookie…");
  const targets = ["/dashboard?num_entries=10", `/athletes/${ATHLETE_ID}`];
  let ok = 0;
  for (const t of targets) {
    const res = await get(session, t);
    const text = await res.text();
    const out = looksLoggedOut(res, text);
    if (out) {
      console.log(`  ✗ ${t}  ${res.status} — ${out}`);
    } else {
      ok += 1;
      console.log(`  ✓ ${t}  ${res.status}  ${(text.length / 1024).toFixed(0)} KB`);
    }
  }
  if (!ok) {
    fail(
      "cookie 无效或已过期。\n" +
        "常见原因：会话过期、出口 IP 变化、UA 与浏览器不一致。\n" +
        "请重新登录 strava.com 后复制 _strava4_session，并同时提供浏览器 UA。"
    );
  }
  console.log(`\n✓ ${ok}/${targets.length} 个页面可用。`);
}

async function savePage(session, urlPath, name) {
  ensureDir(RAW_DIR);
  const res = await get(session, urlPath);
  const text = await res.text();
  const out = looksLoggedOut(res, text);
  if (out) fail(`${urlPath} 未通过鉴权：${out}`);
  const file = path.join(RAW_DIR, `${name}.html`);
  fs.writeFileSync(file, text);
  console.log(`✓ ${urlPath} → ${path.relative(root, file)}  (${(text.length / 1024).toFixed(0)} KB)`);
  return file;
}

/** 从响应体里识别真实格式，必要时解包。返回 { kind, buffer }。 */
function unwrapPayload(buf, contentType) {
  const ct = (contentType || "").toLowerCase();
  // ZIP：本地文件头 PK\x03\x04
  if (buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b) return { kind: "zip", buffer: buf };
  // gzip：1f 8b
  if (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) return { kind: "gzip", buffer: buf };
  if (ct.includes("gpx") || ct.includes("xml") || ct.includes("octet-stream")) {
    return { kind: "gpx", buffer: buf };
  }
  const head = buf.subarray(0, 200).toString("utf8").trimStart();
  if (head.startsWith("<?xml") || head.startsWith("<gpx")) return { kind: "gpx", buffer: buf };
  if (head.startsWith("<")) return { kind: "html", buffer: buf };
  return { kind: "unknown", buffer: buf };
}

async function saveGpx(session, activityId) {
  ensureDir(GPX_DIR);
  const urlPath = `/activities/${activityId}/export_gpx`;
  const res = await get(session, urlPath, { accept: "*/*" });
  const buf = Buffer.from(await res.arrayBuffer());

  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get("location") || "";
    throw new Error(`HTTP ${res.status} → ${loc}`);
  }
  if (res.status !== 200) {
    throw new Error(`HTTP ${res.status} ${(buf.subarray(0, 120).toString("utf8") || "").trim()}`);
  }

  const { kind, buffer } = unwrapPayload(buf, res.headers.get("content-type"));
  if (kind === "html") throw new Error("返回了 HTML（很可能被踢回登录页）");

  let gpxText = null;
  if (kind === "gpx") {
    gpxText = buffer.toString("utf8");
  } else if (kind === "zip") {
    // 交回给上层：先落 zip，稍后解包（避免在这里引入解压依赖）
    const zipPath = path.join(GPX_DIR, `strava-${activityId}.zip`);
    fs.writeFileSync(zipPath, buffer);
    console.log(`  ~ ${activityId} 返回 ZIP，已存 ${path.relative(root, zipPath)}`);
    return { id: activityId, file: zipPath, kind: "zip" };
  } else if (kind === "gzip") {
    const { gunzipSync } = await import("node:zlib");
    gpxText = gunzipSync(buffer).toString("utf8");
  } else {
    throw new Error(`无法识别的响应格式（${buffer.length} 字节）`);
  }

  if (!gpxText.includes("<gpx")) throw new Error("内容里没有 <gpx> 标签");
  const file = path.join(GPX_DIR, `strava-${activityId}.gpx`);
  fs.writeFileSync(file, gpxText);
  const pts = (gpxText.match(/<trkpt\b/g) || []).length;
  console.log(`✓ ${activityId}  ${(gpxText.length / 1024).toFixed(0)} KB  ${pts} 个轨迹点  → ${path.relative(root, file)}`);
  return { id: activityId, file, kind: "gpx", points: pts };
}

// ---------------------------------------------------------------- cli

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        out[key] = next;
        i += 1;
      } else {
        out[key] = true;
      }
    } else {
      out._.push(a);
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.check && !args.page && !args.url && !args.gpx && !args["gpx-file"]) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0].replace("/**", ""));
  process.exit(0);
}

const session = loadSession();

try {
  if (args.check) await check(session);

  if (args.page) {
    const name = String(args.page);
    const map = {
      dashboard: `/dashboard?num_entries=10`,
      athlete: `/athletes/${ATHLETE_ID}`,
    };
    const target = map[name] ?? (name.startsWith("/") ? name : fail(`未知页面：${name}`));
    await savePage(session, target, name.replace(/[^\w-]+/g, "_"));
  }

  if (args.url && args.url !== true) {
    const name = String(args.out || `url-${stamp()}`);
    await savePage(session, String(args.url), name.replace(/[^\w-]+/g, "_"));
  }

  if (args.gpx && args.gpx !== true) {
    await saveGpx(session, String(args.gpx));
  }

  if (args["gpx-file"] && args["gpx-file"] !== true) {
    const listFile = path.resolve(root, String(args["gpx-file"]));
    const ids = fs
      .readFileSync(listFile, "utf8")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s));
    console.log(`批量抓取 ${ids.length} 条 GPX…`);
    let ok = 0;
    const failed = [];
    for (const id of ids) {
      try {
        await saveGpx(session, id);
        ok += 1;
      } catch (err) {
        failed.push(`${id}: ${err.message}`);
        console.log(`  ✗ ${id}  ${err.message}`);
      }
      // 串行 + 小延迟，避免触发限流
      await new Promise((r) => setTimeout(r, 800));
    }
    console.log(`\n完成：${ok}/${ids.length} 成功`);
    if (failed.length) {
      console.log("失败列表：");
      for (const f of failed) console.log(`  ${f}`);
      process.exitCode = 2;
    }
  }
} catch (err) {
  fail(err.message);
}

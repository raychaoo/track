/**
 * 把 data/china-cities.json 压成 gzip 后上传到 R2（城市边界数据只存这一份）。
 *
 *   node scripts/upload-geo.mjs --local      # 本地 miniflare R2（.wrangler/state）
 *   node scripts/upload-geo.mjs --remote     # 线上桶（改了边界数据后跑一次）
 *
 * 对象 key：geo/china-cities.json.gz（content-type: application/json，content-encoding: gzip）
 * 读取方：lib/geo/cities.ts（Worker 走 binding，浏览器走 /api/geo/cities）。
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "data", "china-cities.json");
const CACHE_DIR = path.join(ROOT, "data", ".cache");
const WRANGLER = path.join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");
const BUCKET = "track-photos";
const KEY = "geo/china-cities.json.gz";

const args = process.argv.slice(2);
const local = args.includes("--local");
const remote = args.includes("--remote");
if (local === remote) {
  console.error("请指定 --local 或 --remote 之一");
  process.exit(1);
}

if (!fs.existsSync(SOURCE)) {
  console.error(`没有找到源数据：${path.relative(ROOT, SOURCE)}`);
  process.exit(1);
}

const raw = fs.readFileSync(SOURCE);
const gz = zlib.gzipSync(raw, { level: 9 });

fs.mkdirSync(CACHE_DIR, { recursive: true });
const target = path.join(CACHE_DIR, "china-cities.json.gz");
fs.writeFileSync(target, gz);

console.log(
  `源数据 ${(raw.length / 1024).toFixed(0)}KB → gzip ${(gz.length / 1024).toFixed(0)}KB，上传到 ${BUCKET}/${KEY}（${local ? "local" : "remote"}）…`
);

const child = spawn(
  process.execPath,
  [
    WRANGLER,
    "r2",
    "object",
    "put",
    `${BUCKET}/${KEY}`,
    `--file=${target}`,
    "--content-type=application/json",
    "--content-encoding=gzip",
    "--cache-control=public, max-age=3600",
    local ? "--local" : "--remote",
  ],
  { cwd: ROOT, stdio: "inherit" }
);

child.on("close", (code) => process.exit(code ?? 1));

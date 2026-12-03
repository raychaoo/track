/**
 * 把 data/points/*.json.gz 上传到 R2（dedicated：全量点对象）。
 *
 *   node scripts/upload-points.mjs --local      # 本地 miniflare R2（.wrangler/state）
 *   node scripts/upload-points.mjs --remote     # 线上桶（部署前跑一次）
 *
 * 复用 wrangler 的认证与桶配置，不额外引入 SDK。
 * 幂等：同一个 key 重复上传会覆盖，内容由重建脚本决定。
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const POINTS_DIR = path.join(ROOT, "data", "points");
const WRANGLER = path.join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");
const BUCKET = "track-photos";
const CONCURRENCY = 3;

const args = process.argv.slice(2);
const local = args.includes("--local");
const remote = args.includes("--remote");
if (local === remote) {
  console.error("请指定 --local 或 --remote 之一");
  process.exit(1);
}

const files = fs.existsSync(POINTS_DIR)
  ? fs.readdirSync(POINTS_DIR).filter((name) => name.endsWith(".json.gz"))
  : [];
if (!files.length) {
  console.error(`没有找到点文件：${path.relative(ROOT, POINTS_DIR)}/*.json.gz`);
  process.exit(1);
}

function put(file) {
  const slug = file.replace(/\.json\.gz$/, "");
  const key = `${BUCKET}/points/${slug}/points.json.gz`;
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        WRANGLER,
        "r2",
        "object",
        "put",
        key,
        `--file=${path.join(POINTS_DIR, file)}`,
        "--content-type=application/json",
        local ? "--local" : "--remote",
      ],
      { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] }
    );
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ slug, ok: code === 0, output }));
  });
}

let cursor = 0;
let done = 0;
const failed = [];

async function worker() {
  while (cursor < files.length) {
    const file = files[cursor++];
    const result = await put(file);
    done += 1;
    if (!result.ok) {
      failed.push(result.slug);
      console.error(`✗ ${result.slug}: ${result.output.trim().split("\n").slice(-3).join(" | ")}`);
    } else if (done % 10 === 0 || done === files.length) {
      console.log(`  ${done}/${files.length} …`);
    }
  }
}

console.log(`上传 ${files.length} 个点对象到 ${BUCKET}（${local ? "local" : "remote"}）…`);
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(failed.length ? `完成，失败 ${failed.length} 个：${failed.join(", ")}` : "全部上传成功");
process.exit(failed.length ? 1 : 0);

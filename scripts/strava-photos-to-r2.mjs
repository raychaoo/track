/**
 * 把 data/photos 里的活动照片上传到 R2（默认本地 miniflare 桶，--remote 传线上）。
 *
 *   node scripts/strava-photos-to-r2.mjs            # 本地 R2（wrangler r2 ... --local）
 *   node scripts/strava-photos-to-r2.mjs --remote   # 线上桶 track-photos
 *
 * key 与 data/seed.json 里 photo.key 完全一致，D1 的 activity_photos 行由 seed-d1.mjs 生成。
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const remote = process.argv.includes("--remote");
const BUCKET = "track-photos";
const WRANGLER = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");

const seed = JSON.parse(fs.readFileSync(path.join(root, "data", "seed.json"), "utf8"));
const targets = [];

for (const activity of seed.activities ?? []) {
  for (const photo of activity.photos ?? []) {
    const mediaId = String(photo.id).replace(/^sp-/, "");
    const file = path.join(root, "data", "photos", String(activity.id), `${mediaId}.jpg`);
    if (!fs.existsSync(file)) continue;
    targets.push({ key: photo.key, file, activityId: activity.id });
  }
}

console.log(`待上传 ${targets.length} 张 → ${BUCKET}（${remote ? "线上" : "本地"}）`);
if (!targets.length) process.exit(0);

let ok = 0;
const failed = [];
for (const [i, t] of targets.entries()) {
  const args = [
    WRANGLER,
    "r2",
    "object",
    "put",
    `${BUCKET}/${t.key}`,
    `--file=${t.file}`,
    "--content-type=image/jpeg",
  ];
  args.push(remote ? "--remote" : "--local");

  const res = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8" });
  if (res.status === 0) {
    ok += 1;
  } else {
    failed.push(`${t.key}: ${(res.stderr ?? res.stdout ?? "").trim().split("\n").slice(-2).join(" ")}`);
  }
  if ((i + 1) % 5 === 0) console.log(`  ${i + 1}/${targets.length} …`);
}

console.log(`✓ 上传完成 ${ok}/${targets.length}`);
if (failed.length) {
  console.log("失败：");
  for (const f of failed) console.log(`  ${f}`);
  process.exitCode = 2;
}

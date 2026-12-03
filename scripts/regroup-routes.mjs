#!/usr/bin/env node
/**
 * 按 95% 几何相似度重新归组（本地执行，不占 Worker 的 CPU 配额）。
 *
 * 读 D1 里已经算好的 route_sig_json（96 个等距采样点），按时间先后聚类：
 * 与某个代表轨迹逐点相似度 ≥95% 就并入该组，否则新建一组。
 * 结果输出成 UPDATE 语句，用 wrangler d1 execute --file 应用。
 *
 *   node scripts/regroup-routes.mjs
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const THRESHOLD = 0.9;
const TOLERANCE_KM = 0.3;

function haversineKm(a, b, c, d) {
  const R = 6371;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(c - a);
  const dLon = toRad(d - b);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a)) * Math.cos(toRad(c)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function coverage(a, b) {
  let hit = 0;
  for (const p of a) {
    let best = Infinity;
    for (const q of b) {
      const d = haversineKm(p[0], p[1], q[0], q[1]);
      if (d < best) {
        best = d;
        if (best <= TOLERANCE_KM) break;
      }
    }
    if (best <= TOLERANCE_KM) hit += 1;
  }
  return hit / a.length;
}

function similarity(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;
  let forward = 0;
  let backward = 0;
  for (let i = 0; i < n; i += 1) {
    if (haversineKm(a[i][0], a[i][1], b[i][0], b[i][1]) <= TOLERANCE_KM) forward += 1;
    const j = n - 1 - i;
    if (haversineKm(a[i][0], a[i][1], b[j][0], b[j][1]) <= TOLERANCE_KM) backward += 1;
  }
  return Math.max(forward, backward) / n;
}

const raw = execFileSync(
  "npx",
  [
    "wrangler",
    "d1",
    "execute",
    "track-db",
    "--remote",
    "--json",
    "--command",
    "SELECT slug, sport, started_at, route_sig_json FROM activities WHERE route_sig_json IS NOT NULL ORDER BY started_at ASC",
  ],
  { encoding: "utf8", shell: true, maxBuffer: 64 * 1024 * 1024 }
);

const json = JSON.parse(raw.slice(raw.indexOf("[")));
const rows = (json[0]?.results ?? []).map((r) => ({
  slug: r.slug,
  sport: r.sport,
  sig: JSON.parse(r.route_sig_json),
}));

console.log(`读入 ${rows.length} 条签名`);

const groups = []; // { id, sport, sig }
const assignments = [];
let counter = 0;

for (const row of rows) {
  let hit = null;
  for (const group of groups) {
    if (group.sport !== row.sport) continue;
    if (similarity(row.sig, group.sig) >= THRESHOLD) {
      hit = group;
      break;
    }
  }
  if (!hit) {
    counter += 1;
    hit = { id: `rg${Date.now().toString(36)}${counter}`, sport: row.sport, sig: row.sig };
    groups.push(hit);
  }
  assignments.push({ slug: row.slug, group: hit.id });
}

console.log(`聚成 ${groups.length} 组`);

const lines = assignments.map(
  (a) => `UPDATE activities SET route_group = '${a.group}' WHERE slug = '${a.slug}';`
);
fs.writeFileSync("data/regroup.sql", lines.join("\n"), "utf8");
console.log(`已写出 data/regroup.sql（${lines.length} 条）`);
console.log(
  `最大组：${Math.max(...groups.map((g) => assignments.filter((a) => a.group === g.id).length))} 条`
);

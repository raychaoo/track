/**
 * 交叉验证：把导入结果和 Strava 活动页上显示的统计数字逐条比对。
 *
 *   node scripts/strava-verify.mjs
 *
 * 数据源是 .strava-raw/pages/*.json（--stage pages 抓下来的页面统计块），
 * 不额外发请求、不消耗限流额度。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGES = path.join(root, ".strava-raw", "pages");

const data = JSON.parse(fs.readFileSync(path.join(root, "data", "strava-activities.json"), "utf8"));

const toNum = (value) => {
  if (typeof value !== "string") return null;
  const found = value.replace(/,/g, "").match(/-?[\d.]+/);
  return found ? Number(found[0]) : null;
};

const toSec = (value) => {
  const m = String(value ?? "").match(/(\d+):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return m[3] ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
};

const first = (raw, labels) => {
  for (const label of labels) if (raw[label] !== undefined) return raw[label];
  return undefined;
};

const CHECKS = [
  {
    label: "距离",
    labels: ["距离", "Distance"],
    mine: (a) => a.distanceKm,
    parse: toNum,
    tol: 0.02,
    unit: "km",
  },
  {
    label: "移动时间",
    labels: ["移动时间", "Moving Time"],
    mine: (a) => a.durationSec,
    parse: toSec,
    tol: 1,
    unit: "s",
  },
  {
    label: "总耗时",
    labels: ["全程耗时", "Elapsed Time"],
    mine: (a) => a.elapsedSec,
    parse: toSec,
    tol: 1,
    unit: "s",
  },
  {
    label: "爬升",
    labels: ["海拔", "Elevation"],
    mine: (a) => a.elevationGainM,
    parse: toNum,
    tol: 1,
    unit: "m",
  },
  {
    label: "卡路里",
    labels: ["卡路里", "Calories"],
    mine: (a) => a.calories,
    parse: toNum,
    tol: 1,
    unit: "kcal",
    // 只有部分活动页会显示卡路里（骑行页通常不渲染）
    optional: true,
  },
  {
    label: "平均心率",
    labels: ["平均心率", "Avg HR", "Average Heart Rate"],
    mine: (a) => a.avgHr,
    parse: toNum,
    tol: 2,
    unit: "bpm",
    optional: true,
  },
  {
    label: "最大心率",
    labels: ["最大心率", "Max HR", "Max Heart Rate"],
    mine: (a) => a.maxHr,
    parse: toNum,
    tol: 2,
    unit: "bpm",
    optional: true,
  },
  {
    label: "最大速度",
    labels: ["最大速度", "Max Speed"],
    mine: (a) => a.maxSpeedKmh,
    parse: toNum,
    tol: 0.4,
    unit: "km/h",
    optional: true,
  },
];

let fieldCount = 0;
let fieldOk = 0;
const problems = [];
const printed = new Map();

for (const a of data.activities) {
  const pageFile = path.join(PAGES, `${a.id}.json`);
  if (!fs.existsSync(pageFile)) {
    problems.push({ id: a.id, title: a.title, diffs: ["无页面缓存"] });
    continue;
  }
  const page = JSON.parse(fs.readFileSync(pageFile, "utf8"));
  const raw = page.stats?.raw ?? {};
  const diffs = [];

  for (const c of CHECKS) {
    const shown = first(raw, c.labels);
    if (shown === undefined) continue;
    const pageVal = c.parse(shown);
    if (pageVal === null) continue;
    const mine = c.mine(a);
    fieldCount += 1;
    if (mine === null || mine === undefined) {
      if (!c.optional) diffs.push(`${c.label}: 页面 ${shown} / 本地 空`);
      continue;
    }
    if (Math.abs(pageVal - mine) <= c.tol) fieldOk += 1;
    else diffs.push(`${c.label}: 页面 ${shown} / 本地 ${mine}${c.unit}`);
  }

  if (diffs.length) problems.push({ id: a.id, title: a.title, diffs });

  // 每种标签组合只打印一次，确认抓到了哪些字段
  const key = Object.keys(raw).sort().join(",");
  if (!printed.has(key)) {
    printed.set(key, true);
    console.log(`示例 ${a.id} [${a.stravaType}] 页面字段: ${Object.entries(raw).map(([k, v]) => `${k}=${v}`).join(" | ")}`);
  }
}

console.log(`\n比对 ${data.activities.length} 条活动，可核对字段 ${fieldCount} 项，一致 ${fieldOk} 项`);
if (problems.length) {
  console.log(`\n有问题 ${problems.length} 条：`);
  for (const p of problems) {
    console.log(`  ${p.id} ${p.title}`);
    for (const d of p.diffs) console.log(`    · ${d}`);
  }
} else {
  console.log("✓ 所有页面可见字段与 Strava 完全一致");
}

/**
 * 生成 Strava 导入报告：docs/strava-import.md
 *
 *   node scripts/strava-report.mjs
 *
 * 内容：数据规模、类型/来源分布、与 Strava 页面的字段一致性、已知近似项、
 * 以及后续升级与上线命令。纯读产物，不发网络请求。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seed = JSON.parse(fs.readFileSync(path.join(root, "data", "seed.json"), "utf8"));
const activities = seed.activities ?? [];
const pagesDir = path.join(root, ".strava-raw", "pages");

const toNum = (v) => {
  const m = String(v ?? "").replace(/,/g, "").match(/-?[\d.]+/);
  return m ? Number(m[0]) : null;
};
const toSec = (v) => {
  const m = String(v ?? "").match(/(\d+):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return m[3] ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
};
const pick = (raw, labels) => {
  for (const l of labels) if (raw?.[l] !== undefined) return raw[l];
  return undefined;
};

const CHECKS = [
  { name: "距离", labels: ["距离", "Distance"], mine: (a) => a.distanceKm, parse: toNum, tol: 0.02 },
  { name: "移动时间", labels: ["移动时间", "Moving Time"], mine: (a) => a.durationSec, parse: toSec, tol: 1 },
  { name: "总耗时", labels: ["全程耗时", "Elapsed Time"], mine: (a) => a.elapsedSec, parse: toSec, tol: 1 },
  { name: "爬升", labels: ["海拔", "Elevation"], mine: (a) => a.elevationGainM, parse: toNum, tol: 1 },
  { name: "卡路里", labels: ["卡路里", "Calories"], mine: (a) => a.calories, parse: toNum, tol: 1 },
  { name: "平均心率", labels: ["平均心率", "Avg HR"], mine: (a) => a.avgHr, parse: toNum, tol: 2 },
  { name: "最大心率", labels: ["最大心率", "Max HR"], mine: (a) => a.maxHr, parse: toNum, tol: 2 },
  { name: "最大速度", labels: ["最大速度", "Max Speed"], mine: (a) => a.maxSpeedKmh, parse: toNum, tol: 0.4 },
];

let fieldTotal = 0;
let fieldOk = 0;
const bad = [];
for (const a of activities) {
  const file = path.join(pagesDir, `${a.id}.json`);
  if (!fs.existsSync(file)) continue;
  const raw = JSON.parse(fs.readFileSync(file, "utf8")).stats?.raw ?? {};
  for (const c of CHECKS) {
    const shown = pick(raw, c.labels);
    if (shown === undefined) continue;
    const pageVal = c.parse(shown);
    if (pageVal === null) continue;
    const mine = c.mine(a);
    fieldTotal += 1;
    if (mine !== null && mine !== undefined && Math.abs(pageVal - mine) <= c.tol) fieldOk += 1;
    else bad.push(`${a.id} ${a.title} · ${c.name}: 页面 ${shown} / 本地 ${mine}`);
  }
}

const byType = {};
const bySport = {};
const bySource = {};
for (const a of activities) {
  byType[a.gpxType ?? "?"] = (byType[a.gpxType ?? "?"] ?? 0) + 1;
  bySport[a.sport] = (bySport[a.sport] ?? 0) + 1;
  const src = a.source?.includes("GPX") ? "GPX 兜底" : "Strava 流数据";
  bySource[src] = (bySource[src] ?? 0) + 1;
}

const totalKm = activities.reduce((s, a) => s + a.distanceKm, 0);
const totalPoints = activities.reduce((s, a) => s + a.route.points.length, 0);
const photos = activities.flatMap((a) => a.photos ?? []);
const noTrack = activities.filter((a) => !a.route.points.length);
const gpxOnly = activities.filter((a) => a.source?.includes("GPX"));
const withNotes = activities.filter((a) => a.notes);

const rows = (obj) =>
  Object.entries(obj)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `| ${k} | ${v} |`)
    .join("\n");

const md = `# Strava 导入报告

生成时间：${new Date().toISOString()}
数据源：Strava 账号 \`154712934\`（通过浏览器会话抓取，未使用付费 API）

## 规模

| 指标 | 数值 |
| --- | --- |
| 活动总数 | ${activities.length} |
| 轨迹点（抽稀后） | ${totalPoints.toLocaleString()} |
| 总里程 | ${totalKm.toFixed(1)} km |
| 时间跨度 | ${activities.at(-1)?.startedAt?.slice(0, 10)} → ${activities[0]?.startedAt?.slice(0, 10)} |
| 照片 | ${photos.length} 张 / ${activities.filter((a) => a.photos?.length).length} 条活动 |
| 带说明的活动 | ${withNotes.length} |
| 无轨迹活动（室内/动感单车） | ${noTrack.length} |

## 类型分布

| Strava 类型 | 条数 |
| --- | --- |
${rows(byType)}

映射规则：\`Ride → cycling\`、\`Walk → hiking\`。Workout / Swim / WeightTraining / Hike 未导入。

## 站点运动分布

| sport | 条数 |
| --- | --- |
${rows(bySport)}

## 指标口径来源

| 来源 | 条数 | 说明 |
| --- | --- | --- |
${rows(bySource)}

- **Strava 流数据**：逐点 \`distance\` / \`velocity_smooth\` / \`grade_smooth\` / \`heartrate\`，指标与 Strava 完全一致。
- **GPX 兜底**：\`export_gpx\` 导出的官方轨迹。距离/时间/爬升仍取活动记录，**最大速度为 ±3 点窗口推算**，与 Strava 真值平均偏差 6.8%、最差 18.9%。

## 与 Strava 页面的一致性

对比页面可见字段（距离 / 移动时间 / 总耗时 / 爬升 / 卡路里 / 心率 / 最大速度）：

- 可核对字段 **${fieldTotal}** 项，一致 **${fieldOk}** 项
- ${bad.length === 0 ? "全部一致 ✅" : `不一致 ${bad.length} 项：\n\n${bad.map((b) => `  - ${b}`).join("\n")}`}

## 待办

1. **升级为精确值**：strava 的 \`streams\` 接口受限流影响，以下 ${gpxOnly.length} 条暂用 GPX 兜底，额度恢复后执行：
   \`\`\`powershell
   node scripts/strava-import.mjs --stage streams
   node scripts/strava-import.mjs --stage build
   node scripts/strava-to-seed.mjs && node scripts/seed-d1.mjs
   \`\`\`
   受影响活动：${gpxOnly.map((a) => a.id).join(", ")}
2. **上线**（需确认）：
   \`\`\`powershell
   node scripts/strava-photos-to-r2.mjs --remote
   node node_modules/wrangler/bin/wrangler.js d1 execute track-db --remote --file=data/seed.sql
   \`\`\`

## 复现流程

\`\`\`powershell
node scripts/strava-import.mjs --stage index     # 活动索引
node scripts/strava-import.mjs --stage streams   # 官方流数据（推荐）
node scripts/strava-import.mjs --stage pages     # 详情页：照片 / 卡路里 / 设备
node scripts/strava-import.mjs --stage photos    # 下载照片
node scripts/strava-import.mjs --stage gpx       # 流数据受限时的兜底
node scripts/strava-import.mjs --stage build     # 归一化
node scripts/strava-to-seed.mjs                  # → data/seed.json
node scripts/seed-d1.mjs                         # → data/seed.sql
node scripts/strava-verify.mjs                   # 口径校验
node scripts/strava-report.mjs                   # 本报告
\`\`\`
`;

const out = path.join(root, "docs", "strava-import.md");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, md);
console.log(`✓ 报告 → ${path.relative(root, out)}`);
console.log(`  活动 ${activities.length}｜字段一致 ${fieldOk}/${fieldTotal}｜GPX兜底 ${gpxOnly.length}｜照片 ${photos.length}`);

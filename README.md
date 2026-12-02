# Track

把骑行 / 徒步的 GPX 轨迹攒成一张可对比的训练数据面板：里程、爬升、速度、心率、探索网格，后续加天气上下文与分享长图。

线上形态：**Next.js 16 (App Router) + React 19**，部署到 **Cloudflare Workers**（OpenNext），数据在 **D1**，照片在 **R2**。

## 本地开发

```bash
npm install
npm run dev          # http://localhost:3100（若改端口：npx next dev -p 3100）
npm run typecheck
npm run build
```

本地默认读 `data/seed.json`（由 `scripts/build-seed.mjs` 从早期原型数据归一化而来），不需要 D1 也能跑。
让应用走 D1：`TRACK_DB=d1 npm run dev`（需要先 `wrangler d1 migrations apply track-db --local`）。

## 目录

```
app/                 路由（App Router）
  page.tsx           总览
  tracks/            全部轨迹 / 单条详情
components/
  ui/                shadcn/ui 原语（button / card / badge / select / toggle-group / skeleton）
  layout/            顶栏、导航、主题切换
  kpi/               主 KPI 深色面板
  overview/          总览页各区块
  tracks/            轨迹相关展示
lib/
  db/                数据访问：D1 adapter + 本地 seed adapter + 行→领域映射
  data/              纯计算：统计、指标、序列
  gpx/               GPX 解析与隐私裁剪（下一步）
  weather/           Open-Meteo 回填（下一步）
  auth/              站主身份校验（下一步）
migrations/          D1 schema（wrangler d1 migrations 用）
scripts/             数据/运维脚本（seed 生成、shadcn 同步、天气回填、D1 灌数）
data/seed.json       本地开发用的种子数据（提交进仓库）
docs/                架构、路线图、海报模板备忘等
```

## 约定

- 样式一律 **Tailwind 工具类 + shadcn/ui 组件**，不使用 CSS Modules；只有 keyframes 这类无法用工具类表达的东西写在 `app/globals.css`。
- 主题走 `html[data-theme="dark"]`，Tailwind 侧用 `dark:` 变体（已在 globals.css 里用 `@custom-variant` 桥接）。
- 设计 token 全部是 CSS 变量（`--background` / `--brand` / `--cycling` …），在 `app/globals.css` 的 `@theme inline` 里映射成 Tailwind 颜色。

# Track

把骑行 / 徒步的 GPX 轨迹攒成一张可对比的训练数据面板：里程、爬升、速度、心率、心率区间、探索网格、当日天气。

线上形态：**Next.js 16 (App Router) + React 19**，部署到 **Cloudflare Workers**（OpenNext），
元数据与派生几何在 **D1**，全量轨迹点 / 原始 GPX / 照片在 **R2**。

## 本地开发

```bash
npm install
npm run dev          # http://localhost:3100
npm run typecheck
npm run lint         # Biome lint
npm run format       # Biome 全量格式化
npm run build
```

本地默认读 `data/seed.json`，不需要 D1 也能跑。
让应用走 D1：`TRACK_DB=d1 npm run dev`（先 `wrangler d1 migrations apply track-db --local`）。

代码风格由 Biome 管（`biome.jsonc`）：缩进 2 空格、双引号、分号、行宽 100。`npm install` 会通过
husky 装上 `.husky/pre-commit`，提交时 lint-staged 自动格式化**暂存文件**；不想被钩子改就先
`npm run format` 再提交。钩子只格式化不 lint，全量 lint 用 `npm run lint`（存量诊断未清零）。

主理人登录（导入 GPX 用）：

```bash
ADMIN_TOKEN=dev-token SESSION_SECRET=随便一串32位 npm run dev
```

## 数据脚本

```bash
npm run weather        # Open-Meteo 回填天气（写回 seed.json）
npm run weather -- --sql data/weather.sql   # 顺便导出 D1 SQL

# 重建数据集：读 .strava-raw/streams（只读）→ 全量点 + 派生字段
node scripts/rebuild-dataset.mjs            # data/points/*.json.gz + data/seed.json
node scripts/seed-d1.mjs                    # data/seed.sql（幂等 INSERT OR REPLACE）
node scripts/upload-points.mjs --local      # 点对象进本地 miniflare R2
node node_modules/wrangler/bin/wrangler.js d1 execute track-db --local --file=data/seed.sql
```

> 红线：`.strava-raw/`、`data/gpx/`、`data/photos/` 是源数据，只读不改；
> 重建脚本只 `data/points/` 与 `data/seed.json`（前者已 gitignore，后者入库）。

## 路由

| 路径 | 说明 |
| --- | --- |
| `/` | 总览：KPI 面板、训练状态、年度对比、运动分布、个人纪录、活跃日历、轨迹足迹、活动记录 |
| `/insights` | 分析：EF 趋势、TRIMP 负荷、心率区间、地形分布、探索范围 |
| `/tracks` | 全部轨迹：地图总览 + 卡片网格 |
| `/tracks/[slug]` | 单条详情：地图、天气、数据、备注、giscus 评论、海报、GPX 导出（主理人） |
| `/import` | 主理人工作台：导入 + 批量导出 GPX（访客看到 403 暂无权限） |
| `/api/auth/login` | 口令换签名 cookie |
| `/api/auth/logout` | 清除口令（顶栏主理人菜单） |
| `/api/activities/preview` | 解析 GPX 返回预览（保留给脚本；导入页已在浏览器本地解析） |
| `/api/activities/import` | 确认导入：写 R2 点对象 + D1 一行 + 原始 GPX 留档（需要主理人身份） |
| `/api/tracks/[slug]/points` | 全量轨迹点（R2 流式转发，`immutable` 一年；访客也可读） |
| `/api/tracks/[slug]/gpx` | 原样导出该条 GPX（主理人，原文件走 R2 流式转发，缺失时按全量点重建） |
| `/api/tracks/[slug]/photos` | 主理人给已有活动补图（R2 / 本地） |
| `/api/photos/[id]` | 公开读取活动图片；主理人可 DELETE 删除 |

> 批量导出没有服务端接口：浏览器逐条取回 GPX 后在本地打包 zip，
> Worker 只做流式转发，不承担 CRC / 压缩的 CPU（免费套餐 10ms 限制）。

## 目录

```
app/                 路由（App Router）
components/
  ui/                shadcn/ui 原语
  layout/            顶栏、导航、主题切换
  kpi/               主 KPI 深色面板
  overview/          总览页各区块
  insights/          分析页各图表
  tracks/            轨迹展示 / 天气行
  map/               Leaflet 地图
  import/            登录与导入面板
  comments/          giscus
lib/
  db/                数据访问：D1 / 本地 seed / 行映射
  data/              纯计算：统计、指标、洞察
  gpx/               GPX 解析、分段、全量点（R2）、派生几何、原文件留档与重建
  geo/               省市反查、100m 探索网格、相似度
  map/               polyline 编解码、缩略图、抽稀、GCJ-02 纠偏、视野聚类
  zip/               store 模式 zip 打包（批量导出，零依赖）
  poster/            海报 Canvas 合成（深色 / 透明两套方案）
  weather/           WMO 天气码映射
  auth/              主理人 session
migrations/          D1 schema
scripts/             重建数据集 / 上传点对象 / D1 SQL / 天气 / shadcn 同步
data/seed.json       种子数据（入库；本地开发与 D1 种子共用）
data/points/         全量点对象（gitignore，由 rebuild-dataset 生成）
docs/                架构、路线图、海报备忘等
```

## 约定

- 样式一律 **Tailwind 工具类 + shadcn/ui**，不用 CSS Modules；只有 keyframes 写在 `app/globals.css`。
- 主题 `html[data-theme="dark"]`，Tailwind 侧用 `dark:` 变体（`@custom-variant` 桥接）。
- 设计 token 全是 CSS 变量（`--background` / `--brand` / `--cycling` …），在 `@theme inline` 里映射成 Tailwind 颜色。
- 站点公开只读，写入路径一律先过 `guardAdmin()`。

## 部署

线上地址：**https://track.raychaooo.com**（自定义域名），兜底 https://track.raychao11221.workers.dev。

- Worker 名 `track`，配置见 `wrangler.jsonc`：D1 `track-db`、R2 `track-photos`、`TRACK_DB=d1`、路由 `track.raychaooo.com`。
- 本地手动发布：`npm run cf:deploy`（构建 + 部署）。
- 自动发布：push 到 `main` 触发 `.github/workflows/deploy.yml`。仓库需配置两个 secrets：
  `CLOUDFLARE_API_TOKEN`（含 Workers Scripts:Edit / D1:Edit / Account Settings:Read）与 `CLOUDFLARE_ACCOUNT_ID`。
- 数据库：schema 用 `npx wrangler d1 migrations apply track-db --remote`；
  种子数据用 `node scripts/seed-d1.mjs` 生成 `data/seed.sql`，再
  `npx wrangler d1 execute track-db --remote --file=data/seed.sql`（**不要**在 SQL 里加 `BEGIN/COMMIT`，远端 D1 会拒绝）。
- 全量点对象：`node scripts/upload-points.mjs --remote`（68 个 gzip 对象，
  前缀 `points/<slug>/`，与 `data/seed.sql` 里的 `points_key` 对应）。
- 一次完整的线上重建顺序：迁移 `0009` → 迁移 `0010` → 上传点对象 → 导入 seed.sql → 部署 Worker。
  `0010` 会删掉 `route_json` / `overview_json`，所以必须在新代码部署前后紧跟着执行。
- 线上 secrets：`ADMIN_TOKEN`（`/import` 登录口令）、`SESSION_SECRET`（签名 cookie），用 `npx wrangler secret put <NAME>` 写入。
- `NEXT_PUBLIC_GISCUS_*` 在构建期内联，CI 里已在 workflow 的 `env` 中给出。
- 地图：`NEXT_PUBLIC_AMAP_KEY` / `NEXT_PUBLIC_AMAP_SECURITY_CODE`（Web端 JS API，构建期内联）。
  仓库 Variables 同名配置，workflow 里已注入；不配则自动回退到 Leaflet + 栅格瓦片。
  配了之后亮色用官方「月光银」、暗色用「幻影黑」主题，记得在高德控制台把
  `localhost` 与 `track.raychaooo.com` 加进 Key 的域名白名单。

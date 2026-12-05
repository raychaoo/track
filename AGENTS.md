# AGENTS.md

给 AI / 新同事的项目说明。动手前先读 **§1 红线** 和 **§2 CPU 约束** —— 这个项目有两条硬约束：
免费版 Workers 只有 **10ms CPU/请求**，以及 `data/` 下有一批**只读**的源数据。

## 1. 这是什么

个人骑行 / 徒步数据站：GPX（或 Strava 流数据）→ D1 存活动与预计算派生数据（几何编码后存列里，
全量点放 R2）→ Cloudflare Workers 上用 Next.js 渲染「总览 / 全部轨迹 / 训练分析 / 单条详情」。

线上 **https://track.raychaooo.com**（Worker 名 `track`）。技术栈：Next.js 16（App Router，RSC）·
React 19 · Tailwind 4 + shadcn/ui · TypeScript 5.9 · Cloudflare Workers（OpenNext）·
D1 `track-db` · R2 `track-photos`。页面全部 `force-dynamic`（都读 `searchParams`），整页靠
Workers Caching 在边缘兜；单人写、只读为主。

### 红线（不要碰）

| 路径 | 说明 |
| --- | --- |
| `.strava-raw/` | Strava 抓取的原始响应（index / streams / pages）。**只读**，任何脚本都不许删改 |
| `data/gpx/` | 导出的原始 GPX。**只读**，是重建数据的来源 |
| `data/photos/` | 活动原图。**只读** |
| `.strava-session.json` | 抓取凭证，绝不入库、绝不打印 |

- 重建 / 迁移 / 清理只能写 `data/points/`（gitignore）、`data/seed.json`、`data/*.sql`（gitignore）。
- 删除任何文件前先确认绝对路径；上面四类是用户明确划的红线，**用可以，删不行**。

## 2. CPU 约束（本项目最重要的设计约束）

免费版 Workers = **10ms CPU / 请求**、10 万请求/天、50 子请求/请求。超了直接 1102 / 503，
而且请求被杀后缓存也写不进去。

**请求路径上禁止**

- `JSON.parse` 大字段（历史教训：`overview_json` 82 行解析 **11.3ms**，直接顶穿配额）
- 服务端做几何运算：抽稀、`describeRoute`（369 个多边形反查 40–80ms）、polyline 编解码、网格去重
- 服务端解析 GPX / 解压全量点（唯一例外：兼容用的批量导入接口，主理人手动触发）
- 对全部活动做 O(n) 重计算，或 `SELECT *`（只取需要的列，见 `lib/db/d1.ts`）

**正确做法**

- 派生数据**导入时在浏览器算好**（`lib/gpx/derive.ts` 的 `deriveGeometry()`），服务端只校验形状与值域：
  `region_json` · `outline`（polyline）· `cells`（base64 Int32）· `preview` · `splits_json` ·
  `hr_zones_json` · `route_sig_json`。新增派生字段请沿用这个模式
- 详情页点集走 `GET /api/tracks/[slug]/points`（R2 流式 + `DecompressionStream`），浏览器渲染
- 重活（zip 打包、海报合成、缩略图重画）一律放浏览器
- 新的缓存策略要能解释「为什么不会多打一次 Worker」：`waitUntil` 里的 CPU 同样计费。
  regional cache 就这么被否掉的（见 `open-next.config.ts` 注释）

**实测基线**（本机 V8，82 条活动）：列表投影行映射 0.06ms、探索统计 1.5ms、单条详情行映射 0.013ms；
改造前 `overview_json` 是 11.3ms。改动涉及渲染路径时用 `wrangler tail --format pretty` 看 `cpuTime`，
别只看本地耗时。

## 3. 数据模型

### D1 `activities`（一条活动一行）

- 基础指标：`distance_km` / `duration_sec` / `elapsed_sec` / `elevation_gain_m` / `descent_m` /
  `max_altitude_m` / `min_altitude_m` / 速度 / 心率 / 温度 / 踏频 / 功率 / `calories` / `notes` / GPX 元数据
- 几何与派生（**写入时算好，读取零计算**）：`bounds_json` · `preview` · `outline` · `cells` ·
  `splits_json` · `hr_zones_json` · `route_sig_json` · `point_count` · `start_lat/lon` ·
  `points_key` · `region_json` · `route_group`
- 隐私：`visible`（0/1）· `hide_start_m` / `hide_end_m`（访客视角起终点裁剪，米）
- 评论：`comments_enabled`（0/1，单条开关）；全站总开关在 `settings` 表（键值对），
  详情页每次读一次主键查询。任一层关闭，访客页面里就没有 giscus（`migrations/0011`）
- 已删除：`route_json` / `overview_json`（迁移 `0010_drop_legacy_geometry.sql`）

### R2 对象（桶 `track-photos`）

| key | 内容 |
| --- | --- |
| `points/<slug>/points.json.gz` | 全量点 `{v,n,points:[[lat,lon,ele,hr,km,sec,power?,cadence?,temp?]]}`（gzip） |
| `gpx/<slug>/original.gpx` | 导入时的原始文件，导出逐字节一致 |
| `activities/<slug>/<uuid>.<ext>` | 活动照片（走 `/api/photos/[id]` 代理） |
| `geo/china-cities.json.gz` | 城市边界数据（868KB → gzip 250KB），见 §7 |

## 4. 请求链路与缓存

| 层 | 位置 | 失效方式 |
| --- | --- | --- |
| 静态资源 | `public/_headers`：`/_next/static/*`、`/fonts/*` 一年 immutable | 文件名带哈希 |
| 页面 HTML | Workers Caching（`wrangler.jsonc` 的 `cache.enabled`），`max-age=300` + `Cache-Tag` | 写入后 `purgeWorkerCache()` |
| 数据层 | `unstable_cache` → R2 增量缓存（tag 在 D1） | `revalidateTag(ACTIVITIES_TAG, …)` |
| 客户端路由 | `next.config.ts` 的 `staleTimes` | 到期或硬刷新 |
| 点集 / 照片 / 城市边界 | `/api/tracks/[slug]/points`、`/api/photos/[id]`、`/api/geo/cities` | 长缓存，key 固定 |

- **Workers Caching ≠ zone CDN 缓存**：控制台的 Cache Rules 对 Worker 响应无效，必须用 `cache.enabled`。
  命中时 Worker 完全不执行（但按文档仍按标准请求计费，省的是 CPU 不是额度）。
- `middleware.ts` 决定响应头：匿名整页 GET（`Accept: text/html`、无 `track_admin` cookie）→
  `public, max-age=300, stale-while-revalidate=600, stale-if-error=86400` 并打 `Cache-Tag`；其余 → `private, no-store`。
- **边缘新鲜期必须用 `max-age`，不能用 `s-maxage`** —— 后者按 RFC 9111 关掉 SWR 与 stale-if-error。
- RSC 取数（`Accept: text/x-component`）必须 BYPASS：RSC payload 与 HTML 共用 URL，落缓存会串味。
- 写入 / 登录 / 登出后必须同时 `revalidateTag()` + `purgeWorkerCache()`
  （只改备注这类不影响列表的字段时按 `track:<slug>` 清即可）。
- 已知限制：缓存 key 不含 Cookie，主理人可能命中访客那份缓存页（登录时会 purge，最长 300s）。
- **部署后会清一次缓存**：`cross_version_cache: true` 让旧版 HTML 在 TTL 窗口里还能命中，而它引用
  的 `/_next/static` chunk 部署后已换名（旧文件名 404）。CI 在 `wrangler deploy` 之后调
  `POST /api/admin/purge`（`x-purge-token` 头）整体清缓存。一次性配置：

  ```bash
  npx wrangler secret put PURGE_TOKEN          # Worker 侧
  # GitHub 仓库 Settings → Secrets → Actions 里加同名 PURGE_TOKEN（值一致）
  ```

  没配时该接口返回 503，CI 跳过并打日志，不影响部署。

## 5. 导入链路（不要绕开）

```
浏览器：解析 GPX → 全量点 → deriveGeometry() 算出 splits / hrZones / outline / cells / preview / routeSig
      → 点集 gzip
POST /api/activities/import（multipart：payload + points + source + photo）
      → 校验形状与值域 → 先写 R2 点对象 → 再写 D1 → 失败回滚点对象
```

- 统计口径以 Strava 元数据为准（里程 / 移动时间 / 爬升…），**几何、分段、区间来自同一份全量点**。
- 服务端不重算统计（`normalizeStats()` 只校验范围）。
- `slug` 由调用方生成，**R2 key、GPX key、D1 行必须共用同一个**（历史上踩过不一致的坑）。

## 6. 鉴权

- cookie `track_admin`，HMAC 签名，密钥 `SESSION_SECRET`，口令 `ADMIN_TOKEN`。
- 统一走 `lib/auth/guard.ts`：页面用 `isAdmin()`（React `cache` 包住，同请求只验一次），
  API 用 `guardAdmin()`（未登录返回 401 Response）。
- 口径差异：列表 / 详情对主理人可见隐藏项，统计永远是公开口径。改过滤逻辑先看
  `docs/architecture.md` 的 §9（权限）与 §11（隐私：隐藏轨迹与起终点裁剪）。

## 7. 城市边界数据（R2）

`lib/geo/cities.ts` 三级加载：Worker 读 `PHOTOS` binding → 浏览器走 `/api/geo/cities` →
本地 `next dev` 读 `data/china-cities.json`。

- **换机器或重建数据后跑一次 `npm run geo:remote`**：仓库里的 JSON 只是源数据，线上读的是 R2 那份
  （`scripts/build-city-geo.mjs` 结束时会提醒）。
- `data/china-cities.json` 保留在 git 里（R2 的更新依据），但它**不会**进 bundle ——
  不要静态 import 它。
- R2 对象丢了也不致命：本地 / 预览照常跑（读文件），线上降级为「没有省市归属」，
  `/api/geo/cities` 返回 503，导入照常完成，只是 `region` 为空。

## 8. 数据库与迁移

- 迁移**只追加**，已应用过的文件**不要改名**：`d1_migrations` 表按文件名记录。仓库里 `0009` / `0010`
  各有两个文件（数据集与隐私两组并行开发），是历史事实，不要「整理」编号。
- 迁移顺序敏感：`0009_activity_points`（加列）→ `0010_drop_legacy_geometry`（删旧列）。
- 本地演练：`npx wrangler d1 migrations apply track-db --local`，再 `npm run db:sql` +
  `npx wrangler d1 execute track-db --local --file=data/seed.sql`。
- D1 远端执行 SQL **不要**包 `BEGIN/COMMIT`（会被拒）。
- ⚠️ **不要回滚到 `a9476640` 之前的 Worker 版本**：那些构建还在读已删除的 `route_json` / `overview_json`，一读就 500。
- 大字段不要进 D1：全量点放 R2，几何用编码字符串列。

## 9. 本地开发与命令

```bash
npm install
npm run dev             # 默认读 data/seed.json，不需要 D1（可 `npm run dev -- -p 3100`）
npm run typecheck       # TypeScript 静态检查
npm run lint            # Biome lint（存量诊断未清零，见本节末）
npm run format          # Biome 全量格式化（会改整个仓库，按需手动跑）
npm run build           # next build
npm run cf:build        # opennextjs-cloudflare build（改动后一定要跑，验证 Worker 产物）
npm run cf:preview      # 本地 workerd 预览（本地 miniflare 的 R2 需先 points:local / geo:local）
npm run cf:deploy       # 构建 + 部署；push 到 main 也会由 .github/workflows/deploy.yml 自动部署
```

数据 / 运维脚本：

```bash
npm run seed            # 读 .strava-raw/streams → data/points/*.json.gz + data/seed.json
npm run db:sql          # data/seed.json → data/seed.sql（幂等 INSERT OR REPLACE）
npm run points:remote   # 全量点上传 R2（改了 points 之后）
npm run geo:remote      # 城市边界上传 R2（改了 china-cities.json 之后）
npm run weather         # Open-Meteo 回填天气
node scripts/strava-import.mjs --stage all   # 重新抓 Strava（会写 .strava-raw，谨慎）
```

环境变量见 `.env.example`。本地跑主理人流程需要 `ADMIN_TOKEN` + `SESSION_SECRET`；
`TRACK_DB=d1` 才走 D1，否则走 `data/seed.json`。CI 里需要 `CLOUDFLARE_API_TOKEN`、
`CLOUDFLARE_ACCOUNT_ID` 与 `NEXT_PUBLIC_AMAP_*`（`NEXT_PUBLIC_*` 构建期内联，改完必须重新构建）。

**本地注意**

- 只开一个 dev server（Next 16 单实例锁），换端口前先 kill 旧进程；不要在 `next dev` 运行时删 `.next`。
- Windows / PowerShell：改含中文的源文件用编辑器或 Node 写，别用 `Set-Content` / 重定向（会坏编码）；
  `git commit -m` 里带 `|`、`"`、换行容易出事，把信息写到文件再 `git commit -F`。

**代码风格（Biome + husky）**

- 格式化 / 静态检查只有 Biome（`biome.jsonc`），没有 ESLint / Prettier；缩进 2 空格、双引号、
  分号、行宽 100，`data/` 与 `public/` 不参与。
- `npm install` 的 `prepare` 会装 husky 钩子；`git commit` 时 lint-staged 对**暂存文件**跑
  `biome check --write --linter-enabled=false`（格式化 + import 排序），改完自动重新 `git add`。
- 钩子**不跑 lint**：存量代码还有一批历史诊断（a11y、`noNonNullAssertion` 等），放进 pre-commit
  会让「改一行老代码」直接提交不了。全量检查用 `npm run lint` / `npm run check`，新改动别新增诊断。
- 全仓格式化用 `npm run format`（一次性大 diff，按需执行；日常靠提交钩子逐文件收敛）。
- `.husky/**` 在 `.gitattributes` 里固定 LF，否则 Windows 的 `core.autocrlf` 会把钩子转成 CRLF。

## 10. 代码约定

- TypeScript strict；路径别名 `@/*`。注释写「为什么」，中文，按现有长度（很多设计取舍只在注释里）。
- 组件默认服务端组件，只有需要交互才 `"use client"`；数据在服务端取，不要 `useEffect` 再取一遍。
- 分层：`components/ui`（原语）→ `components/<域>`（业务）→ `app/`（路由，尽量只做数据编排）。
- 客户端组件不要 import 服务端模块（如 `lib/db/raw`、`lib/gpx/points.ts`）；纯函数放
  `lib/map`、`lib/geo`、`lib/data`、`lib/gpx/*-format.ts`。
- 样式一律 Tailwind 工具类 + shadcn/ui；设计 token 是 CSS 变量（`--brand` / `--cycling`…）。
- 时间统一按 `Asia/Shanghai` 展示，日期字符串为 ISO（`YYYY-MM-DD` 前缀可直接比较）。
- 提交信息：`type(scope): 中文简述`（`feat:` / `fix:` / `perf:` / `docs:` / `chore:`），
  正文写清「为什么」和验证方式 / 实测数字。

## 11. 踩过的坑（别重蹈）

- **Cache Rules 不是 Worker 缓存**：zone 的 Cache Rules 对 Worker 响应无效。
- **`s-maxage` 会关闭 SWR**：想用 stale-while-revalidate 就用 `max-age`。
- **Next 会吃掉 RSC 头**：middleware 里 `rsc` / `_rsc` / `next-router-*` 已被剥离，只能靠 `Accept` 区分。
- **`Vary` 加不了 Cookie**：Next 在 middleware 之后重设 Vary，`next.config` 的 headers 也会被覆盖。
- **D1 `ALTER TABLE` 不支持 `IF NOT EXISTS`**：重复执行报 duplicate column。
- **不要给列表页加「进入视口就预取」的 `Link`**：动态路由 + 根 `loading.tsx` 会触发预取，
  一次预取就是一次 Worker 调用；列表行用 `prefetch={false}`。
- **免费版突发**：缓存命中不会 503；未命中（RSC / 冷启动）在并发密集时仍可能 1102，
  `stale-if-error` 会兜底给旧页面。

## 12. 改动前自检

1. 这个改动会不会在请求路径上引入大 JSON 解析 / 几何运算 / 全表 O(n)？
2. 新列是不是「写入时算好、读取时只搬字符串」？
3. 影响隐私（`visible` / `hide_*`）时，访客与主理人的口径是否都覆盖到了？
4. 写入路径是否同时做了 `revalidateTag()` + `purgeWorkerCache()`？
5. 有没有碰到 `.strava-raw` / `data/gpx` / `data/photos`（红线）？
6. 交付前跑：`npm run typecheck` → `npm run cf:build` → `npm run dev` 冒烟
   （`/`、`/tracks`（含 `?q=`）、`/tracks/<slug>`、`/insights`、`/import`），
   涉及 R2 / 绑定再用 `npm run cf:preview`；页面在 390×844 与 1440 宽下是否正常。

## 13. 文档

- `docs/architecture.md`：数据模型、三层缓存、CPU 预算、导入链路（最该先读的）
- `docs/strava-import.md` / `docs/admin-import.md`：导入细节与主理人操作
- `docs/weather.md`、`docs/poster-memo.md`、`docs/roadmap.md`

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

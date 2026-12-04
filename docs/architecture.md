# 架构与数据模型

> 最近更新：2026-12-04。新增评论两级开关（`migrations/0011`）：`activities.comments_enabled`
> 与 `settings` 表的 `comments_enabled`，任一层关闭详情页就不挂 giscus。
> 2026-12-03：数据层重构完成（`migrations/0009`~`0010`）：几何全部改成
> 预计算编码字符串，全量点搬进 R2，`route_json` / `overview_json` 已删除。

## 1. 一句话

个人骑行 / 徒步数据站：GPX 导入 → D1 存活动与预计算派生数据（几何在 R2）→
Cloudflare Workers 上用 Next.js 渲染出「总览 / 全部轨迹 / 训练分析 / 单条详情」四个页面，
站点只读、单人写入。

## 2. 运行时

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 框架 | Next.js 16（App Router，RSC） | 页面 `force-dynamic`（都读 `searchParams` 做筛选） |
| UI | React 19 + Tailwind 4 + shadcn/ui | 组件源码进仓库，样式走工具类 |
| 托管 | Cloudflare Workers + OpenNext | `npm run cf:deploy:local`（本地）/ `cf:deploy`（CI） |
| 静态资源 | Workers Static Assets | `public/_headers` 给带哈希的资源加一年 immutable |
| 数据库 | Cloudflare D1 | `track-db`：活动、派生数据、照片索引、天气 |
| 对象存储 | Cloudflare R2 | `track-photos`：活动图片、原始 GPX、全量轨迹点、城市边界（`geo/china-cities.json.gz`）；`track-opennext-cache`：增量缓存 |
| 评论 | giscus（GitHub Discussions） | 只有详情页挂载；全局 + 单条两级开关（见 §7.6） |

## 3. 请求链路

```
浏览器
 ├─ /_next/static/*  ──► Workers Static Assets（边缘缓存，immutable 一年）
 ├─ 页面 / RSC 请求 ──► OpenNext Worker
 │                        ├─ 读 D1（每页 1~2 条 SQL，只取该页需要的列）
 │                        ├─ React 渲染 → RSC payload（流式）
 │                        └─ 客户端路由缓存：60s 内前进/后退复用
 └─ 详情页点集 ──► GET /api/tracks/[slug]/points ──► R2 流式转发
                     （Client Component 一次 fetch，地图 / 剖面 / 对比共用）
```

关键约束：**免费版 Workers 单请求只有 10ms CPU**。所有重计算都必须离开请求路径，
见第 6 节。

## 4. 三层缓存

| 层 | 位置 | 生效范围 | 失效方式 |
| --- | --- | --- | --- |
| 静态资源 | Cloudflare 边缘 + 浏览器 | `_next/static/*`、`fonts/*` | 文件名带内容哈希，天然失效 |
| **Workers Caching** | Cloudflare（Worker 之前） | 匿名整页 GET：`/`、`/tracks`、`/insights`、`/tracks/[slug]` | `max-age=300`；响应带 `Cache-Tag`，写入 / 登录后按 tag 或整体 `ctx.cache.purge()` |
| 增量缓存 | R2 `track-opennext-cache` | `listSummaries`、`listHeads`（`unstable_cache`） | `revalidateTag("activities")`，兜底 1h |
| tag 缓存 | D1 `revalidations` 表 | 记录各 tag 的失效时间 | 由 `revalidateTag` 写入 |
| 客户端路由 | 浏览器内存 | `staleTimes.dynamic = 60` | 60s 后重新取，或硬刷新 |
| 点集对象 | Cloudflare 边缘 + 浏览器 | `/api/tracks/[slug]/points` | `immutable` 一年（key 随 slug 固定） |
| 城市边界 | R2 `track-photos/geo/` + 边缘 | `/api/geo/cities` | `max-age=3600`；改数据后 `npm run geo:remote` 重新上传 |

> 注意：**Workers Caching 与 zone 级 Cache Rules 是两个缓存**。后者管的是 zone 的 CDN 缓存，
> 对 Worker 响应无效；前者由 `wrangler.jsonc` 的 `cache.enabled` 打开，命中时 Worker 完全不执行。
> 免费版 10ms CPU 下这是唯一能把并发拉起来的开关。

`listCards`（列表投影）不包 `unstable_cache`：它的列全是编码字符串（outline / cells），
读一次只有字符串拷贝 + base64 解码，缓存反而不划算。

## 5. 导入链路

```
/import（主理人登录）
 ① 上传 GPX → 浏览器本地解析（lib/gpx/preview.ts）
       全量点 + 统计值；Worker 不承担 XML 解析
 ② 浏览器端由「同一份全量点」算出所有派生数据（lib/gpx/derive.ts）
       describeRoute   → 省市归属（868KB 城市边界数据存 R2，按需经 /api/geo/cities 拉取）
       encodeSplits    → 1/5/10km 分段
       hrZoneSeconds   → 心率区间秒数
       encodePolyline(overviewPoints) → 地图轮廓 outline
       gridCells+base64               → 100m 探索网格 cells
       compactPreview  → 列表缩略图路径
       resampleTrack   → 96 点签名
       gzip(encodePoints) → 点集二进制
 ③ POST /api/activities/match-group
       只传 96 点签名，与历史活动的 route_sig_json 做双向覆盖度比对
       （≥90% 且 300m 内视为同一路线），返回 { group, count, similarity }
 ④ 用户勾选「并入这一组」或「新建一组」
 ⑤ POST /api/activities/import（multipart）
       payload = 元数据 + 统计 + 全部派生数据（服务端只校验形状与值域）
       points  = gzip 后的全量点
       source  = 原始 .gpx
       服务端：先写 R2 点对象 → 再写 D1 一行 → 失败回滚点对象
```

服务端在导入时不解析任何几何——这是刻意设计，见第 6 节。

### 5.1 原始 GPX 留档与导出

导入确认时，浏览器把原始 `.gpx` 一并放进 FormData（`source` 字段），服务端原样写入
R2：`gpx/<slug>/original.gpx`（本地 `next dev` 落到 `data/gpx/<slug>.gpx`，已在 .gitignore）。
导出先读这份字节，保证**导出的 GPX 与导入文件逐字节一致**：

| 接口 | 用途 | 行为 |
| --- | --- | --- |
| `GET /api/tracks/[slug]/gpx` | 单条导出 | 原文件优先，**R2 body 直接流式转发**（不读 D1、不复制字节）；没有留档时读 R2 全量点，用 `lib/gpx/build.ts` 重建（时间轴用点自带的 `sec`），响应头 `X-Gpx-Source: rebuilt` |
| 无（浏览器完成） | 批量导出 | 前端 4 并发逐条调用上面的接口，再用 `lib/zip/store.ts` 在浏览器里打 store 模式 zip |

导出接口先过 `guardAdmin()`：GPX 是原始坐标，只对主理人开放。批量导出**故意不设服务端接口**：
zip 的 CRC32 需要逐字节跑一遍（82 条约 25MB），在免费套餐 10ms CPU 预算下必然 Error 1102，
因此压缩与 CRC 都放在浏览器，Worker 只承担流式转发。

### 5.2 免费套餐的 CPU 红线

- `isAdmin()` 用 React `cache` 包住：布局与页面在同一请求里只验一次签名；
  验签 = 1 次原生 HMAC + 等长字符串比较，不再额外跑 crypto。
- 页面请求路径上不允许出现：全表扫描、大 JSON 解析、`describeRoute` 反查、
  大 JSON 序列化，或对全部活动做 O(n) 计算。
- 列表页几何只以两种编码字符串出现：`outline`（polyline）与 `cells`（base64 Int32），
  Worker 既不做 `JSON.parse`，也不逐点抽稀。
- 批量导出 / 海报 / zip 等重活一律放在浏览器；服务端只做“读一行 + 转流”。

## 6. 为什么派生数据要写进库（以及为什么几何不再放 D1）

历史教训：`describeRoute` 每点为在 369 个城市多边形里反查，82 条轨迹合计
**46–83ms CPU**；免费版配额是 10ms/请求。冷 isolate 的第一个请求必然 500
（Error 1102），且请求被杀后缓存也写不进去，形成永久失败。

同一类问题出在几何上：`overview_json` 合计 1.31MB，列表页 `JSON.parse` 82 行要
**11.3ms**，光这一项就超过预算。所以几何拆成两种「读时零计算」的编码：

| 派生数据 | 计算时机 | 列 / 位置 | 体积 |
| --- | --- | --- | --- |
| 省市归属 | 导入时（浏览器） | `region_json` | ~120 B |
| 地图轮廓（30m / ≤300 点） | 导入时（浏览器） | `outline`（polyline） | ~1 KB |
| 100m 探索网格（去重） | 导入时（浏览器） | `cells`（base64 Int32） | ~2 KB |
| 列表缩略图（≤160 点） | 导入时（浏览器） | `preview` | ~1.3 KB |
| 1/5/10km 分段 | 导入时（浏览器） | `splits_json` | ~1 KB |
| 心率区间秒数 | 导入时（浏览器） | `hr_zones_json` | 24 B |
| 路线签名（96 点） | 导入时（浏览器） | `route_sig_json` | ~1.5 KB |
| 点数 / 起点 / 包围盒 | 导入时 | `point_count` / `start_lat,lons` / `bounds_json` | ~100 B |
| **全量点** | 导入时 | **R2** `points/<slug>/points.json.gz` | ~50 KB/条 |

全量点之所以离开 D1：详情页只需要「当前这一条」，把它塞进 D1 的结果是每次列表查询
都要绕着它走。R2 的「一个 key 一个对象」正好匹配这个访问模式，转发是流式的，
Worker 不解析、不复制，CPU 几乎为零。

## 7. 数据库

### 7.1 `activities`（一条活动一行）

**基础字段**

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | TEXT PK | 内部 id |
| `slug` | TEXT UNIQUE | URL 用，如 `strava-21150278418` |
| `title` | TEXT | 活动标题 |
| `sport` | TEXT | `cycling` / `hiking` / `other` |
| `started_at` | TEXT | ISO 8601 带时区 |
| `ended_at` | TEXT | 最后一个轨迹点时间，可为空 |
| `location` | TEXT | 用户填写或反查出的地点文案 |
| `distance_km` | REAL | 里程 |
| `duration_sec` | INTEGER | 移动时间 |
| `elapsed_sec` | INTEGER | 总耗时 |
| `elevation_gain_m` / `descent_m` | REAL | 累计爬升 / 5 点中值滤波后的下降 |
| `max_altitude_m` / `min_altitude_m` | REAL | 海拔极值 |
| `avg_speed_kmh` / `max_speed_kmh` | REAL | 速度 |
| `avg_hr` / `max_hr` | INTEGER | 心率 |
| `avg_temp_c` / `min_temp_c` / `max_temp_c` | REAL | 温度 |
| `avg_cadence` / `max_cadence` | REAL / INTEGER | 踏频 |
| `avg_power` / `max_power` | REAL / INTEGER | 功率 |
| `calories` | INTEGER | 热量 |
| `source` | TEXT | 来源（如「GPX 导入」） |
| `notes` | TEXT | 活动描述 |
| `comments_enabled` | INTEGER | `1` 允许评论（默认）/ `0` 关闭；与全局开关取「与」 |
| `gpx_creator` / `gpx_name` / `gpx_type` | TEXT | GPX 原始元数据 |
| `created_at` / `updated_at` | TEXT | 时间戳 |

**几何与派生字段（全部在写入时算好，读取零计算）**

| 列 | 说明 |
| --- | --- |
| `bounds_json` | 轨迹包围盒，地图定视野用；室内活动为 `null` |
| `preview` | 1024×1024 画布上的紧凑 SVG 路径（≤160 点、整数坐标），列表缩略图与海报共用 |
| `outline` | 地图轮廓，Google Polyline（精度 1e5，30m 间距 / ≤300 点），客户端解码 |
| `cells` | 100m 探索网格，`base64(Int32)` 的 `[latIdx, lonIdx, ...]`，活动内已去重 |
| `splits_json` | `{ v:1, total, steps:{ "1":{a,d,s,g,h}, "5":…, "10":… } }`，详情页 `decodeSplits` 只做数组映射 |
| `hr_zones_json` | Z1–Z5 各区间秒数 |
| `route_sig_json` | 按里程等距重采样的 96 个点（约 1.5KB），相似度比对用 |
| `route_group` | 同路线分组 id（`rg1`、`gxxxxxxxx`…），详情页按它查同组活动 |
| `point_count` | 全量点数，用来判断「无轨迹数据」 |
| `start_lat` / `start_lon` | 起点，同路线匹配用 |
| `points_key` | R2 全量点对象 key；室内活动为 `null` |
| `region_json` | `RouteRegion`：省份、城市、`label`/`shortLabel` |

已删除：`route_json`（全量点搬 R2）、`overview_json`（由 `outline` + `cells` 取代）。

索引：`slug`（唯一）、`started_at DESC`、`(sport, started_at DESC)`、`route_group`。

### 7.2 `activity_weather`

一条活动一行日级天气：`temp_max_c` / `temp_min_c` / `temp_mean_c`、
`precipitation_mm` / `precipitation_hours`、`wind_max_kmh`、`weather_code`（WMO）、
`sunrise` / `sunset` / `fetched_at`。

### 7.3 `activity_photos`

`id` / `activity_id`（级联删除）/ `r2_key` / `caption` / `width` / `height` /
`taken_at` / `sort`。图片本体在 R2 `track-photos`，通过 `/api/photos/[id]` 代理读取
（不公开桶，`cache-control: immutable`）。

### 7.4 `revalidations`

OpenNext 的 tag 缓存落库表：`tag`（主键）/ `revalidatedAt` / `stale` / `expire`。
由 `revalidateTag("activities", "max")` 写入，不要手工维护。

### 7.5 R2 对象布局

| key | 内容 | 说明 |
| --- | --- | --- |
| `points/<slug>/points.json.gz` | `{ v:1, n, points:[[lat,lon,ele,hr,km,sec,power?,cadence?,temp?]] }`（gzip） | 详情页取数、GPX 重建；读侧用 `DecompressionStream` 流式解开 |
| `gpx/<slug>/original.gpx` | 导入时的原始文件（逐字节） | 导出优先返回它，`X-Gpx-Source: original` |
| `activities/<slug>/<uuid>.<ext>` | 活动照片 | 走 `/api/photos/[id]` 代理 |

### 7.6 `settings`

站点级键值表：`key`（主键）/ `value`（TEXT）/ `updated_at`。目前只有 `comments_enabled`
（`'1'` / `'0'`），由 `/import` 底部的「站点设置」维护（`PATCH /api/admin/comments`）。

- 读：详情页每次渲染一次主键单行查询（`lib/comments/settings.ts`，React `cache` 让同一请求只查一次）。
  不进 `unstable_cache`：一行查询比多维护一个缓存 tag 便宜，页面 HTML 本来就有 Workers Caching 兜。
- 写：D1 upsert + `purgeWorkerCache({ tags: ["activities"] })`，一次清掉全部详情页的 HTML
  （该 tag 打在四个页面响应上，点集 / 照片这类 immutable 响应没有它，不会被误清）。
- 与单条 `activities.comments_enabled` 是**与**的关系：任一层关闭，访客拿到的页面里直接没有评论区
  （不留空卡片）；主理人始终保留评论区与开关，否则关掉之后就没地方点回来了。

## 8. 同路线归组规则

```
双向覆盖度 = min( cover(A→B), cover(B→A) )
  cover(A→B) = A 的每个采样点，能在 B 中找到 ≤300m 对应点的比例
双向 ≥ 90%  → 视为同一条路线
```

用覆盖度而非按下标对齐，是因为同一条路线常常「起点差几百米、终点多绕一段」，
按下标比会判成两条。取双向最小，避免「短轨迹完全落在长轨迹上」也算同一条。

参数在 [`lib/geo/similarity.ts`](../lib/geo/similarity.ts)：
`toleranceKm = 0.3`、`SAME_ROUTE_THRESHOLD = 0.9`。导入页只上传 96 点签名，
不再把上万点传给服务端。

当前数据：82 条活动聚成 56 组，最大 7 条。

## 9. 权限

只读 + 单人写入：访客全部只读；`/import` 用 `ADMIN_TOKEN`（Worker secret）登录，
签发 HttpOnly 签名 cookie；写接口在服务端二次校验。没有用户表。
详见 [`admin-import.md`](./admin-import.md)。

例外：`GET /api/tracks/[slug]/points` 不鉴权 —— 地图是访客可见的核心内容，
点集本身不含任何私密信息。

## 10. 常用命令

```bash
# 数据库迁移（本地 / 线上）
node node_modules/wrangler/bin/wrangler.js d1 migrations apply track-db --local
node node_modules/wrangler/bin/wrangler.js d1 migrations apply track-db --remote

# 重建数据集（只读 .strava-raw / data/gpx，绝不修改源数据）
node scripts/rebuild-dataset.mjs        # → data/points/*.json.gz + data/seed.json
node scripts/seed-d1.mjs                # → data/seed.sql
node scripts/upload-points.mjs --local  # 点对象进本地 miniflare R2
node node_modules/wrangler/bin/wrangler.js d1 execute track-db --local --file=data/seed.sql

# 部署（本地构建 + 直传，绕过 populate-cache）
npm run cf:deploy:local
# CI（push 到 main）：npm run cf:deploy

# 按当前阈值重新归组（本地聚类，输出 SQL 后应用）
node scripts/regroup-routes.mjs
node node_modules/wrangler/bin/wrangler.js d1 execute track-db --remote --file data/regroup.sql
```

## 11. 隐私：隐藏轨迹与起终点裁剪

| 列 | 语义 |
| --- | --- |
| `visible` | `1` 公开（默认）/ `0` 主理人隐藏：**不进任何统计**，访客在列表、地图、详情页都看不到 |
| `hide_start_m` / `hide_end_m` | 访客视角下按**直线距离**裁掉起点 / 终点周围多少米（0 = 不裁剪，100m 步进，上限 20km） |

实现要点：

- **可见性**在服务端生效：`/`、`/insights` 先过滤再统计（公开口径，主理人看到的数字与访客一致）；
  `/tracks` 主理人能看到隐藏项并管理，访客不行；隐藏活动的详情页与点集接口对访客 404。
- **裁剪**是「访客视角」的渲染规则，原始点集不动（R2 里始终是完整轨迹）：
  详情页由 `TrackPointsProvider` 在客户端裁剪后再交给地图 / 剖面 / 对比；
  列表地图在地图组件解码 outline 之后裁剪；缩略图与海报在服务端按裁剪后的轮廓重画
  （`maskedPreview()`，点少、开销可忽略）。
- 探索网格（`cells`）仍是全量点算的，所以「新探索」统计不受裁剪影响——
  即裁剪只改变**看得见的形状**，不改变累计统计口径。

## 12. 已知取舍 / 后续

- 详情页多了一次点集请求（R2，immutable 缓存）。首屏因此会先出指标、后出地图与剖面，
  用骨架屏衔接；点对象缺失时页面降级为「只有指标」，不报错。
- 统计口径 = Strava 元数据（里程、移动时间、爬升…），几何与分段/区间来自同一份全量点。
  因此心率区间分布与旧数据相比会有 1–5 个百分点的差异，属预期。
- 探索网格由全量点算出，比抽稀点时代更完整（82 条活动：4006 → 4656 格），
  历史数字会一次性上跳。
- 页面全是动态渲染，没有整页 ISR；TTFB 约 250–450ms。要再快只有把筛选移到客户端
  或引入 PPR。

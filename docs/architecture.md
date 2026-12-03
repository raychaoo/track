# 架构与数据模型

> 最近更新：2026-12-03。改动涉及 `migrations/0004`~`0010`、导入链路、缓存策略与隐私裁剪。

## 1. 一句话

个人骑行 / 徒步数据站：GPX 导入 → D1 存活动与派生数据 → Cloudflare Workers 上用 Next.js 渲染出「总览 / 全部轨迹 / 训练分析 / 单条详情」四个页面，站点只读、单人写入。

## 2. 运行时

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 框架 | Next.js 16（App Router，RSC） | 页面 `force-dynamic`（都读 `searchParams` 做筛选） |
| UI | React 19 + Tailwind 4 + shadcn/ui | 组件源码进仓库，样式走工具类 |
| 托管 | Cloudflare Workers + OpenNext | `npm run cf:deploy:local`（本地）/ `cf:deploy`（CI） |
| 静态资源 | Workers Static Assets | `public/_headers` 给带哈希的资源加一年 immutable |
| 数据库 | Cloudflare D1 | `track-db` |
| 对象存储 | Cloudflare R2 | `track-photos`（活动图片）、`track-opennext-cache`（增量缓存） |
| 评论 | giscus（GitHub Discussions） | 只有详情页挂载 |

## 3. 请求链路

```
浏览器
 ├─ /_next/static/*  ──► Workers Static Assets（边缘缓存，immutable 一年）
 └─ 页面 / RSC 请求 ──► OpenNext Worker
                          ├─ 读 D1（每页 1~2 条 SQL，只取该页需要的列）
                          ├─ React 渲染 → RSC payload（流式）
                          └─ 客户端路由缓存：60s 内前进/后退复用
```

关键约束：**免费版 Workers 单请求只有 10ms CPU**。所有重计算都必须离开请求路径，
见第 6 节。

## 4. 三层缓存

| 层 | 位置 | 生效范围 | 失效方式 |
| --- | --- | --- | --- |
| 静态资源 | Cloudflare 边缘 + 浏览器 | `_next/static/*`、`fonts/*` | 文件名带内容哈希，天然失效 |
| 增量缓存 | R2 `track-opennext-cache` | `listSummaries` 等轻量投影（`unstable_cache`） | `revalidateTag("activities")`，兜底 1h |
| tag 缓存 | D1 `revalidations` 表 | 记录各 tag 的失效时间 | 由 `revalidateTag` 写入 |
| 客户端路由 | 浏览器内存 | `staleTimes.dynamic = 60` | 60s 后重新取，或硬刷新 |

> `listRoutes`（2.6MB 的完整点集）与 `listCards`（几何）**刻意不走 R2 缓存**：
> 缓存命中时仍要反序列化一次，会叠加成 20ms CPU，直接触发 Error 1102。

## 5. 导入链路

```
/import（站主登录）
 ① 上传 GPX → POST /api/activities/preview
      服务端解析点集、统计值、抽稀预览图
 ② 浏览器端（此时已有完整 points）
      · describeRoute(points)  → 省市归属（868KB 城市边界数据随导入页加载）
      · resampleTrack(points)  → 96 点签名，用于路线相似度
      · 取原始经纬度           → overview_json（不抽稀）
 ③ POST /api/activities/match-group
      用签名与历史活动做双向覆盖度比对（≥90% 且 300m 内视为同一路线）
      返回 { group, count, similarity }
 ④ 用户勾选「并入这一组」或「新建一组」
 ⑤ POST /api/activities/import
      服务端只做落库：region / overview / 签名 / 心率区间 / group id
```

服务端在导入时不解析任何几何——这是刻意设计，见第 6 节。

## 6. 为什么派生数据要写进库

历史教训：`describeRoute` 每点为在 369 个城市多边形里反查，82 条轨迹合计
**46–83ms CPU**；免费版配额是 10ms/请求。冷 isolate 的第一个请求必然 500
（Error 1102），且请求被杀后缓存也写不进去，形成永久失败。

所以列表页需要的派生数据全部在写入时算好，请求只做 `JSON.parse`：

| 派生数据 | 计算时机 | 列 |
| --- | --- | --- |
| 省市归属 | 导入时（浏览器） | `region_json` |
| 地图几何（原始坐标） | 导入时（浏览器） | `overview_json` |
| 点数（判断有无轨迹） | 导入时 | `point_count` |
| 起点坐标 | 导入时 | `start_lat` / `start_lon` |
| 路线签名（96 点） | 导入时 | `route_sig_json` |
| 同路线分组 | 导入时（服务端轻量比对） | `route_group` |
| 心率区间秒数 | 导入时（服务端） | `hr_zones_json` |

渲染时仍会对几何做一次抽稀（`overviewPoints`，30m 间距）再发给浏览器，
但**只影响传输体积，不改库里的数据**。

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
| `gpx_creator` / `gpx_name` / `gpx_type` | TEXT | GPX 原始元数据 |
| `visible` | INTEGER | 站长是否公开（1 / 0），默认 1；见第 9 节 |
| `hide_start_m` / `hide_end_m` | INTEGER | 访客视角起 / 终点隐私裁剪距离（米，100m 步进），默认 0；见第 9.2 节 |
| `created_at` / `updated_at` | TEXT | 时间戳 |

**轨迹字段**

| 列 | 说明 |
| --- | --- |
| `route_json` | 完整点集，`[lat, lon, ele, hr, km, sec, power?, cadence?, temperature?]`，导入时抽稀到约 15m 一点。**只有详情页的 `getBySlug` 会读它** |
| `bounds_json` | 轨迹包围盒，地图定视野用 |
| `preview` | 1024×1024 归一化 SVG 路径，列表缩略图 |

**派生字段（全部在写入时算好，读取零计算）**

| 列 | 说明 |
| --- | --- |
| `region_json` | `RouteRegion`：省份、城市、`label`/`shortLabel` |
| `overview_json` | 原始经纬度 `[[lat, lon], ...]`，**不抽稀、不取整**，列表页地图用 |
| `point_count` | 点数，用来判断「无轨迹数据」 |
| `start_lat` / `start_lon` | 起点，同路线匹配用 |
| `route_sig_json` | 按里程等距重采样的 96 个点（约 1.5KB），相似度比对用 |
| `route_group` | 同路线分组 id（`rg1`、`gxxxxxxxx`…），详情页按它查同组活动 |
| `hr_zones_json` | 各心率区间的秒数数组，`/insights` 聚合用 |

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

## 8. 同路线归组规则

```
双向覆盖度 = min( cover(A→B), cover(B→A) )
  cover(A→B) = A 的每个采样点，能在 B 中找到 ≤300m 对应点的比例
双向 ≥ 90%  → 视为同一条路线
```

用覆盖度而非按下标对齐，是因为同一条路线常常「起点差几百米、终点多绕一段」，
按下标比会判成两条。取双向最小，避免「短轨迹完全落在长轨迹上」也算同一条。

参数在 [`lib/geo/similarity.ts`](../lib/geo/similarity.ts)：
`toleranceKm = 0.3`、`SAME_ROUTE_THRESHOLD = 0.9`。

当前数据：82 条活动聚成 56 组，最大 7 条。

## 9. 隐私

两个隐私策略都刻意放在**客户端**计算（[`lib/privacy.ts`](../lib/privacy.ts)），
服务端只负责把原始行和 `visible` / `hide_start_m` / `hide_end_m` 读出来。页面上的统计、
地图、列表全部由客户端视图（`OverviewView` / `TracksView` / `InsightsView` /
`TrackDetailView`）重算。

### 9.1 轨迹可见性

- 站长在详情页点「隐藏轨迹」→ `PATCH /api/tracks/[slug]` 写 `visible = 0`。
- 不可见的轨迹：
  - 访客的列表、地图、详情页、同路线列表里都不出现（详情页显示「已设为私密」）；
  - **任何人的统计都不计入**（总览、训练分析、全部轨迹的汇总数字、探索网格、心率区间）；
  - 站长仍能在 `/tracks` 看到它们（带「已隐藏」标记）并恢复，但汇总数字仍是公开口径。
- 本地开发没有 D1 时，切换结果写到 `data/local-privacy.json`。
- 部署前记得应用 `0009` / `0010`：`npx wrangler d1 migrations apply track-db --remote`，
  否则所有查询新列的页面都会报错。

### 9.2 起终点隐私裁剪

每条活动由站长在**导入页**或**详情页「隐私」弹窗**设置两个独立的距离：

- `hideStartM`：起点周围隐藏多少米；
- `hideEndM`：终点周围隐藏多少米；
- `0` = 不隐藏；最小 100m、最大 20km，可同时开启；默认 0。

访客看到的轨迹会经过 `maskRouteForVisitor(points, config)`：

```
以起点 P0 为圆心、半径 hideStartM 的圆
以终点 Pn 为圆心、半径 hideEndM 的圆
从轨迹两头连续切掉落在任一圆内的点
```

- 用直线（Haversine）距离，不按累计里程。
- 如果轨迹末尾又绕回起点保密圈，也会一并裁掉，避免从另一头反推。
- 只切首尾连续段：如果逐点过滤，轨迹中途再次穿过保密圈会留下断点，
  折线会把断点直接连起来，反而在图上画出穿过保密圈的弦。
- 裁完不足 2 个点时，地图位置显示「轨迹已按隐私策略隐藏」，统计数字不变。
- 作用范围：详情地图、回放、海拔剖面、列表缩略图、总览 / 全部轨迹的叠加地图、
  同路线对比里的幽灵轨迹；距离、爬升、心率等数字与 `splits` 保持完整口径。
- **海报导出不做裁剪**，始终按完整轨迹绘制。
- 站长登录后看到完整轨迹，详情页顶部会显示当前的裁剪距离；隐私弹窗里有访客视角预览。
- 整条轨迹的 `visible` 与起终点裁剪相互独立：先看整条是否可见，再对可见的轨迹做裁剪。

## 10. 权限

只读 + 单人写入：访客全部只读；`/import` 用 `ADMIN_TOKEN`（Worker secret）登录，
签发 HttpOnly 签名 cookie；写接口在服务端二次校验。没有用户表。
详见 [`admin-import.md`](./admin-import.md)。

## 11. 常用命令

```bash
# 数据库迁移（本地 / 线上）
npx wrangler d1 migrations apply track-db --local
npx wrangler d1 migrations apply track-db --remote

# 部署（本地构建 + 直传，绕过 populate-cache）
npm run cf:deploy:local
# CI（push 到 main）：npm run cf:deploy

# 存量数据回填（派生列）
npx wrangler secret put BACKFILL_TOKEN
node scripts/backfill-region.mjs          # 分批补齐 region/几何/签名/心率区间
npx wrangler secret delete BACKFILL_TOKEN

# 按当前阈值重新归组（本地聚类，输出 SQL 后应用）
node scripts/regroup-routes.mjs
npx wrangler d1 execute track-db --remote --file data/regroup.sql
```

## 12. 已知取舍 / 后续

- `/insights` 的探索度是用 `overview_json`（原始点）算的，与逐点计算几乎一致，
  但严格说仍是近似。
- `/tracks` 每次要解析约 1.2MB 的 `overview_json`（原样坐标的代价）。若 CPU 吃紧，
  可把坐标改成 base64 的 float64 二进制：体积相近，解码比 `JSON.parse` 快一个数量级。
- 页面全是动态渲染，没有整页 ISR；TTFB 约 250–450ms。要再快只有把筛选移到客户端
  或引入 PPR。
- 按需求，可见性过滤、统计与 1km 裁剪都在客户端完成，服务端仍会把完整轨迹下发给浏览器。
  这能挡住普通浏览，但不是硬隐私边界（直接抓 RSC payload / GPX 接口仍能拿到原始数据）。

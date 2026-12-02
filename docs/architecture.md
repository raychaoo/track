# 架构

## 运行时

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 框架 | Next.js 16（App Router，RSC） | 页面默认 `force-dynamic`，数据实时读 D1 |
| UI | React 19 + Tailwind CSS 4 + shadcn/ui | 组件源码进仓库（`components/ui`），样式全部走工具类 |
| 部署 | Cloudflare Workers + OpenNext | `npm run cf:build` → `opennextjs-cloudflare deploy` |
| 数据库 | Cloudflare D1 | 轨迹、统计、天气、导入日志 |
| 对象存储 | Cloudflare R2 | 活动照片、未来的导出 GPX / 海报 PNG |
| 评论 | giscus（GitHub Discussions） | 只在详情页挂载 |

## 数据流

```
GPX 文件
  └─ scripts/import-gpx.mjs / 管理端上传
       ├─ 解析：点集、起止时间、里程、爬升/下降（5 点中值滤波）、
       │   心率、功率、踏频、温度（gpxtpx:atemp）
       ├─ 隐私裁剪：可选剥离心率 / 时间 / 起终点坐标
       ├─ D1：activities（route_json 压缩存点）
       └─ 异步：Open-Meteo 历史天气 → activity_weather

页面（RSC）
  └─ lib/db/index.ts → ActivityStore
       ├─ D1 adapter（生产，TRACK_DB=d1）
       └─ 本地 seed adapter（开发，data/seed.json）
```

`computeOverview` / `computeSportBreakdown` / `monthSeries` 等都放在 `lib/data`，是纯函数，两个 adapter 共用。

## D1 schema 要点

- `activities`：一条活动一行；轨迹点以 JSON 数组存 `route_json`
  （`[lat, lon, ele, hr, km, sec, power?, cadence?, temperature?]`，抽稀到 15m 一个点，
  尾部可选位没有数据时不占位）。同时保存起止时间、累计下降、最低/最高海拔、
  温度 / 踏频 / 功率的均值与极值，以及 GPX 原始 creator / trk name / type。
  这样一次查询就能拿到地图与传感器数据，避免 D1 里逐点建行。单条 ~200 点 ≈ 6KB，93 条约 600KB，仍在合理范围。
  后续单条活动超过 ~3000 点时，把 `route_json` 换成 R2 对象，D1 只存 `r2_key`。
- `activity_weather`：一条活动一行日级天气（最高/最低/均温、降水、最大风速、WMO code、日出日落）。
- `activity_photos`：R2 key + 尺寸 + 拍摄时间 + 排序。
- `import_jobs`：每次导入留痕，便于排查“哪次导入产生了哪条活动”。

迁移用 `migrations/0001_init.sql` 和 `migrations/0002_gpx_fields.sql`，执行：

```bash
wrangler d1 migrations apply track-db --local   # 本地
wrangler d1 migrations apply track-db --remote  # 线上
```

## 权限模型

站点是**只读 + 单人写入**：

- 访客：所有页面只读，没有任何写入口。
- 站主：`/import` 通过 `ADMIN_TOKEN`（Cloudflare secret）登录，登录后签发 HttpOnly、SameSite=Lax、7 天有效的签名 cookie；
  所有写接口（导入、删除、编辑）在服务端二次校验 cookie 签名与过期时间。
- 不引入用户表：只有一个运营者，不需要多租户。

详见 `docs/admin-import.md`。

## 性能与缓存

- 列表页只查摘要列（不含 `route_json`），地图 / 详情页才取轨迹。
- 总览页的探索网格计算量最大（9 万点去重），目前是每请求现算；后续用 D1 表 `explore_cells` 缓存或 ISR 重算。
- 静态资源走 Workers Assets，页面对 D1 的查询集中在 3~4 条 SQL。

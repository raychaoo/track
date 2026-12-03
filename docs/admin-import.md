# GPX 导入 · 只允许主理人写入

## 结论

站点是**单作者 + 公开只读**：

- 访客：只能看 `总览 / 分析 / 全部轨迹 / 详情`，没有任何写入口，也没有账号系统。
- 主理人：唯一持有 `ADMIN_TOKEN` 的人，可以进 `/import` 上传 GPX、删除活动、改标题与备注。

## 身份校验

1. Cloudflare secret 里配 `ADMIN_TOKEN`（32 字节随机串）和 `SESSION_SECRET`。
2. `POST /api/auth/login`：比对 token（constant-time compare），成功后 `Set-Cookie: track_admin=<HMAC 签名>`，
   HttpOnly / Secure / SameSite=Lax / 7 天过期。
3. 所有写接口开头调用 `requireAdmin(request)`：验签 + 校验过期，失败返回 401。
4. 中间件层给 `/import` 做一次粗筛：没有 cookie 直接重定向到登录表单（真正的校验仍在 API 里做）。

不使用 Cloudflare Access：单域名 + 单人，Access 的配置成本高于收益，且会给访客页面也加上一次跳转。

## 导入流程（两步）

```
POST /api/activities/preview   (multipart/form-data, 单文件 / 25MB)
├─ requireAdmin
├─ parseGpx → 抽稀 15m → summarize（里程 / 爬升 / 下降 / 均速极速 /
│   心率 / 温度 / 踏频 / 功率 / 起止时间）
└─ 返回 points、bounds、1024 画布 preview、stats、pointCount、rawPointCount

POST /api/activities/import    (multipart: payload JSON + 可选 photo)
├─ requireAdmin
├─ 校验 title / sport / startedAt / points
├─ 服务端用同一套 summarize 重算统计，不信任客户端数值
├─ D1 去重：同一 started_at + 距离视为重复，409 并返回已有 slug
├─ INSERT INTO activities + import_jobs
├─ 可选图片：R2 PHOTOS + activity_photos；R2 未绑定只提示，不阻断落库
└─ 返回 { ok, slug, stats, photo }
```

逐点保留 `ele / time / hr / cad / atemp / power`（有就存），活动行额外保存：
起止时间、累计爬升与下降、最低/最高海拔、温度 / 踏频 / 功率的均值与极值，
以及 GPX 的 `creator / trk name / trk type`。GPX 导出时会把这些逐点字段一并写回。
新增列在 `migrations/0002_gpx_fields.sql`，部署前先执行：
`wrangler d1 migrations apply track-db --remote`。

旧的批量接口保留了兼容：multipart 里直接带多个 `files` 字段仍可一次写多条，
但新前端走「先预览、再确认」的单条流程，这样标题、地点、日期、描述与图片都能在写库前编辑。

本地 `next dev` 没有 `TRACK_DB=d1` 时，写入会降级到 `data/local-activities.json`，
给 seed 活动补的图记在 `data/local-photos.json`，图片文件落在 `data/uploads`；
页面读取端会把三者合并，方便在没有 wrangler 的情况下调试。
这些路径都已加进 `.gitignore`，线上仍然只走 D1 + R2。

## 前端 `/import`

版面按「上传 → 结果 → 编辑」重新分组，两个主卡片等高（`items-stretch` + 内部 `mt-auto` 收口）：

- 整行上传条：拖拽区 + 「选择文件」/「载入示例」+ 当前文件名与点数。
- 左卡「解析预览」：轨迹地图、四组统计（总里程、爬升/最高海拔、均速/极速、平均/最大心率）、
  时间 / 温度 / 踏频 / 功率等细节，以及同路线匹配（勾选并入已有分组）。
- 右卡「活动信息」：活动名称 / 运动类型 / 日期 / 地点 / 描述、可选活动图片，
  底部是「确认导入并更新统计」。
- 整行「三步流程」：Strava 导出 → 本地解析 → 写入记录。
- 整行「批量导出 GPX」：搜索、全选、勾选后导出 zip。
- 解析和写入都是客户端调用上面的两个 API；成功后展示结果并提供「查看活动 / 继续导入」。
- 详情页「活动瞬间」所有人可见；主理人额外看到「添加照片」、照片上的删除按钮和大图里的删除操作。
  图片读取走 `/api/photos/[id]`，上传 / 删除都要求主理人身份。
- 未登录：`/import` 显示「403 · 暂无权限」卡片，只留一个口令框，不暴露任何站点内部信息。

## 顶栏口令入口

顶栏右侧有一个「口令」胶囊（`components/layout/AdminGate.tsx`）：

- 输入正确口令 → `POST /api/auth/login` 换签名 cookie，胶囊变成「主理人」，带一次解锁光圈 +
  toast；`router.refresh()` 让服务端重渲染，导航里的「导入 GPX」随之出现。
- 主理人菜单里可以跳到「导入 GPX / 批量导出 GPX」，也可以「清除口令」
  （`POST /api/auth/logout` 把 cookie 置空，立刻回到访客视图）。
- 权限判定始终在服务端：布局里的 `isAdmin()` 决定导航与入口，`/import` 页面再验一次。

## GPX 导出

- 主理人专属：单条导出按钮只在 `isAdmin()` 时渲染，接口本身也过 `guardAdmin()`（访客 401）。
- 导入确认时前端把原始文件一起上传，服务端存 R2 `gpx/<slug>/original.gpx`；
  导出直接返回这份字节，不抽稀、不剥离心率 / 时间，与导入文件一致。
- 服务端**只做流式转发**：`openGpxSource()` 把 R2 的 body 直接塞进 `Response`，
  不读 D1、不解析 `route_json`、不把整份 GPX 复制进 isolate 内存。
- 批量导出在 `/import#export`：勾选活动 → 浏览器按 4 并发逐条 `GET /api/tracks/[slug]/gpx`
  → 在浏览器里用 `lib/zip/store.ts` 打包 store 模式 zip（含「导出说明.txt」），
  过程中显示「正在取回 n/总数」，可取消。**没有服务端 zip 接口**——逐字节 CRC 在
  免费套餐 10ms CPU 预算内必然超限，这部分成本交给浏览器。

## Cloudflare 免费套餐的 CPU 预算

线上是 Workers 免费版（10ms CPU/请求，超了直接 Error 1102），新增功能的成本控制：

| 路径 | 每次请求的 CPU | 说明 |
| --- | --- | --- |
| 页面渲染（含布局） | 1 次 HMAC 验签（原生 crypto）+ R2 缓存读取 | `isAdmin()` 用 React `cache` 包住，布局与页面同请求只验一次；访客没有 cookie 时一次 crypto 都不做；签名比较是普通等长字符串比较 |
| 列表 / 详情 | 不变 | 仍读导入时算好的列或 R2 增量缓存，不碰 `route_json` |
| 单条 GPX 导出 | 接近 0 | 只做 R2 GET + 流式转发；历史数据才回落到 D1 重建 |
| 批量 GPX 导出 | 每条 ≈ 一次流式转发 | zip 与 CRC 在浏览器完成 |
| GPX 解析 / 预览 | 0 | 解析改在浏览器（`lib/gpx/preview.ts`），导入页不再调 `/api/activities/preview` |
| 导入确认 | 一次性管理操作 | 原文件以 `Blob.stream()` 写 R2，不做整份复制；服务端只做校验与落库 |

> 页面请求路径上不要再引入：全表扫描、`route_json` 解析、`describeRoute` 反查、
> 大 JSON 序列化，或任何对全部活动做 O(n) 计算的新逻辑。


## 隐私开关

历史版本在导出时提供「剥离心率 / 剥离时间 / 模糊起终点」三个开关；
现在导出改为「原样返回导入文件」，这三个开关不再出现在导出弹窗里，
需要脱敏时请在导入前先处理源文件。库内重建路径（`lib/gpx/build.ts`）仍保留这些能力，
默认全部关闭。


## 为什么不做自助注册

数据只有一个作者，多用户带来的鉴权、越权、配额问题都是纯成本。等真的需要多人时说一声，再上 Better Auth + D1。

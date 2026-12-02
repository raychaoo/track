# GPX 导入 · 只允许站主写入

## 结论

站点是**单作者 + 公开只读**：

- 访客：只能看 `总览 / 分析 / 全部轨迹 / 详情`，没有任何写入口，也没有账号系统。
- 站主：唯一持有 `ADMIN_TOKEN` 的人，可以进 `/import` 上传 GPX、删除活动、改标题与备注。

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

- 左栏：拖拽区 + 「选择文件」/「载入示例」+ 三步说明（Strava 导出 → 本地解析 → 写入记录）。
- 右栏「解析预览」：轨迹地图、可编辑的活动名称 / 运动类型 / 地点 / 日期 / 描述、
  可选活动图片、四组统计（总里程、爬升/最高海拔、均速/极速、平均/最大心率），
  以及「确认导入并更新统计」。
- 解析和写入都是客户端调用上面的两个 API；成功后展示结果并提供「查看活动 / 继续导入」。
- 详情页「活动瞬间」所有人可见；站主额外看到「添加照片」、照片上的删除按钮和大图里的删除操作。
  图片读取走 `/api/photos/[id]`，上传 / 删除都要求站主身份。
- 未登录：只显示一个 token 输入框，不暴露任何站点内部信息。

## 隐私开关

导入时可勾选：

- **剥离心率**：详情页不显示心率区与 TRIMP。
- **剥离时间**：不显示具体时分，只保留日期。
- **模糊起终点**：地图首尾各隐藏 200m，避免暴露住址。

这三项在 GPX 导出（后续功能）里同样复用，避免“导进来的数据又原样导出去”。

## 为什么不做自助注册

数据只有一个作者，多用户带来的鉴权、越权、配额问题都是纯成本。等真的需要多人时说一声，再上 Better Auth + D1。

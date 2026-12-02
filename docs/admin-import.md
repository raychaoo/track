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

## 导入流程（服务端）

```
POST /api/activities/import   (multipart/form-data, 最多 10 个文件 / 20MB)
├─ requireAdmin
├─ 逐个文件：
│   ├─ parseGpx(buffer) → { name, points[], durationSec, startTime }
│   ├─ 5 点中值滤波去海拔抖动 → 累计爬升
│   ├─ 抽稀 15m → route_json
│   ├─ 去重：同一 (开始时间 + 距离) 已存在则跳过，返回 skipped
│   ├─ 隐私选项：stripHr / stripTime / 起终点 200m 模糊
│   └─ INSERT INTO activities + import_jobs
└─ 异步触发天气回填（同一天只请求一次）
```

## 前端 `/import`

- 登录态下：拖拽区 + 文件列表（解析后的名称、距离、点数）+ 「写入」按钮。
- 未登录：只显示一个 token 输入框，不暴露任何站点内部信息。
- 导入结果用 shadcn 的 `sonner` toast 反馈：成功 N 条 / 跳过 M 条 / 失败 K 条（附原因）。

## 隐私开关

导入时可勾选：

- **剥离心率**：详情页不显示心率区与 TRIMP。
- **剥离时间**：不显示具体时分，只保留日期。
- **模糊起终点**：地图首尾各隐藏 200m，避免暴露住址。

这三项在 GPX 导出（后续功能）里同样复用，避免“导进来的数据又原样导出去”。

## 为什么不做自助注册

数据只有一个作者，多用户带来的鉴权、越权、配额问题都是纯成本。等真的需要多人时说一声，再上 Better Auth + D1。

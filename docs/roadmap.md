# 路线图

## 已完成

### 第 1 轮

- Next.js 16 + React 19 脚手架；Tailwind CSS 4 + shadcn/ui（组件源码入库，无 CSS Modules）。
- 设计 token 迁移到 `app/globals.css`；深浅色走 `data-theme` + `dark:` 变体。
- 数据层：`ActivityStore` 接口 + D1 adapter + 本地 seed adapter；`data/seed.json`（93 条活动 / 18k 点）。
- D1 schema、wrangler 配置、架构/天气/导入/海报文档。
- 页面：总览（KPI 面板 / 状态条 / 年度对比 / 运动分布 / 个人纪录 / 活跃日历 / 活动记录）、全部轨迹、详情。

### 第 2 轮

- **交互地图**：Leaflet + 高德瓦片 + WGS84→GCJ-02 纠偏，抽稀后自动框住主体路线（异地样本不拉飞视野）。
  总览「轨迹足迹」、全部轨迹页顶图、详情页单条路线都用同一套 `TrackMap`。
- **分析页**：效率因子 EF 趋势、12 周 TRIMP 负荷、心率区间分布（按点位折算时长）、地形分布（m/km 分桶）、探索范围。
- **天气上下文**：`scripts/backfill-weather.mjs` 打 Open-Meteo（ERA5 历史 + 近 5 天 forecast），
  93 条活动全部回填成功；详情页展示温度 / 现象 / 风 / 降水 / 日出日落；可导出 D1 SQL。
- **giscus**：详情页底部评论，跟随主题切换，未配置时降级为提示；两级开关（全局 + 单条活动）。
- **GPX 导入（主理人限定）**：HMAC 签名 cookie 登录 + `POST /api/activities/import`，
  解析 → 抽稀 15m → 中值滤波算爬升 → 写 D1 + 导入日志；`/import` 对访客只显示登录框。
- **D1 灌数**：`scripts/seed-d1.mjs` 把种子数据转成幂等 SQL。

## 待办

1. **海报长图**：模板待确认（见 `docs/poster-memo.md`），确认后用 satori/resvg 出 PNG 存 R2。
2. **部署**：`wrangler d1 create` → migrations → secrets（`ADMIN_TOKEN` / `SESSION_SECRET`）→ 构建前在 `.env.local` 或 CI 环境里设好 giscus 的 `NEXT_PUBLIC_*`（构建期内联进产物，Worker 的 vars/secrets 不生效）→ `npm run cf:deploy` → 绑自定义域。
3. **R2 照片**：`activity_photos` 表已就绪，缺上传接口与详情页相册。
4. **GPX 导出**：带隐私裁剪（去心率 / 去时间 / 起终点模糊）。
5. **装备管理**：里程阈值 + 维护提醒。
6. **测试**：Playwright 冒烟（总览/分析/列表/详情/主题/筛选/登录）+ 解析器单测。
7. **性能**：探索网格计算（9 万点去重）目前每请求现算，后续落表缓存。

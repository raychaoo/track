# 路线图

## 已完成（本轮）

- Next.js 16 + React 19 脚手架，Tailwind 4 + shadcn/ui（组件源码入库）。
- 设计 token 迁移到 `app/globals.css`（CSS 变量 + `@theme inline`），深浅色走 `data-theme`。
- 数据层：`ActivityStore` 接口 + D1 adapter + 本地 seed adapter；`data/seed.json` 从原型数据归一化。
- D1 schema（activities / activity_weather / activity_photos / import_jobs）与 wrangler 配置。
- 页面：总览（KPI 深色面板 + 训练状态条 + 年度对比 + 运动分布 + 个人纪录 + 活跃日历）、全部轨迹、单条详情。
- 主题切换、筛选（年份 / 运动类型）、构建通过。

## 进行中

- 总览页补齐「轨迹足迹地图」与「活动记录」两块，对齐原型。
- GPX 导入（登录 + 解析 + 写 D1）与 `/import` 页面。

## 待办

1. **分析页**（EF 趋势、TRIMP 12 周负荷、心率区间金字塔、爬坡密度、能力散点、探索网格、城市足迹）。
2. **交互地图**：Leaflet + 高德瓦片（WGS84→GCJ-02 转换），全部轨迹 / 单条详情 / 地图筛选。
3. **天气回填**：见 `docs/weather.md`。
4. **giscus 评论**：详情页底部，仓库 Discussions 绑定。
5. **分享长图 / 海报**：见 `docs/poster-memo.md`（等模板确认）。
6. **GPX 导出**：带隐私裁剪（去心率 / 去时间）。
7. **装备管理**：里程阈值 + 维护提醒。
8. **部署**：`wrangler d1 create` → migrations → secrets → `cf:deploy`，绑定自定义域。
9. **测试**：Playwright 冒烟（总览/列表/详情/主题/筛选）+ D1 适配器的单测。

# Strava 导入报告

生成时间：2026-12-03T00:52:40.399Z
数据源：Strava 账号 `154712934`（通过浏览器会话抓取，未使用付费 API）

## 规模

| 指标 | 数值 |
| --- | --- |
| 活动总数 | 82 |
| 轨迹点（抽稀后） | 66,046 |
| 总里程 | 2848.4 km |
| 时间跨度 | 2023-10-05 → 2026-11-28 |
| 照片 | 22 张 / 8 条活动 |
| 带说明的活动 | 4 |
| 无轨迹活动（室内/动感单车） | 14 |

## 类型分布

| Strava 类型 | 条数 |
| --- | --- |
| Ride | 76 |
| Walk | 6 |

映射规则：`Ride → cycling`、`Walk → hiking`。Workout / Swim / WeightTraining / Hike 未导入。

## 站点运动分布

| sport | 条数 |
| --- | --- |
| cycling | 76 |
| hiking | 6 |

## 指标口径来源

| 来源 | 条数 | 说明 |
| --- | --- | --- |
| Strava 流数据 | 82 |

- **Strava 流数据**：逐点 `distance` / `velocity_smooth` / `grade_smooth` / `heartrate`，指标与 Strava 完全一致。
- **GPX 兜底**：`export_gpx` 导出的官方轨迹。距离/时间/爬升仍取活动记录，**最大速度为 ±3 点窗口推算**，与 Strava 真值平均偏差 6.8%、最差 18.9%。

## 与 Strava 页面的一致性

对比页面可见字段（距离 / 移动时间 / 总耗时 / 爬升 / 卡路里 / 心率 / 最大速度）：

- 可核对字段 **243** 项，一致 **243** 项
- 全部一致 ✅

## 待办

1. **升级为精确值**：strava 的 `streams` 接口受限流影响，以下 0 条暂用 GPX 兜底，额度恢复后执行：
   ```powershell
   node scripts/strava-import.mjs --stage streams
   node scripts/strava-import.mjs --stage build
   node scripts/strava-to-seed.mjs && node scripts/seed-d1.mjs
   ```
   受影响活动：
2. **上线**（需确认）：
   ```powershell
   node scripts/strava-photos-to-r2.mjs --remote
   node node_modules/wrangler/bin/wrangler.js d1 execute track-db --remote --file=data/seed.sql
   ```

## 复现流程

```powershell
node scripts/strava-import.mjs --stage index     # 活动索引
node scripts/strava-import.mjs --stage streams   # 官方流数据（推荐）
node scripts/strava-import.mjs --stage pages     # 详情页：照片 / 卡路里 / 设备
node scripts/strava-import.mjs --stage photos    # 下载照片
node scripts/strava-import.mjs --stage gpx       # 流数据受限时的兜底
node scripts/strava-import.mjs --stage build     # 归一化
node scripts/strava-to-seed.mjs                  # → data/seed.json
node scripts/seed-d1.mjs                         # → data/seed.sql
node scripts/strava-verify.mjs                   # 口径校验
node scripts/strava-report.mjs                   # 本报告
```

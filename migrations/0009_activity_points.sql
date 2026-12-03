-- 数据层重构 · 阶段 0：只加列，不改任何现有列，旧代码继续可跑。
--
-- 目的：把「列表页要读的大 JSON」换成三类预计算结果 + 一个 R2 指针。
--   splits_json  1/5/10 km 分段的紧凑数组（详情页不再逐点切分）
--   points_key   全量点对象在 R2 的 key（详情页 / 导出重建按需取）
--   outline      地图轮廓，polyline 编码（列表页不再解析 overview_json）
--   cells        100m 探索网格，base64(Int32 对)（探索统计不再遍历全量点）
--
-- 旧列 route_json / overview_json 留到 migrations/0010 再删，
-- 那时导入、列表页、详情页都已经切到新字段。

ALTER TABLE activities ADD COLUMN splits_json TEXT;
ALTER TABLE activities ADD COLUMN points_key TEXT;
ALTER TABLE activities ADD COLUMN outline TEXT;
ALTER TABLE activities ADD COLUMN cells TEXT;

-- 同一条路线用 route_group 归组：导入时按「起点 ≤600m、距离 ±15%、同运动类型」
-- 找已有分组，命中就继承它的 id，否则新建一个。
--
-- 这样详情页「同路线对比」只需 WHERE route_group = ?，不用再把所有轨迹读出来算，
-- 也不再受导入顺序影响（后来导入的活动天然和先前的归到同一组）。
ALTER TABLE activities ADD COLUMN route_group TEXT;
CREATE INDEX IF NOT EXISTS idx_activities_route_group ON activities(route_group);

-- 列表页需要的派生数据都在导入时算好，页面只读列。
--
-- route_json 是 ~30 倍体积：82 条活动合计约 2.6MB，解析一次就要 10~20ms CPU，
-- 而免费版 Workers 单请求只有 10ms 配额。改成读下面这几列后，
-- 列表页 / 详情页都不再需要 route_json（详情页只读被查看的那一条）。
ALTER TABLE activities ADD COLUMN point_count INTEGER;
ALTER TABLE activities ADD COLUMN start_lat REAL;
ALTER TABLE activities ADD COLUMN start_lon REAL;
ALTER TABLE activities ADD COLUMN overview_json TEXT;

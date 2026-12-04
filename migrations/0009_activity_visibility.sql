-- 站长可以逐条切换轨迹是否公开可见。
--
-- 默认 1（可见），历史数据不需要回填。
-- 过滤 / 统计口径全部在客户端做，服务端只负责把这个标记读出来。
ALTER TABLE activities ADD COLUMN visible INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_activities_visible ON activities (visible, started_at DESC);

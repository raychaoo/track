-- 站长按活动配置起 / 终点的隐私裁剪距离（米，100m 步进，0 = 不裁剪）。
--
-- 位置在客户端按直线距离计算，服务端只存配置。
ALTER TABLE activities ADD COLUMN hide_start_m INTEGER NOT NULL DEFAULT 0;
ALTER TABLE activities ADD COLUMN hide_end_m INTEGER NOT NULL DEFAULT 0;

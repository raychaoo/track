-- 路线相似度签名：按里程等距重采样的 96 个经纬度点（约 1.5KB/条）。
--
-- 归组规则从「起点 600m 内 + 距离 ±15%」改成「逐点相似度 ≥95%」，
-- 这样绕路、掉头、同一起点但不同线路不会被误判成同一组。
-- 原始几何仍完整保存在 overview_json / route_json 里，这一列只用于比对。
ALTER TABLE activities ADD COLUMN route_sig_json TEXT;

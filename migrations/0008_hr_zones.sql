-- 每条活动的心率区间秒数（按区间顺序的数组），导入时算好。
-- /insights 之前要为了算区间把 82 条 route_json 全读出来（2.6MB，10~20ms CPU）。
ALTER TABLE activities ADD COLUMN hr_zones_json TEXT;
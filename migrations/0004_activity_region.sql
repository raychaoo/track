-- 省份 / 城市归属在导入时算好，列表页与详情页只读不算。
--
-- describeRoute() 要逐点在 369 个城市的多边形里反查，实测 82 条轨迹约 46–83ms CPU，
-- 而免费版 Workers 单请求只有 10ms 配额 —— 放在请求路径上必然偶发 Error 1102
-- （冷 isolate 的第一次请求付满成本）。写进这一列后，读取只是 JSON.parse 一个几百字节的字符串。
ALTER TABLE activities ADD COLUMN region_json TEXT;

-- 数据层重构 · 阶段 C：代码已全部切到 points_key / outline / cells，
-- 这两列不再被任何读写路径引用，删掉它们。
--
-- 前置条件（缺一不可）：
--   1. 详情页已改为浏览器按 points_key 取 R2 全量点；
--   2. 列表页只读 outline / cells，不再解析 overview_json；
--   3. 导入 / 重建脚本已不再写这两列。
--
-- 删列后无法回滚到「从 D1 读轨迹」的旧版本，开发期数据可清库重导，接受。
-- SQLite 3.35+ 支持 DROP COLUMN（本地 --local 已演练通过）。

ALTER TABLE activities DROP COLUMN route_json;
ALTER TABLE activities DROP COLUMN overview_json;

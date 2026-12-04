-- 评论开关：全局（settings）+ 单条活动（activities.comments_enabled）。
--
-- 两层是「与」的关系：全站总开关关掉时，任何活动都不渲染评论区；
-- 单条关闭只影响这一条详情页。默认都开，历史数据不需要回填（DEFAULT 1）。
--
-- 注意：D1 的 ALTER TABLE 不支持 IF NOT EXISTS，这个文件只能执行一次。
ALTER TABLE activities ADD COLUMN comments_enabled INTEGER NOT NULL DEFAULT 1;

-- 站点级配置：主键单行查询，详情页每次渲染多读一行，不进列表 / 统计。
-- value 用字符串存，以后加别的开关不用再开表。
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO settings (key, value) VALUES ('comments_enabled', '1');

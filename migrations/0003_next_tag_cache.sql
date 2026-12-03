-- OpenNext 的 D1 tag cache（revalidateTag 落库用）。
-- 列名与类型来自 @opennextjs/cloudflare 的 d1-next-tag-cache 实现：
--   INSERT INTO revalidations (tag, revalidatedAt, stale, expire) VALUES (?, ?, ?, ?)
--   SELECT tag, revalidatedAt, stale, expire FROM revalidations WHERE tag IN (...)
CREATE TABLE IF NOT EXISTS revalidations (
  tag TEXT PRIMARY KEY,
  revalidatedAt INTEGER NOT NULL,
  stale INTEGER,
  expire INTEGER
);

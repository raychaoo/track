-- Track · D1 schema
-- 一条活动 = 一次骑行/徒步；轨迹点以 JSON 压缩存储在 activities.route_json 里。
-- 体量再大就把 route_json 换成 R2 对象（见 docs/architecture.md 的演进说明）。

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS activities (
  id               TEXT PRIMARY KEY,
  slug             TEXT NOT NULL UNIQUE,
  title            TEXT NOT NULL,
  sport            TEXT NOT NULL CHECK (sport IN ('cycling', 'hiking', 'other')),
  started_at       TEXT NOT NULL,
  location         TEXT,
  distance_km      REAL NOT NULL,
  duration_sec     INTEGER NOT NULL,
  elapsed_sec      INTEGER,
  elevation_gain_m REAL,
  max_altitude_m   REAL,
  avg_speed_kmh    REAL,
  max_speed_kmh    REAL,
  avg_hr           INTEGER,
  max_hr           INTEGER,
  calories         INTEGER,
  source           TEXT NOT NULL,
  notes            TEXT,
  route_json       TEXT NOT NULL,
  bounds_json      TEXT NOT NULL,
  preview          TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_activities_started ON activities (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_activities_sport ON activities (sport, started_at DESC);

CREATE TABLE IF NOT EXISTS activity_weather (
  activity_id         TEXT PRIMARY KEY REFERENCES activities (id) ON DELETE CASCADE,
  date                TEXT NOT NULL,
  temp_max_c          REAL,
  temp_min_c          REAL,
  temp_mean_c         REAL,
  precipitation_mm    REAL,
  precipitation_hours REAL,
  wind_max_kmh        REAL,
  weather_code        INTEGER,
  sunrise             TEXT,
  sunset              TEXT,
  fetched_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_photos (
  id          TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activities (id) ON DELETE CASCADE,
  r2_key      TEXT NOT NULL,
  caption     TEXT,
  width       INTEGER,
  height      INTEGER,
  taken_at    TEXT,
  sort        INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_photos_activity ON activity_photos (activity_id, sort);

-- 每次导入留痕，方便排查“哪次导入产生了哪条活动”
CREATE TABLE IF NOT EXISTS import_jobs (
  id          TEXT PRIMARY KEY,
  filename    TEXT NOT NULL,
  activity_id TEXT,
  status      TEXT NOT NULL CHECK (status IN ('pending', 'ok', 'error')),
  message     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

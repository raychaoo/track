-- GPX metadata / sensor summaries that used to be dropped on import.
-- SQLite allows one ADD COLUMN per ALTER TABLE, so keep them separate.

ALTER TABLE activities ADD COLUMN ended_at TEXT;
ALTER TABLE activities ADD COLUMN descent_m REAL;
ALTER TABLE activities ADD COLUMN min_altitude_m REAL;
ALTER TABLE activities ADD COLUMN avg_temp_c REAL;
ALTER TABLE activities ADD COLUMN min_temp_c REAL;
ALTER TABLE activities ADD COLUMN max_temp_c REAL;
ALTER TABLE activities ADD COLUMN avg_cadence REAL;
ALTER TABLE activities ADD COLUMN max_cadence INTEGER;
ALTER TABLE activities ADD COLUMN avg_power REAL;
ALTER TABLE activities ADD COLUMN max_power INTEGER;
ALTER TABLE activities ADD COLUMN gpx_creator TEXT;
ALTER TABLE activities ADD COLUMN gpx_name TEXT;
ALTER TABLE activities ADD COLUMN gpx_type TEXT;

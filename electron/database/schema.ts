/**
 * SQLite schema & metadata cache repository contract (scheduled for Milestone 2).
 * Keeping database abstraction separate from UI and media services.
 */
export const DATABASE_SCHEMA_VERSION = 1;

export const MEDIA_CACHE_SQL_SCHEMA = `
CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  file_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  duration_seconds REAL NOT NULL,
  width INTEGER,
  height INTEGER,
  fps REAL,
  audio_channels INTEGER,
  sample_rate INTEGER,
  codec TEXT,
  file_size INTEGER NOT NULL,
  thumbnail_path TEXT,
  proxy_path TEXT,
  proxy_status TEXT NOT NULL DEFAULT 'none',
  imported_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recent_projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  file_path TEXT NOT NULL UNIQUE,
  last_opened_at TEXT NOT NULL
);
`;

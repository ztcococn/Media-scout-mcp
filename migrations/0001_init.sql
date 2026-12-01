-- D1 schema for media-scout-mcp configuration and admin probe rate-limiting

CREATE TABLE IF NOT EXISTS provider_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS admin_probe_throttle (
  source TEXT PRIMARY KEY,
  last_probed_at INTEGER NOT NULL
);

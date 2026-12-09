-- Run this complete schema in the Cloudflare D1 database before deploying the Worker.
CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_id TEXT NOT NULL UNIQUE,
  team_name TEXT NOT NULL,
  college TEXT NOT NULL,
  leader_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  members_json TEXT NOT NULL,
  payers_json TEXT NOT NULL DEFAULT '[]',
  paid_members_json TEXT NOT NULL DEFAULT '[]',
  tracking_code_hash TEXT NOT NULL DEFAULT '',
  notes TEXT DEFAULT '',
  consent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'TEAM_ENTRY_SAVED'
);
CREATE INDEX IF NOT EXISTS idx_registrations_created_at ON registrations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_registrations_email ON registrations(email);
CREATE TABLE IF NOT EXISTS event_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  event_date TEXT NOT NULL DEFAULT '',
  venue TEXT NOT NULL DEFAULT '',
  registration_status TEXT NOT NULL DEFAULT 'closed',
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO event_settings (id, event_date, venue, registration_status, updated_at)
VALUES (1, '', '', 'closed', datetime('now'));

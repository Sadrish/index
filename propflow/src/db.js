const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = process.env.PROPFLOW_DB || path.join(__dirname, '..', 'data.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  company       TEXT DEFAULT '',
  plan          TEXT DEFAULT 'pro',
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS properties (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  address     TEXT NOT NULL,
  city        TEXT NOT NULL,
  state       TEXT NOT NULL,
  zip         TEXT DEFAULT '',
  price       INTEGER NOT NULL,
  beds        INTEGER DEFAULT 0,
  baths       REAL DEFAULT 0,
  sqft        INTEGER DEFAULT 0,
  type        TEXT DEFAULT 'House',
  status      TEXT DEFAULT 'For Sale',
  description TEXT DEFAULT '',
  features    TEXT DEFAULT '',
  image_url   TEXT DEFAULT '',
  open_house  TEXT DEFAULT '',
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS social_accounts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform     TEXT NOT NULL,
  handle       TEXT NOT NULL,
  status       TEXT DEFAULT 'connected',
  mode         TEXT DEFAULT 'demo',
  connected_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, platform)
);

CREATE TABLE IF NOT EXISTS posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id  INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  template_id  TEXT NOT NULL,
  scheduled_at TEXT,
  status       TEXT DEFAULT 'draft',
  created_at   TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS post_targets (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id      INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  platform     TEXT NOT NULL,
  caption      TEXT NOT NULL,
  status       TEXT DEFAULT 'pending',
  external_url TEXT DEFAULT '',
  error        TEXT DEFAULT '',
  posted_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_properties_user ON properties(user_id);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id);
CREATE INDEX IF NOT EXISTS idx_posts_sched ON posts(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_targets_post ON post_targets(post_id);
`);

module.exports = db;

-- Routine database (Cloudflare D1). Applied by CI with `wrangler d1 migrations apply`.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, provider TEXT NOT NULL, sub TEXT NOT NULL, email TEXT, name TEXT,
  created INTEGER NOT NULL, last_seen INTEGER, UNIQUE(provider, sub));
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, ua TEXT);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS login_req (rid TEXT PRIMARY KEY, token TEXT, exp INTEGER NOT NULL);
-- each user's app data, gzipped JSON, with a revision number for safe syncing between devices
CREATE TABLE IF NOT EXISTS docs (user_id TEXT PRIMARY KEY, rev INTEGER NOT NULL, data BLOB NOT NULL, size INTEGER, updated INTEGER NOT NULL, device TEXT);
CREATE TABLE IF NOT EXISTS doc_snapshots (user_id TEXT NOT NULL, day TEXT NOT NULL, rev INTEGER, data BLOB NOT NULL, PRIMARY KEY(user_id, day));
CREATE TABLE IF NOT EXISTS rate (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS push_jobs (id TEXT PRIMARY KEY, at INTEGER NOT NULL, ep TEXT NOT NULL, msg TEXT NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS push_jobs_at ON push_jobs(at);
CREATE TABLE IF NOT EXISTS push_msgs (eph TEXT PRIMARY KEY, msg TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS errors (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, uid TEXT, ver TEXT, msg TEXT, stack TEXT, ua TEXT, view TEXT);
CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT NOT NULL);

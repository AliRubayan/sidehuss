-- Same food text → same numbers (and cheaper): AI food answers are cached for 30 days.
CREATE TABLE IF NOT EXISTS ai_cache (k TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL);

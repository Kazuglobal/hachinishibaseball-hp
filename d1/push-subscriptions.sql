CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint TEXT NOT NULL UNIQUE CHECK(length(endpoint) BETWEEN 16 AND 2048),
  p256dh TEXT NOT NULL CHECK(length(p256dh) BETWEEN 20 AND 256),
  auth TEXT NOT NULL CHECK(length(auth) BETWEEN 10 AND 128),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_subscriptions_updated_idx ON push_subscriptions(updated_at DESC);

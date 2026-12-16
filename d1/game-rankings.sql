CREATE TABLE IF NOT EXISTS game_rankings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL UNIQUE CHECK(length(run_id) = 36),
  game TEXT NOT NULL CHECK(game IN ('homerun', 'pitching', 'catch')),
  nickname TEXT NOT NULL CHECK(length(nickname) BETWEEN 1 AND 20),
  score INTEGER NOT NULL CHECK(typeof(score) = 'integer' AND score BETWEEN 0 AND 100000),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS game_rankings_top_idx ON game_rankings(game, score DESC, id ASC);

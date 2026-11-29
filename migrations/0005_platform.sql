-- PlayBonkRoyale platform: per-day scores (daily, weekly, monthly boards and challenges), verified
-- run tickets, challenge claims and anonymous usage counts.

ALTER TABLE scores ADD COLUMN wins INTEGER NOT NULL DEFAULT 0;

CREATE TABLE daily_scores (
  day        TEXT    NOT NULL,
  game       TEXT    NOT NULL,
  user_id    INTEGER NOT NULL,
  best       INTEGER NOT NULL DEFAULT 0,
  plays      INTEGER NOT NULL DEFAULT 0,
  wins       INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (day, game, user_id)
);
CREATE INDEX idx_daily_board ON daily_scores (game, day, best DESC);
CREATE INDEX idx_daily_user ON daily_scores (user_id, day);

-- A ticket for one run: issued when a game starts, consumed when its result arrives.
CREATE TABLE runs (
  id         TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  game       TEXT    NOT NULL,
  seed       INTEGER NOT NULL,
  mode       TEXT    NOT NULL DEFAULT '',
  level      INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL
);
CREATE INDEX idx_runs_user ON runs (user_id, started_at);

CREATE TABLE claims (
  user_id   INTEGER NOT NULL,
  day       TEXT    NOT NULL,
  challenge TEXT    NOT NULL,
  PRIMARY KEY (user_id, day, challenge)
);

-- Counts only: no user ids, no IP addresses.
CREATE TABLE metrics (
  day      TEXT    NOT NULL,
  name     TEXT    NOT NULL,
  game     TEXT    NOT NULL DEFAULT '',
  device   TEXT    NOT NULL DEFAULT '',
  count    INTEGER NOT NULL DEFAULT 0,
  total_ms INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name, game, device)
);

-- Earlier versions left scores and saves behind when an account was deleted. Remove those leftovers.
DELETE FROM scores WHERE user_id NOT IN (SELECT id FROM users);
DELETE FROM game_saves WHERE user_id NOT IN (SELECT id FROM users);

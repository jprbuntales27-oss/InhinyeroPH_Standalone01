-- Forum moderation: the board (categories) admins and moderators edit, pinned discussions, and a moderation log.

-- The board's category tree as JSON (one row). With no row, the Worker uses its built-in FORUM_TREE.
CREATE TABLE IF NOT EXISTS forum_board (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  tree       TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);

-- Pinned discussions are listed first in their category (pinned_at: when; NULL when not pinned).
ALTER TABLE forum_threads ADD COLUMN pinned_at INTEGER;

-- Every moderator action: board changes, pin, close, move, rename, delete, bulk actions and report decisions.
CREATE TABLE IF NOT EXISTS forum_modlog (
  id         TEXT PRIMARY KEY,
  actor_id   TEXT NOT NULL,
  action     TEXT NOT NULL,
  target     TEXT NOT NULL DEFAULT '',
  detail     TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS forum_modlog_created ON forum_modlog(created_at);

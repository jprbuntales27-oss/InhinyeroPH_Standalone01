-- Engineering Tools are Upcoming until an admin enables them (/admin → Engineering Tools). A tool with no row
-- here is Upcoming, so tools added in a new build start as Upcoming.
CREATE TABLE tool_status (
  tool_id    TEXT PRIMARY KEY,
  live       INTEGER NOT NULL DEFAULT 0,
  enabled_at INTEGER,
  changed_at INTEGER NOT NULL,
  changed_by TEXT,
  post_id    TEXT
);
-- The feed post that announced a tool links straight to it (one id) or to Engineering Tools (several).
ALTER TABLE feed_posts ADD COLUMN tool_ref TEXT;

-- Engineering tools already announced in the feed. The Worker compares /tools-manifest.json (written by the build)
-- with this table and posts a feed announcement for each new tool. The first check only records the current list.
CREATE TABLE feed_tool_announcements (
  tool_id    TEXT PRIMARY KEY,
  name       TEXT NOT NULL DEFAULT '',
  post_id    TEXT,
  created_at INTEGER NOT NULL
);

-- Reactions on feed comments (one per member per comment, like post reactions).
CREATE TABLE feed_comment_reactions (
  comment_id TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'like',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX feed_comment_reactions_user ON feed_comment_reactions(user_id);

-- When the member last had the site open (updated by the live check at most once a minute). Drives "online now".
ALTER TABLE users ADD COLUMN last_seen_at INTEGER;

-- Group chats ("Engineering Circles") in Messages. A group thread keeps user_a = its own id and user_b = 'group',
-- so the one-to-one UNIQUE (user_a, user_b) still holds; its members are in dm_members.
ALTER TABLE dm_threads ADD COLUMN is_group INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dm_threads ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE dm_threads ADD COLUMN created_by TEXT;
CREATE TABLE dm_members (
  thread_id TEXT NOT NULL,
  user_id   TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (thread_id, user_id)
);
CREATE INDEX dm_members_user ON dm_members(user_id);

-- Badges set by admins: {"add": [...ids], "remove": [...ids]}. "add" always shows a badge (assigned); "remove" hides a
-- badge the member would otherwise earn from activity. Kept apart from the profile, so profile edits never touch it.
ALTER TABLE users ADD COLUMN badges TEXT NOT NULL DEFAULT '{}';

-- Reactions on Messages (one emoji per member per message, like Messenger).
CREATE TABLE dm_reactions (
  message_id TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  emoji      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
);

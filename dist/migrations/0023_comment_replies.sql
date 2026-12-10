-- Replies to feed comments (one level, like Facebook): parent_id is the top-level comment replied to.
ALTER TABLE feed_comments ADD COLUMN parent_id TEXT;
CREATE INDEX feed_comments_parent ON feed_comments(parent_id);

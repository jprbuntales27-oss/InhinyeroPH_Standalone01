-- Share now / Share with a comment: a feed post that shares another post. repost_id is the shared post
-- (always the original, never another share). The share's own body is the optional comment.
ALTER TABLE feed_posts ADD COLUMN repost_id TEXT;
CREATE INDEX idx_feed_posts_repost ON feed_posts(repost_id) WHERE repost_id IS NOT NULL;

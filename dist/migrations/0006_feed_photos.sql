-- Photos on home feed posts. The browser shrinks each photo (at most 1600 px on the long side, JPEG) before upload,
-- so a photo is usually 150-500 KB and always under 1.5 MB, which fits in a D1 row.
-- A photo is uploaded first (post_id NULL) and attached when the post is created; only attached photos of posts that
-- are not deleted are served.
CREATE TABLE feed_photos (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  post_id    TEXT,
  mime       TEXT NOT NULL,
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  bytes      INTEGER NOT NULL,
  data       BLOB NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX feed_photos_post ON feed_photos(post_id);
CREATE INDEX feed_photos_owner ON feed_photos(owner_id, created_at);

ALTER TABLE feed_posts ADD COLUMN photo_id TEXT;
ALTER TABLE feed_posts ADD COLUMN photo_w INTEGER;
ALTER TABLE feed_posts ADD COLUMN photo_h INTEGER;

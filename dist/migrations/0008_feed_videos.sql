-- Videos on home feed posts. The video file itself lives in the R2 bucket bound as MEDIA (key "videos/<id>");
-- this table holds who uploaded it and which post it belongs to. The poster frame is a row in feed_photos.
-- Like photos, a video is uploaded first (post_id NULL) and attached when the post is created; only attached videos of
-- posts that are not deleted are served.
CREATE TABLE feed_videos (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  post_id    TEXT,
  mime       TEXT NOT NULL,
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  duration   REAL NOT NULL DEFAULT 0,
  bytes      INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX feed_videos_post ON feed_videos(post_id);
CREATE INDEX feed_videos_owner ON feed_videos(owner_id, created_at);

ALTER TABLE feed_posts ADD COLUMN video_id TEXT;
ALTER TABLE feed_posts ADD COLUMN video_w INTEGER;
ALTER TABLE feed_posts ADD COLUMN video_h INTEGER;
ALTER TABLE feed_posts ADD COLUMN video_poster TEXT;

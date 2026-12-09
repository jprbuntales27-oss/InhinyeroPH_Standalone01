-- Photos and videos sent in private messages. The file lives in the R2 bucket bound as MEDIA (key "dm/<id>").
-- Like feed media, a file is uploaded first (message_id NULL) and attached when the message is sent; it is served only
-- to members of that conversation, and only while the message is not removed.
CREATE TABLE dm_media (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  message_id TEXT,
  kind       TEXT NOT NULL,           -- 'photo' or 'video'
  mime       TEXT NOT NULL,
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  duration   REAL NOT NULL DEFAULT 0,
  bytes      INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX dm_media_message ON dm_media(message_id);
CREATE INDEX dm_media_owner ON dm_media(owner_id, created_at);

ALTER TABLE dm_messages ADD COLUMN media_id TEXT;
ALTER TABLE dm_messages ADD COLUMN media_kind TEXT;
ALTER TABLE dm_messages ADD COLUMN media_w INTEGER;
ALTER TABLE dm_messages ADD COLUMN media_h INTEGER;

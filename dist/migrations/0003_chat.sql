-- Members chat: one row per message. Rooms are a fixed list in the Worker.
-- updated_at changes when a message is deleted, so clients polling "changes since" also learn about deletions.
CREATE TABLE chat_messages (
  id         TEXT PRIMARY KEY,
  room       TEXT NOT NULL,
  author_id  TEXT NOT NULL,
  body       TEXT NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  deleted_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX chat_room_created ON chat_messages(room, created_at);
CREATE INDEX chat_room_updated ON chat_messages(room, updated_at);

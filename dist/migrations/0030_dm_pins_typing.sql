-- Messenger: pinned messages, forwarded messages and "typing…".
-- A pinned message shows in a bar at the top of the conversation for everyone in it (worker: /api/dm/messages/:id/pin).
ALTER TABLE dm_messages ADD COLUMN pinned_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dm_messages ADD COLUMN pinned_by TEXT;
CREATE INDEX dm_messages_pinned ON dm_messages(thread_id, pinned_at) WHERE pinned_at > 0;

-- A forwarded copy of a message is marked, and shows "Forwarded" above it (worker: POST /api/dm/messages with forward).
ALTER TABLE dm_messages ADD COLUMN forwarded INTEGER NOT NULL DEFAULT 0;

-- Who is typing in which conversation, and when they last pressed a key (worker: /api/dm/typing). A row older than a few
-- seconds means they stopped; rows are replaced, never piled up.
CREATE TABLE dm_typing (
  thread_id TEXT NOT NULL,
  user_id   TEXT NOT NULL,
  at        INTEGER NOT NULL,
  PRIMARY KEY (thread_id, user_id)
) WITHOUT ROWID;

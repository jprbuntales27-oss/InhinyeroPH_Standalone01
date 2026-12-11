-- Messenger: pinned chats. A member can pin a conversation (a person or a group) so it stays at the top of their
-- chat list. Pins are per member: the other person's list is not affected (worker: POST /api/dm/threads/:id/pin).
CREATE TABLE dm_thread_pins (
  thread_id TEXT NOT NULL,
  user_id   TEXT NOT NULL,
  pinned_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, thread_id)
) WITHOUT ROWID;

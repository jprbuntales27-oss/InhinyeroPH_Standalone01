-- Editing a direct message: edited_at marks it "Edited" (an edit sends the message again, so created_at moves too).
ALTER TABLE dm_messages ADD COLUMN edited_at INTEGER;

-- "Delete conversation" is for one member only: messages up to cleared_at are hidden from them, and the
-- conversation comes back to their list when a newer message arrives. The other people keep everything.
CREATE TABLE dm_cleared (
  thread_id  TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  cleared_at INTEGER NOT NULL,
  PRIMARY KEY (thread_id, user_id)
);

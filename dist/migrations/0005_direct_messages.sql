-- Direct messages: private one-to-one conversations between members (the Messenger-style chat).
-- A thread holds exactly two members; user_a is always the smaller account id, so each pair has one thread.
CREATE TABLE dm_threads (
  id              TEXT PRIMARY KEY,
  user_a          TEXT NOT NULL,
  user_b          TEXT NOT NULL,
  last_message_at INTEGER NOT NULL,
  created_at      INTEGER NOT NULL,
  UNIQUE (user_a, user_b)
);
CREATE INDEX dm_threads_a ON dm_threads(user_a, last_message_at);
CREATE INDEX dm_threads_b ON dm_threads(user_b, last_message_at);

-- updated_at changes when a message is removed, so a client polling "changes since" also learns about removals.
CREATE TABLE dm_messages (
  id         TEXT PRIMARY KEY,
  thread_id  TEXT NOT NULL,
  sender_id  TEXT NOT NULL,
  body       TEXT NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX dm_messages_thread_created ON dm_messages(thread_id, created_at);
CREATE INDEX dm_messages_thread_updated ON dm_messages(thread_id, updated_at);

-- How far each member has read in each thread: drives unread counts and the "Seen" mark.
CREATE TABLE dm_reads (
  thread_id    TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  last_read_at INTEGER NOT NULL,
  PRIMARY KEY (thread_id, user_id)
);

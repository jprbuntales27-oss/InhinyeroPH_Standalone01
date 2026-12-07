-- Forum: threads, replies, helpful votes and moderation reports.
-- author_id has no foreign key on purpose: when an account is deleted its posts stay, shown as "Former member".
CREATE TABLE forum_threads (
  id                TEXT PRIMARY KEY,
  author_id         TEXT NOT NULL,
  forum             TEXT NOT NULL,
  sub               TEXT NOT NULL,
  title             TEXT NOT NULL,
  body              TEXT NOT NULL,
  standard          TEXT NOT NULL DEFAULT '',
  tags              TEXT NOT NULL DEFAULT '[]',  -- JSON array of strings
  stage             TEXT NOT NULL DEFAULT '',
  jurisdiction      TEXT NOT NULL DEFAULT '',
  params            TEXT NOT NULL DEFAULT '',
  closed            INTEGER NOT NULL DEFAULT 0,
  accepted_reply_id TEXT,
  views             INTEGER NOT NULL DEFAULT 0,
  deleted           INTEGER NOT NULL DEFAULT 0,
  deleted_by        TEXT,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);
CREATE INDEX forum_threads_created ON forum_threads(deleted, created_at);
CREATE INDEX forum_threads_author ON forum_threads(author_id);

CREATE TABLE forum_replies (
  id         TEXT PRIMARY KEY,
  thread_id  TEXT NOT NULL REFERENCES forum_threads(id),
  author_id  TEXT NOT NULL,
  text       TEXT NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  deleted_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX forum_replies_thread ON forum_replies(thread_id, created_at);
CREATE INDEX forum_replies_author ON forum_replies(author_id);

CREATE TABLE forum_votes (
  reply_id   TEXT NOT NULL REFERENCES forum_replies(id),
  user_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (reply_id, user_id)
);

CREATE TABLE forum_reports (
  id          TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  target_type TEXT NOT NULL,                   -- thread | reply
  target_id   TEXT NOT NULL,
  label       TEXT NOT NULL,                   -- what the reporter saw, e.g. "reply by Ana Reyes"
  reason      TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open',    -- open | dismissed | removed
  resolved_by TEXT,
  created_at  INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE INDEX forum_reports_status ON forum_reports(status, created_at);

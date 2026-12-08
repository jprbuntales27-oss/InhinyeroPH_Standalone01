-- Connections between members (like LinkedIn connections) and the notification bell.
-- A pair has one row; user_a is always the smaller account id. requester_id says who asked.
-- status: 'pending' until the other member accepts, then 'accepted'. Declining or removing deletes the row.
CREATE TABLE connections (
  user_a       TEXT NOT NULL,
  user_b       TEXT NOT NULL,
  requester_id TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  PRIMARY KEY (user_a, user_b)
);
CREATE INDEX connections_b ON connections(user_b, status);

-- One row per notification per member. type: connect_request | connect_accept | feed_post | forum_post |
-- announcement | message. target is the thing it points at (a post id, a thread id or a username).
-- seen_at: the bell was opened after it arrived (clears the red count). read_at: the member opened it.
CREATE TABLE notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  type       TEXT NOT NULL,
  actor_id   TEXT,
  target     TEXT NOT NULL DEFAULT '',
  text       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  seen_at    INTEGER,
  read_at    INTEGER
);
CREATE INDEX notifications_user ON notifications(user_id, created_at);
CREATE INDEX notifications_unseen ON notifications(user_id, seen_at);

-- Forum discussions also appear in the home feed, as feed posts of kind 'forum' that point at the thread.
ALTER TABLE feed_posts ADD COLUMN thread_id TEXT;
CREATE INDEX feed_posts_thread ON feed_posts(thread_id);

INSERT INTO feed_posts (id, author_id, kind, discipline, title, body, tag, thread_id, created_at, updated_at)
SELECT 'f' || t.id, t.author_id, 'forum',
  CASE t.forum
    WHEN 'electrical' THEN 'Electrical'
    WHEN 'mechanical' THEN 'Mechanical'
    WHEN 'civil' THEN 'Civil & Structural'
    WHEN 'plumbing' THEN 'Plumbing & Fire Protection'
    WHEN 'fire' THEN 'Plumbing & Fire Protection'
    WHEN 'piping' THEN 'Piping & Process'
    WHEN 'process' THEN 'Piping & Process'
    WHEN 'ic' THEN 'Instrumentation & Controls'
    WHEN 'bms' THEN 'Instrumentation & Controls'
    WHEN 'construction' THEN 'Construction & Project Management'
    WHEN 'tc' THEN 'Construction & Project Management'
    WHEN 'pm' THEN 'Construction & Project Management'
    WHEN 'careers' THEN 'Careers & Licensure'
    ELSE 'General Engineering'
  END,
  t.title, substr(t.body, 1, 3000), '', t.id, t.created_at, t.created_at
FROM forum_threads t WHERE t.deleted = 0;

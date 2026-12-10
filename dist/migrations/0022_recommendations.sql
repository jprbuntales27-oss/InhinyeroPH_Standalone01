-- Recommendations (src/worker.js "recommendations"): written by a connection, shown on the recommended member's
-- profile only after that member approves it. status: pending (waiting for approval), shown, hidden (by the member).
CREATE TABLE recommendations (
  id           TEXT PRIMARY KEY,
  subject_id   TEXT NOT NULL,              -- the member being recommended
  author_id    TEXT NOT NULL,              -- the connection who wrote it
  relationship TEXT NOT NULL DEFAULT '',
  body         TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  approved_at  INTEGER,
  UNIQUE (subject_id, author_id)
);
CREATE INDEX recommendations_subject ON recommendations(subject_id, status);
CREATE INDEX recommendations_author ON recommendations(author_id);
-- "Ask for a recommendation": who asked whom; removed when the recommendation is written.
CREATE TABLE recommendation_requests (
  subject_id TEXT NOT NULL,                -- the member asking
  author_id  TEXT NOT NULL,                -- the connection asked to write
  note       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (subject_id, author_id)
);
CREATE INDEX recommendation_requests_author ON recommendation_requests(author_id);

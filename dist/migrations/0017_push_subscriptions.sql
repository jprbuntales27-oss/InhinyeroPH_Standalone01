-- Web push: one row per browser or device that turned on alerts (the bell in Connect). The endpoint is the push
-- service address the browser gave; p256dh and auth are its encryption keys (base64url). Rows whose push service
-- answers 404 or 410 are removed when sending (sendPush in src/worker.js).
CREATE TABLE push_subscriptions (
  endpoint    TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  user_agent  TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  last_ok_at  INTEGER
);
CREATE INDEX push_subscriptions_user ON push_subscriptions(user_id);

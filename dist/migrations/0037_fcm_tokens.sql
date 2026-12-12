-- Native alerts in the Android app (mobile/): one row per phone that turned on alerts there. The token comes from
-- Firebase Cloud Messaging (@capacitor/push-notifications); web push does not work inside the app's WebView. Tokens
-- Firebase reports as no longer registered are removed when sending (sendFcm in src/worker.js).
CREATE TABLE IF NOT EXISTS fcm_tokens (
  token       TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  last_ok_at  INTEGER
);
CREATE INDEX IF NOT EXISTS fcm_tokens_user ON fcm_tokens(user_id);

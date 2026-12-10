-- Notification emails (src/worker.js, "email"): welcome, replies, missed messages, connection requests.

-- Which notification emails a member gets: JSON such as {"replies":false}. A missing key means on.
ALTER TABLE users ADD COLUMN email_prefs TEXT NOT NULL DEFAULT '{}';
-- Random secret in the unsubscribe and email-settings links, so they work without logging in. Made on first use.
ALTER TABLE users ADD COLUMN email_token TEXT;

-- One row per notification that was emailed (or skipped because that email type is off), so none goes out twice.
CREATE TABLE email_sent (
  notif_id TEXT PRIMARY KEY,
  user_id  TEXT NOT NULL,
  kind     TEXT NOT NULL,          -- replies | messages | connections | skipped
  sent_at  INTEGER NOT NULL
);
CREATE INDEX email_sent_time ON email_sent(sent_at);

-- The email job reads recent notifications across all members.
CREATE INDEX notifications_created ON notifications(created_at);

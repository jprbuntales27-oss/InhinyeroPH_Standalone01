-- "Delete for you": a message one member removed from their own view only.
CREATE TABLE dm_hidden (message_id TEXT NOT NULL, user_id TEXT NOT NULL, hidden_at INTEGER NOT NULL, PRIMARY KEY (message_id, user_id));
CREATE INDEX dm_hidden_user ON dm_hidden (user_id);

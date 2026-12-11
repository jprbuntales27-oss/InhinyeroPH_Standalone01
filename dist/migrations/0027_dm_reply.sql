-- Messenger: a message can reply to an earlier message in the same conversation (shown above it, like Messenger).
ALTER TABLE dm_messages ADD COLUMN reply_to TEXT;

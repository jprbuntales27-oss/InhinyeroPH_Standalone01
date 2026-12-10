-- Group chat setting: who can add people. 0 = only the group's admin (the creator, or the longest-standing member if
-- the creator has left); 1 = every member, each from their own connections.
ALTER TABLE dm_threads ADD COLUMN members_can_add INTEGER NOT NULL DEFAULT 0;

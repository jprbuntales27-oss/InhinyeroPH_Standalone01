-- Hidden members (src/worker.js, "hidden"): admins and moderators can hide a member from the Members directory,
-- the mention list and the people search in Messages. 0 = shown; otherwise when they were hidden.
ALTER TABLE users ADD COLUMN hidden_at INTEGER NOT NULL DEFAULT 0;

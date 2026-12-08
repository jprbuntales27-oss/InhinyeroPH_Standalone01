-- Feed reactions: Like, Celebrate, Support, Love, Insightful, Funny (see FEED_REACTIONS in src/worker.js).
-- Existing "Helpful" marks become Likes.
ALTER TABLE feed_reactions ADD COLUMN kind TEXT NOT NULL DEFAULT 'like';

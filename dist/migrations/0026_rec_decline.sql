-- "Decline" on a recommendation request: the request stays (so the same member cannot ask again at once) but is
-- hidden from both lists and from the email job. Asking again after 30 days clears it.
ALTER TABLE recommendation_requests ADD COLUMN declined_at INTEGER NOT NULL DEFAULT 0;

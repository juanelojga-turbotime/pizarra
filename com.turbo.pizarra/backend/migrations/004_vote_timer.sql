-- Voting timer (step 14, whiteboard-backend.md, section 10, "Voting"). 8 Dec 2026.
-- A round may end by itself: ends_at is the time it ends, in seconds since
-- the epoch; null means no time limit. Nothing writes when the time runs out:
-- a round whose ends_at has passed counts as ended (core/votes.py).
-- Additive only: 0.12.x ignores the column, so a rollback stays safe (a timed
-- round then runs until someone ends it).
ALTER TABLE vote_rounds ADD COLUMN ends_at INTEGER;

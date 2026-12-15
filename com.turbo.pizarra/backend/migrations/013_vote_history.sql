-- Past votes and how a round ended (#210, #216; whiteboard-backend.md, section 10,
-- "Voting"). 15 Dec 2026.
-- start_vote no longer deletes older rounds: a board keeps its last 50 ended
-- rounds, and at most one of them is on the board (cleared = 0).
-- end_reason: 'person' (end_vote), 'time' (ends_at passed) or 'all_voted'
-- (everyone had voted). Null while a round runs, for a round that ended by
-- itself and is not closed yet (core/votes.py works it out), and for rounds
-- that ended before this migration.
-- Additive only: 0.16.12 and earlier ignore both; they show the newest round
-- and their next start_vote deletes the past ones.
ALTER TABLE vote_rounds ADD COLUMN end_reason TEXT;
CREATE INDEX vote_rounds_board ON vote_rounds (board_id, started_at);

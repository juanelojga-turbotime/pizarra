-- Ask to make boards (issue #66, whiteboard-backend.md, section 4). 9 Dec 2026.
-- manager_requested_at is when a guest who is not a manager asked the admin to
-- let them make boards, in seconds since the epoch; null means no open request.
-- Turning on the person's Manager mark, or the admin's Dismiss, sets it back to null.
-- Additive only: 0.13.x ignores the column, so a rollback stays safe (open
-- requests are then not shown until the code comes back).
ALTER TABLE people ADD COLUMN manager_requested_at INTEGER;

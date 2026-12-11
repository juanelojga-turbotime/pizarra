-- People, access and Groups, redesigned (step 17, 0.16.0, whiteboard-backend.md, section 4). 10 Dec 2026.
-- A board belongs to one Group at most, and everyone in it gets the board's
-- group_role ("can view" unless the Owner changes it). In 0.15.x a Group gave no
-- access by itself (only Group managers saw its boards), so every board starts
-- with "No group" and nobody gains access on the day this ships.
-- Kept for a rollback to 0.15.x, which still reads them: group_people.manager,
-- people.manager, manager_requested_at, access_requested_at, access_note and
-- host.start_group_id. 0.16.0 reads none of them.

ALTER TABLE boards ADD COLUMN group_role TEXT NOT NULL DEFAULT 'viewer'
  CHECK (group_role IN ('viewer', 'editor'));

UPDATE boards SET group_id = NULL;

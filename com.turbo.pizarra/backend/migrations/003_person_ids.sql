-- Person ids (issue #14, whiteboard-backend.md, section 4). 7 Dec 2026.
-- A person is their Pana user (TRICK_CALLER_ID) once they have called; the
-- email is only the hidden key that matches a person added from the Circle on
-- their first call. Calls use the Whiteboard person id, never the email.
-- Additive only: the email columns stay and are kept in step, so 0.2.1 can
-- still read and write the data after a rollback.

-- Any member or owner email not yet in the People list gets a row first, so
-- every member and every owner gets a person id below.
INSERT OR IGNORE INTO people (email, caller_id, display_name, source, added_at)
  SELECT DISTINCT m.email, NULL, '', 'circle', CAST(strftime('%s', 'now') AS INTEGER)
  FROM members m
  WHERE NOT EXISTS (SELECT 1 FROM people p WHERE p.email = m.email);
INSERT OR IGNORE INTO people (email, caller_id, display_name, source, added_at)
  SELECT DISTINCT b.owner_email, NULL, '', 'circle', CAST(strftime('%s', 'now') AS INTEGER)
  FROM boards b
  WHERE b.owner_email IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM people p WHERE p.email = b.owner_email);

ALTER TABLE people ADD COLUMN id TEXT;              -- Whiteboard person id, 16 characters
UPDATE people SET id = lower(hex(randomblob(8)));
CREATE UNIQUE INDEX people_by_id ON people (id);

ALTER TABLE members ADD COLUMN person_id TEXT;      -- people.id; members.email stays in step
UPDATE members SET person_id = (SELECT p.id FROM people p WHERE p.email = members.email);
CREATE UNIQUE INDEX members_by_person ON members (board_id, person_id);

ALTER TABLE boards ADD COLUMN owner_id TEXT;        -- people.id; null: the admin owns the board
UPDATE boards SET owner_id = (SELECT p.id FROM people p WHERE p.email = boards.owner_email)
  WHERE owner_email IS NOT NULL;

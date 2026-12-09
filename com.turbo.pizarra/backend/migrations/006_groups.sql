-- Groups (issue #75, whiteboard-backend.md, section 4). 9 Dec 2026.
-- A Group is a named set of people from the People list. Its managers see every
-- board in it; every person in it can create boards in it (issue #76). The admin
-- is not a row: they are above every Group.
-- Additive only, so 0.13.x can still read and write the data after a rollback:
--   * people.manager stays for one Release, unused by the new code, then goes.
--   * manager_requested_at is not renamed: access_requested_at takes its place
--     and the old column stays one Release, unused (a rename would make
--     0.13.x's list_boards fail for everyone after a rollback).
--   * Boards that 0.13.x makes after a rollback have no Group: install.sh puts
--     them into the starting Group when 0.14.0 comes back (core/groups.py).

CREATE TABLE groups (
  id         TEXT PRIMARY KEY,       -- made by the server, 16 characters
  name       TEXT NOT NULL,          -- unique, case ignored
  created_at INTEGER NOT NULL        -- unix seconds
);
CREATE UNIQUE INDEX groups_by_name ON groups (name COLLATE NOCASE);

CREATE TABLE group_people (
  group_id  TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  manager   INTEGER NOT NULL DEFAULT 0 CHECK (manager IN (0, 1)),  -- 1: a Group manager
  added_at  INTEGER NOT NULL,
  PRIMARY KEY (group_id, person_id)
);
CREATE INDEX group_people_by_person ON group_people (person_id);

ALTER TABLE boards ADD COLUMN group_id TEXT REFERENCES groups(id);  -- null: in no Group

-- The starting Group (core/groups.py, START_GROUP). The admin can rename it.
INSERT INTO groups (id, name, created_at)
  VALUES (lower(hex(randomblob(8))), 'Pana team', CAST(strftime('%s', 'now') AS INTEGER));

-- The starting Group is known by its id, so a rename keeps it the starting Group.
ALTER TABLE host ADD COLUMN start_group_id TEXT;  -- no foreign key: core/groups.py makes it again if deleted
UPDATE host SET start_group_id = (SELECT id FROM groups);

-- Every existing board goes into it, live or in Trash.
UPDATE boards SET group_id = (SELECT id FROM groups);

-- Everyone on the People list joins it; today's managers become its managers,
-- so nobody loses a board or the right to make one.
INSERT INTO group_people (group_id, person_id, manager, added_at)
  SELECT (SELECT id FROM groups), p.id, CASE WHEN p.manager THEN 1 ELSE 0 END,
         CAST(strftime('%s', 'now') AS INTEGER)
  FROM people p
  WHERE p.id IS NOT NULL;

-- Asking for access (issue #81). access_requested_at: when a person in no Group
-- asked to be added to one, in unix seconds, or null. access_note: their
-- optional note. Waiting manager requests are not copied: everyone on the list
-- is now in the starting Group and may create boards, so what they asked for is done.
ALTER TABLE people ADD COLUMN access_requested_at INTEGER;
ALTER TABLE people ADD COLUMN access_note TEXT;

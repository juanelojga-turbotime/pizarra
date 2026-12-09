-- Roles, the People list and voting (whiteboard-backend.md, section 4). 7 Dec 2026.
-- Additive only. Step 2's members keep working: each bound member row becomes a
-- person (source 'visit'), so their identity and name now live in `people`.
-- Step 2's boards were all the host's, so every owner_email starts null (the admin).

ALTER TABLE boards ADD COLUMN owner_email TEXT;   -- null: the admin owns the board

CREATE TABLE people (                 -- the People list
  email        TEXT PRIMARY KEY,      -- trimmed, lower case
  caller_id    TEXT UNIQUE,           -- Pana user id, bound on the person's first call
  display_name TEXT NOT NULL,         -- Circle name, or typed on the first visit; '' until then
  manager      INTEGER NOT NULL DEFAULT 0,  -- 1: may create and own boards
  source       TEXT NOT NULL CHECK (source IN ('visit', 'circle')),
  added_at     INTEGER NOT NULL,
  seen_at      INTEGER                -- last call, or null before the first visit
);

CREATE TABLE vote_rounds (
  id         TEXT PRIMARY KEY,      -- made by the server
  board_id   TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  prompt     TEXT NOT NULL,
  votes_each INTEGER NOT NULL CHECK (votes_each BETWEEN 1 AND 20),
  started_by TEXT NOT NULL,         -- caller id, or 'admin'
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,               -- null while the round runs
  cleared    INTEGER NOT NULL DEFAULT 0  -- results removed from the board
);
CREATE UNIQUE INDEX one_open_round ON vote_rounds (board_id) WHERE ended_at IS NULL;

CREATE TABLE votes (
  round_id   TEXT NOT NULL REFERENCES vote_rounds(id) ON DELETE CASCADE,
  voter      TEXT NOT NULL,         -- caller id, or 'admin'; never returned by any call
  element_id TEXT NOT NULL,
  count      INTEGER NOT NULL CHECK (count >= 1),
  PRIMARY KEY (round_id, voter, element_id)
);

-- One person per email from step 2's bound members. If one email was bound to
-- two Pana users on different boards, the first binding wins; the other gets
-- identity_mismatch, as backend section 11 says.
INSERT OR IGNORE INTO people (email, caller_id, display_name, source, added_at)
  SELECT m.email, m.caller_id, m.display_name, 'visit', CAST(strftime('%s', 'now') AS INTEGER)
  FROM members m
  WHERE m.caller_id IS NOT NULL
  ORDER BY m.email, m.board_id;

-- Unbound members (added by email, never visited) stay members: they join the
-- People list as Circle-like rows, so set_member and list_members still find them.
INSERT OR IGNORE INTO people (email, caller_id, display_name, source, added_at)
  SELECT m.email, NULL, m.display_name, 'circle', CAST(strftime('%s', 'now') AS INTEGER)
  FROM members m
  WHERE m.caller_id IS NULL
  ORDER BY m.email, m.board_id;

-- Any email still missing: one Pana user bound under two emails in step 2. The
-- second email cannot keep that user id (caller_id is unique), so it joins as an
-- unbound row and its members stay usable; that user gets identity_mismatch on it.
INSERT OR IGNORE INTO people (email, caller_id, display_name, source, added_at)
  SELECT m.email, NULL, m.display_name, 'circle', CAST(strftime('%s', 'now') AS INTEGER)
  FROM members m
  ORDER BY m.email, m.board_id;

-- The full MVP schema (whiteboard-backend.md, section 4).
-- Migrations are additive only: never drop a table or column, never rewrite board data.

CREATE TABLE meta (
  key   TEXT PRIMARY KEY,          -- last_housekeeping, ...
  value TEXT NOT NULL
);

CREATE TABLE host (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  display_name TEXT NOT NULL DEFAULT ''
);
INSERT INTO host (id, display_name) VALUES (1, '');

CREATE TABLE boards (
  id            TEXT PRIMARY KEY,  -- made by the server
  name          TEXT NOT NULL,
  created_at    INTEGER NOT NULL,  -- unix seconds
  version       INTEGER NOT NULL DEFAULT 0,
  floor_version INTEGER NOT NULL DEFAULT 0,
  element_count INTEGER NOT NULL DEFAULT 0,  -- live elements, for the limit
  deleted_at    INTEGER            -- set when the board goes to Trash
);

CREATE TABLE members (
  board_id     TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,      -- trimmed, lower case
  caller_id    TEXT,               -- bound on the person's first call
  display_name TEXT NOT NULL,
  role         TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
  PRIMARY KEY (board_id, email)
);

CREATE TABLE elements (
  board_id   TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  id         TEXT NOT NULL,        -- made by the browser or the server
  type       TEXT NOT NULL,
  data       TEXT NOT NULL,        -- JSON: every field except the columns here
  z          TEXT NOT NULL,        -- fractional key
  version    INTEGER NOT NULL,     -- board version of the last change
  updated_by TEXT NOT NULL,        -- caller id, or 'host'
  via        TEXT NOT NULL DEFAULT '',  -- 'pana' or ''
  updated_at INTEGER NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (board_id, id)
);
CREATE INDEX elements_by_version ON elements (board_id, version);

CREATE TABLE templates (            -- people's own templates only
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  data       TEXT NOT NULL,         -- JSON list of elements
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

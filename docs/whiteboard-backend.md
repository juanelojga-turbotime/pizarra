# Whiteboard: backend design for the MVP

Status: draft for Juan, 5 Dec 2026. Written from a question session with Juan the same day. Updated 7 Dec 2026 for the FigJam design review: the selection lock, the admin and owner roles, voting, and no templates in the MVP. Updated again the same day: access by Pana user, the People list and managers. Updated 9 Dec 2026 for Groups (issue #73): the host-wide manager mark gives way to Groups and Group managers, and the manager request to the access request (issue #81). Updated 10 Dec 2026 for 0.15.5 (#135): people colours, each person's screen language (`set_language`, `get_language`, migration 009), and voting rounds that close by themselves once everyone has voted. Redesigned 10 Dec 2026 for step 17 (0.16.0): the Host (was Host owner), Admins marked by the Host only, Collaborators (was guests) who all create boards, one Owner per board that is never handed over, an optional Group per board with its own Role (`boards.group_role`, migration 010), and the new call `set_board_group`. Group managers, access requests and `set_owner` are gone.

This file says how Whiteboard's back end is built: the handlers, the database, sync and presence, every call, the rules each call checks, errors, housekeeping, limits and tests. It stands on its own, so a builder can work from it without the other documents open. Where it repeats `whiteboard-tech.md`, the two must say the same thing.

- What Whiteboard does: `whiteboard-product.md`. If this file disagrees with it about behaviour, the product document wins.
- How the whole trick is built (front end, design system, gates, Backstage): `whiteboard-tech.md`.
- How the front end is built (drawing, editing, the sync loop, undo): `whiteboard-frontend.md`.
- Platform facts: `pana-platform.md`. Anything marked **unknown** there is marked the same here.

It covers the MVP only. Section 17 lists what Phase 2 will need, so the MVP does not block it.

## Contents

1. Decisions
2. Platform limits that shape the back end
3. Folder layout and handlers
4. Database
5. Migrations
6. Element format
7. The change format
8. Sync and pull, step by step
9. Presence and the selection lock
10. Every call
11. Who is calling, and roles
12. Errors
13. Limits
14. Housekeeping
15. Tests
16. If the lean Python start is too slow
17. Phase 2 hooks
18. Risks and open points

## 1. Decisions

Agreed with Juan on 5 Dec 2026.

| # | Topic | Decision |
|---|---|---|
| 1 | This document | Standalone. It restates what it needs. |
| 2 | Runtime | Python standard library for everything. `pull` and `sync` run as a lean Python start. A static Go binary replaces them only if the load gate fails (section 16). |
| 3 | Database | One SQLite file, `whiteboard.db`, in WAL mode. |
| 4 | Presence | One small JSON file per person per board. No shared presence file. |
| 5 | Conflicts | The selection lock keeps two people off one element (section 9). Behind it, a change carries only the fields it changes, and last write wins **per field** of an element. |
| 6 | Table rows and columns | Changed by list operations on the server (insert, delete, move). Only one person works on a table at a time now (the selection lock holds the whole table), but the operations stay because they are safe to repeat. |
| 7 | Deleted elements | Kept as tombstones for 24 hours, then removed. A client that is further behind is told to reload. |
| 8 | Housekeeping | Done inside normal calls, at most once an hour, plus a weekly Pana routine as a safety net. |
| 9 | Backup | Not in the MVP. Moved to Phase 2. A copy is still taken before each migration. |
| 10 | Limits | Hard limits enforced by the server (section 13). |
| 11 | Retries | Every operation is safe to repeat. No batch ids. |
| 12 | Errors | A stable code plus an English detail. The interface shows its own text for each code. |
| 13 | Tests | The pana-system-design testing guide, plus a load script and a GitHub Actions workflow. |
| 14 | Migrations | Numbered SQL files, tracked with `PRAGMA user_version`, additive only, checked by every handler. |
| 15 | Templates | None in the MVP (7 Dec 2026). The `templates` table from migration 001 stays, unused, because migrations never drop tables. Pana's two board recipes live in `SKILL.md`. |
| 16 | Loading a big board | Pages by element id with an `as_of` board version, then one catch-up `pull`. |
| 17 | Panas | Same `sync` as the browser, but the server fills in what a Pana leaves out, and places new elements in a grid. One extra read call, `read_board_text`. |
| 18 | Roles | Two levels. The whole trick: the Host (the platform's `owner` caller), Admins (`people.admin = 1`, marked by the Host only) and Collaborators (everyone else the Host shared with). Each board: one Owner, editors and viewers. The Owner is a column on the board, `owner_id` (a person id, migration 003; null means the Host; `owner_email` from migration 002 is kept in step); it is never handed over, and only `remove_person` moves it to the Host. `members.role` stays `editor` or `viewer`. Added 7 Dec 2026, redesigned 10 Dec 2026. |
| 21 | People | The `people` table, added by migration 002, is People: one row per person, with a Whiteboard person id (migration 003). A person is their Pana user (`TRICK_CALLER_ID`) once they have called; the email is only the hidden key that matches a row added from the Circle on its first call. Calls name people by person id, never by email (issue #14, 7 Dec 2026). Owners pick Members from it, and from the Host's Circle. Every Collaborator may create boards; `people.manager` is not read. Only the Host adds people from the Circle (`read_circle`, `add_person`), renames them and removes them. Added 7 Dec 2026, redesigned 10 Dec 2026. |
| 22 | Groups | Two tables, `groups` and `group_people` (migration 006), and on each board `group_id` (null: "No group") and `group_role` (migration 010; always `editor` since migration 011, 11 Dec 2026, Juan decided). A board belongs to at most one Group; everyone in that Group has the board's `group_role`, "can edit", on it while they stay in the Group (checked on every call). A person's own `members` row decides over the Group's Role. Only the Host creates, renames and deletes Groups and edits who is in them. Groups have no managers. Added 9 Dec 2026 (issue #73), redesigned 10 Dec 2026. |
| 19 | Selection lock | Whatever a person has selected is held for them through their presence file. It replaces the text lock. Added 7 Dec 2026. |
| 20 | Voting | Two tables, `vote_rounds` and `votes`, and four events. Votes are stored with their voter, but no call ever returns who voted for what. Added 7 Dec 2026. A round may have a time limit (`ends_at`, migration 004) and then ends by itself, with nothing written when the time runs out. Added 8 Dec 2026 (step 14). A round also ends by itself 10 s after everyone on the board has used all their votes (`all_voted_at`, migration 009). Added 9 Dec 2026 (0.15.5, #135). A board keeps its last 50 ended rounds as past votes, and only the starter ends a round unless they have left (`end_reason`, migration 013; `list_votes`, `show_vote_results`). Added 15 Dec 2026 (#210, #216). |

## 2. Platform limits that shape the back end

From `pana-platform.md`, section 2.

- **One process per call.** The server runs `bash <handler>` in the trick folder for every query and event. There is no long-running process, no WebSocket and no push. Live features poll.
- **Inputs in environment variables.** Event fields arrive as `TRICK_PAYLOAD_<KEY>`, each one JSON-encoded (a string keeps its quotes). Query parameters arrive as `TRICK_PARAM_<KEY>`, always raw strings. No stdin, no arguments.
- **About 100 KB per input field.** Each event field and query parameter is its own environment variable, and Linux refuses to start a program when one variable is over 128 KiB. The handler never runs; Pana answers with an error. So Whiteboard keeps every field under about 100 KB once encoded. The whole environment is capped at about 2 MB; over that the server answers 413. Replies go out on stdout and have no such cap. (Found 7 Dec 2026 from keypaste, which hit it; step 1 measures it on the host.)
- **30 seconds per call.** Over that the server answers 504 and kills the handler.
- **Output** is one JSON document on stdout and exit 0. A non-zero exit or bad JSON gives a 500 with a generic message. Stderr goes only to the server's log.
- **Field types** in the manifest are only `string`, `integer`, `number` and `boolean`. There is no list or object type. Every key in an event schema is required.
- **Query parameters** must be declared `string`, because they arrive as strings and an `integer` parameter fails the schema check.
- **The host** is Ubuntu 24.04, `x86_64`, 2 cores, about 3.8 GB of memory. It has `python3` 3.12 with SQLite 3.45, Node 22, `jq` and the `sqlite3` command. It has no `pip`, no compiler and no `gh`. Other Panas may differ.
- **Python costs 30 to 50 ms just to start.** `pull` runs about once a second for every open board.
- **No sandbox.** Handlers run as the Pana's user with the full environment. Everything they read from a call is untrusted.
- **After every successful event** the server tells open copies of the trick that data changed (`mano-trick-data-changed`). Queries do not set this off.

## 3. Folder layout and handlers

```
<trick id>/
  manifest.json  SKILL.md  install.sh  uninstall.sh
  scripts/run.sh             the handler of every query and event
  backend/
    hot.py                   pull and sync (lean start)
    app.py                   every other call (the dispatcher)
    core/                    shared code, small modules
      db.py                  open the database, settings, migrations check
      caller.py              who is calling, roles
      model.py               element checks, defaults, limits
      changes.py             apply one change: create, set, delete, table
      zkey.py                fractional z keys
      place.py               what the server fills in for Panas, refs, grid placement
      readtext.py            read_board_text: the board as plain text
      presence.py            presence files and the selection lock
      votes.py               voting rounds, votes and results
      errors.py              error codes
      limits.py              every limit and default size, in one place
    migrations/001_init.sql  002_roles_and_votes.sql  003_person_ids.sql  ... (numbered)
  gui/ ...                   see whiteboard-tech.md
  tests/ ...                 see section 15
```

### The wrapper

`scripts/run.sh` is named as the handler of every query and event in the manifest. It picks the program by the call's name:

```bash
#!/bin/bash
DIR="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${TRICK_EVENT:-$TRICK_QUERY}"
case "$NAME" in
  pull|sync) exec python3 -I -S "$DIR/backend/hot.py" "$NAME" ;;
  *)         exec python3 -I "$DIR/backend/app.py" "$NAME" ;;
esac
```

Nothing else in it writes to stdout.

### The lean start (`hot.py`)

- Runs with `python3 -I -S`: no user site, no `site` module, no environment-driven paths.
- Imports only `os`, `sys`, `json`, `sqlite3`, `time` and Whiteboard's own `core` modules. No `re`, `datetime`, `hashlib`, `logging` or `pathlib`, because each one adds start-up time.
- The `core` modules follow the same rule, because `hot.py` imports them.
- `app.py` may import any standard library module.

### Finding `core`

`python3 -I` also leaves the script's own folder off `sys.path`. So `hot.py`, `app.py` and `install.py` each put their own folder on `sys.path` before importing `core`.

### The dispatcher (`app.py`)

One function per call, looked up by name. `main()` wraps every call:

- Reads the caller (section 11) and refuses the call if the role is not enough.
- Turns any exception into `{"ok": false, "error": "internal"}` with exit 0, and writes the traceback to stderr.
- Writes one line to stderr when a call takes more than 1 second: name, board id, time taken.
- Runs housekeeping when it is due (section 14).

`hot.py` has the same wrapper, minus housekeeping.

### Reading inputs

- Event fields: `json.loads(os.environ["TRICK_PAYLOAD_<KEY>"])`. For a field that holds JSON as a string (`changes`, `presence`), this gives the string, which is then parsed a second time.
- Query parameters: `os.environ["TRICK_PARAM_<KEY>"]` as is. Numbers are parsed in the handler; a bad number is `bad_input`.
- Every value is checked for type, length and allowed characters before use. SQL always uses parameters, never strings built from input.

## 4. Database

### Settings

Every connection, in `core/db.py`:

```
PRAGMA journal_mode = WAL;      -- set once by install.sh; it sticks to the file
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
```

- Reads never block writes and writes never block reads.
- Every write is one short transaction opened with `BEGIN IMMEDIATE`, so two writers queue on the busy timeout instead of failing halfway.
- No transaction stays open between calls.

### Tables

```sql
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,          -- last_housekeeping, ...
  value TEXT NOT NULL
);

CREATE TABLE host (                 -- the Host's display name (the name is kept from 001)
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  display_name TEXT NOT NULL DEFAULT ''
);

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
  updated_by TEXT NOT NULL,        -- caller id, or 'admin' (the Host)
  via        TEXT NOT NULL DEFAULT '',  -- 'pana' or ''
  updated_at INTEGER NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (board_id, id)
);
CREATE INDEX elements_by_version ON elements (board_id, version);

CREATE TABLE templates (            -- from 001; unused since templates left the MVP
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  data       TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- 002_roles_and_votes.sql
ALTER TABLE boards ADD COLUMN owner_email TEXT;   -- kept in step with owner_id (003)

CREATE TABLE people (                 -- People
  email        TEXT PRIMARY KEY,      -- trimmed, lower case
  caller_id    TEXT UNIQUE,           -- Pana user id, bound on the person's first call
  display_name TEXT NOT NULL,         -- Circle name, else made from the email on the first visit
  manager      INTEGER NOT NULL DEFAULT 0,  -- 1: may create and own boards (0.2.0 to 0.13.x; not read from 0.14.0)
  source       TEXT NOT NULL CHECK (source IN ('visit', 'circle')),
  added_at     INTEGER NOT NULL,
  seen_at      INTEGER                -- last call, or null before the first visit
);
-- 005_manager_request.sql (issue #66, 9 Dec 2026)
ALTER TABLE people ADD COLUMN manager_requested_at INTEGER;  -- a Collaborator asked to make boards; not read from 0.14.0

CREATE TABLE vote_rounds (
  id         TEXT PRIMARY KEY,      -- made by the server
  board_id   TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  prompt     TEXT NOT NULL,
  votes_each INTEGER NOT NULL CHECK (votes_each BETWEEN 1 AND 20),
  started_by TEXT NOT NULL,         -- caller id, or 'admin' (the Host)
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,               -- null while the round runs
  cleared    INTEGER NOT NULL DEFAULT 0, -- results removed from the board
  ends_at    INTEGER,               -- migration 004: when the round ends by itself, epoch seconds; null: no time limit
  all_voted_at INTEGER,             -- migration 009: when everyone present had used all their votes; null: not everyone has
  end_reason TEXT                   -- migration 013: 'person', 'time' or 'all_voted'; null while running, or for a round
                                    -- that ended by itself and has not been closed yet (core/votes.py works it out)
);
CREATE UNIQUE INDEX one_open_round ON vote_rounds (board_id) WHERE ended_at IS NULL;
CREATE INDEX vote_rounds_board ON vote_rounds (board_id, started_at);  -- migration 013: past votes

CREATE TABLE votes (
  round_id   TEXT NOT NULL REFERENCES vote_rounds(id) ON DELETE CASCADE,
  voter      TEXT NOT NULL,         -- caller id, or 'admin' (the Host); never returned by any call
  element_id TEXT NOT NULL,
  count      INTEGER NOT NULL CHECK (count >= 1),
  PRIMARY KEY (round_id, voter, element_id)
);

-- 003_person_ids.sql (issue #14, 7 Dec 2026)
ALTER TABLE people ADD COLUMN id TEXT;            -- Whiteboard person id; calls use it
CREATE UNIQUE INDEX people_by_id ON people (id);
ALTER TABLE members ADD COLUMN person_id TEXT;    -- people.id
CREATE UNIQUE INDEX members_by_person ON members (board_id, person_id);
ALTER TABLE boards ADD COLUMN owner_id TEXT;      -- people.id; null: the Host owns the board

-- 006_groups.sql (issues #73 and #81, 9 Dec 2026)
CREATE TABLE groups (
  id         TEXT PRIMARY KEY,      -- made by the server
  name       TEXT NOT NULL,         -- 1 to 60 characters
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX groups_by_name ON groups (name COLLATE NOCASE);

CREATE TABLE group_people (
  group_id  TEXT NOT NULL REFERENCES groups(id),
  person_id TEXT NOT NULL,          -- people.id
  manager   INTEGER NOT NULL DEFAULT 0 CHECK (manager IN (0, 1)),  -- Group manager, 0.14.0 to 0.15.x; not read from 0.16.0
  PRIMARY KEY (group_id, person_id)
);
CREATE INDEX group_people_by_person ON group_people (person_id);

ALTER TABLE boards ADD COLUMN group_id TEXT;              -- groups.id; null: "No group" (from 0.16.0)
CREATE INDEX boards_by_group ON boards (group_id);
ALTER TABLE people ADD COLUMN access_requested_at INTEGER; -- 0.14.0 to 0.15.x; not read from 0.16.0
ALTER TABLE people ADD COLUMN access_note TEXT NOT NULL DEFAULT '';  -- 0.14.0 to 0.15.x; not read from 0.16.0
```

Migration 007 (issue #122, 9 Dec 2026) adds one column: an Admin, a person the Host marked.

```sql
ALTER TABLE people ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;  -- 1: the Host marked this person as an Admin
```

Migration 008 (issue #117, 9 Dec 2026) adds one table: one small picture per board.

```sql
CREATE TABLE thumbnails (
  board_id      TEXT PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
  image         BLOB NOT NULL,      -- WebP or JPEG, at most 32 KB
  type          TEXT NOT NULL CHECK (type IN ('image/webp', 'image/jpeg')),
  board_version INTEGER NOT NULL,   -- the Board version the picture shows
  saved_at      INTEGER NOT NULL
);
```

Migration 009 (#135, 9 Dec 2026) adds one table, each person's screen language, and one column on `vote_rounds` (shown above).

```sql
CREATE TABLE languages (
  person_id TEXT PRIMARY KEY,       -- people.id, or 'admin' for the Host, who has no People row
  lang      TEXT NOT NULL CHECK (lang IN ('en', 'es', 'pt')),
  set_at    INTEGER NOT NULL
);
ALTER TABLE vote_rounds ADD COLUMN all_voted_at INTEGER;
```

Migration 010 (step 17, 0.16.0, 10 Dec 2026) adds one column and clears every board's Group.

```sql
ALTER TABLE boards ADD COLUMN group_role TEXT NOT NULL DEFAULT 'viewer'
  CHECK (group_role IN ('viewer', 'editor'));   -- the Role the board gives its Group
UPDATE boards SET group_id = NULL;              -- every board starts with "No group"
```

In 0.15.x a Group gave no access to a board by itself (only Group managers saw its boards), so clearing `group_id` gives nobody new access. The only access that goes is a 0.15.x Group manager's: they become a plain Group member and lose the boards they saw only as a manager; the Owner or the Host adds them back with a row or a Group. `groups` and `group_people` stay as they are. This is the one migration that rewrites a column of existing rows: it touches only `group_id`, never board content, and a rollback to 0.15.x still reads the data (boards with a null `group_id`; see "Boards with no Group" below).

Migration 011 (11 Dec 2026, Juan decided) makes every board's Group "can edit":

```sql
UPDATE boards SET group_role = 'editor';        -- a Group always gets "can edit"
```

The column and its CHECK stay, so a rollback to 0.16.x still reads `group_role`; it then shows "can edit" for every Group, and the Owner can set "can view" again there. Going forward again, 011 does not run a second time, so such a Group stays "can view", and the panel has no picker for it; the Owner picks "No group" and then the Group again, since `set_board_group` always stores `editor`. From 011 on, `create_board` and `set_board_group` only ever store `editor`.

Migration 006 then filled the new tables, in the same transaction: one starting Group named "Pana team"; every board's `group_id` set to it; a `group_people` row for every person in `people`, with `manager` 1 where `people.manager` was 1. From 0.16.0 none of this decides anything: migration 010 clears every board's `group_id`, and `manager`, `people.manager`, `manager_requested_at`, `access_requested_at` and `access_note` are not read. "Pana team" stays as an ordinary Group, which the Host may rename or delete.

**Boards with no Group.** From 0.16.0 a null `group_id` is normal: it means "No group". The repair step that `install.sh` ran after the migrations in 0.14.0 to 0.15.x, which put every board with a null `group_id` into "Pana team", is removed in the same Release, so it never undoes migration 010. A rollback to 0.15.x would run that release's `install.sh`, whose repair step puts every board into "Pana team"; in 0.15.x that gives access only to Group managers, as before. Going forward again, 010 does not run a second time, so those boards keep "Pana team" with `group_role` `viewer`, and everyone in "Pana team" can view them. So the Host should clear or delete "Pana team" before a forward move after a rollback (proposed), or roll back only if needed.

Migration 003 gives every `people` row a random id, then fills `members.person_id` and `boards.owner_id` from the emails. A member or owner email that is not in `people` gets a `circle` row first, so nothing is lost. The email columns stay and every write keeps them in step (`members.email`, `boards.owner_email`), so 0.2.1 can still read and write the data after a rollback. Rows that 0.2.1 writes after such a rollback have no person id; going forward again would need a repair, so roll back only if needed.

- **The Host** is on every board but is not stored as a row in `people` or `members`. A call with `TRICK_CALLER_ROLE=owner` is the Host (the platform's word `owner` means the person who hosts Whiteboard, not a board's Owner). The Host's caller id is the fixed value `admin` (a value kept from before; it does not mean an Admin). The Host's display name is the one row in `host`, a table name kept from migration 001.
- **Admins** are `people` rows with `admin = 1`. Only the Host sets it (`set_admin`). An Admin keeps their person id, name and caller id; the boards an Admin creates are theirs (`owner_id` is their person id).
- **The board's Owner** is `boards.owner_id`: the person id of the person who created the board, or null when the Host owns it. It is never handed over. It changes only in `remove_person`, which sets it to null (and `owner_email` with it), so the Host becomes the Owner. A `members` row for the Owner, if one is left from before 0.16.0 (a handover kept the old owner's `editor` row, and a creator got an `editor` row), is ignored when working out the Role (proposed: such rows are left in place, not deleted).
- **People** is `people`. Each row has a person id (`people.id`), made by the server. A Collaborator's first call adds their row (`source: visit`, a name from the Circle or the email, `caller_id` bound). Picking someone from the Host's Circle adds a row (`source: circle`, the Circle name, `caller_id` null until the first call): the Host does it in People (`add_person`) or for a Group (`add_group_person`), and an Owner does it for a board (`add_circle_member`). The Host is not in `people`.
- **Who a person is.** Once bound, a person is found by `caller_id` (their Pana user) only. The email matters only while `caller_id` is null: it is how the first call finds the row added from the Circle. The email is stored but never shown to anyone except the Host, in People, as a second line. If a person's Pana email changes later, they stay the same person; the stored email is not rewritten.
- **Groups** are `groups` rows; who is in a Group is `group_people`. A person can be in many Groups, or in none. A board belongs to the Group in `boards.group_id`, or to none when it is null ("No group"). Everyone in that Group has `boards.group_role` on the board, which is always `editor` (since migration 011, 11 Dec 2026). The link is live: `group_people` is read on every call, so leaving the Group takes the access away at once. A Group can be deleted at any time; its boards, Trash included, get `group_id` null. Groups have no managers: `group_people.manager` is not read from 0.16.0.
- **Members come from `people`.** `set_member` refuses a person id that is not in `people`. `members.caller_id` and `members.display_name` from migration 001 are no longer read: identity and names live in `people`. New rows get null and `''`. Migration 002 copies each bound `members` row into `people` (as `visit`, with its display name and caller id) so step 2's boards keep working. Members who never opened Whiteboard are copied as `circle` rows with their name and no caller id, and are bound on their first visit.
- `boards.version` goes up by one for each `sync` call that changes something. Every element that call changed gets that number in `elements.version`.
- `boards.floor_version` is the highest version whose tombstones have been removed (section 8, "Tombstones and reload").
- `boards.element_count` counts live elements. It is kept in step inside the same transaction as each change, so the limit check does not count rows on every call.
- **Thumbnails** (issue #117). At most one picture per board, drawn in a browser and sent with `save_thumbnail`. `board_version` is the Board version the picture shows; `list_boards` gives it as `thumb_version`, so the browser knows when its cached picture is out of date. Trash keeps the row: `get_thumbnails` leaves the board out while it is in Trash, and a restore shows the same picture again, with its `thumb_version` (issue #119). `ON DELETE CASCADE`: the final delete of a board removes its picture with it, in any version's housekeeping. `duplicate_board` copies the row to the copy (section 10).
- **Votes.** One round per board may run at a time (`one_open_round`). Starting a new round deletes the board's older rounds and their votes, so a board keeps at most one round: the running one, or the last ended one with its results. A voter's votes left are `votes_each` minus their votes on live elements, so a deleted element gives its votes back with no extra write.

### Ids

- **Element ids** are made by the browser or a Pana: 16 to 32 characters of `A-Za-z0-9_-`, random. The server checks the format. When a Pana leaves the id out, the server makes one the same way.
- **Board, person and round ids** are made by the server: 16 random characters of `A-Za-z0-9`, from `os.urandom`. Migration 003 made the first person ids with SQLite's `randomblob` (16 hex characters, the same format).
- Element ids are unique within a board. Duplicating a board keeps the element ids, so arrows keep pointing at the right shapes.

## 5. Migrations

- Schema changes are numbered files: `backend/migrations/001_init.sql`, `002_<name>.sql`, and so on. `PRAGMA user_version` holds the number of the last one applied.
- `install.sh` applies the missing ones in order, each in its own transaction, and sets `journal_mode = WAL` once. Backstage reruns `install.sh` on every update, so running it twice changes nothing. It must finish well inside 30 seconds.
- **Every handler checks too.** When it opens the database it reads `user_version` (cheap):
  - Equal to what the code knows: carry on.
  - Lower (the code was updated but `install.sh` has not run yet): run the missing migrations under `BEGIN IMMEDIATE`, then carry on. If two handlers try at once, the second one waits on the lock, sees the new schema version and does nothing.
  - Higher (the code was rolled back): carry on. Migrations are additive, so the older code can still read the data.
- **Additive only.** New tables, new columns with a default, new indexes. A migration never drops a table or column and never rewrites board content. The one exception so far is migration 010, which sets `boards.group_id` to null on every board: a setting of the board, not its content, and one the release before can still read. If a change ever needs more, it is a new table filled from the old one, and the pull request says that rolling back is unsafe.
- **A copy before each migration.** Before applying a migration to an existing database, the runner copies it with SQLite's online backup API to `backups/pre-migration-<number>-<date>.db` in the data folder. The last 3 copies are kept. This is not a backup plan, only a way back from a bad migration (section 18).
- **The migrations so far.** `001_init` (boards, members, elements), `002_roles_and_votes` (People, roles, voting), `003_person_ids` (person ids), `004_vote_timer` (`vote_rounds.ends_at`, 8 Dec 2026; a rollback to 0.12.x ignores it, and a timed round then runs until someone ends it), `005_manager_request` (`people.manager_requested_at`, 9 Dec 2026, issue #66; a rollback to 0.13.x ignores it, and open requests are then not shown until the code comes back), `006_groups` (`groups`, `group_people`, `boards.group_id`, `people.access_requested_at` and `access_note`, 9 Dec 2026, issues #73 and #81; a rollback to 0.13.x ignores the Groups and reads `people.manager` again, which 006 leaves as it was; boards it makes then have no Group, and `install.sh`'s repair step puts them in "Pana team" when 0.14.0 comes back; manager marks and requests it makes are not carried over), `007_admins` (`people.admin`, 9 Dec 2026, issue #122; a rollback to 0.15.1 or earlier ignores the column, and the admins it marked lose their rights until the code comes back), `008_thumbnails` (`thumbnails`, 9 Dec 2026, issue #117; a rollback to 0.15.x ignores the table, and its final delete still removes a board's picture through the cascade), `009_languages` (`languages` and `vote_rounds.all_voted_at`, 9 Dec 2026, #135; a rollback to 0.15.4 or earlier ignores both: screens follow the browser again, and a round no longer closes when everyone has voted), `010_access` (`boards.group_role`, and `group_id` set to null on every board, 10 Dec 2026, step 17, 0.16.0; a rollback to 0.15.x ignores `group_role`, reads Group managers and access requests again from the columns 0.16.0 left alone, and its `install.sh` puts every board back in "Pana team"; see section 4, "Boards with no Group"), `011_group_edits` (every `group_role` set to `editor`, 11 Dec 2026; a rollback to 0.16.x reads the column as it is), `013_vote_history` (`vote_rounds.end_reason` and the index `vote_rounds_board`, 15 Dec 2026, #216; a rollback to 0.16.12 or earlier ignores both, shows only the newest round, and its next `start_vote` deletes the past votes).
- **The old file name.** Until 0.14.x the database was `pizarra.db`. `install.sh`, and every handler when it opens the database, rename an old `pizarra.db` (with its `-wal` and `-shm`) to `whiteboard.db` once (`db.adopt_old_name`). Then `pizarra.db` stays as a symlink to `whiteboard.db`, so code from before the rename opens the same boards after a rollback, and an old handler still running during the update does too. SQLite follows the link and keeps one `-wal` and `-shm`, beside `whiteboard.db`. If both names are real files, `whiteboard.db` wins and `pizarra.db` is left alone. The takeover holds a lock on `.takeover.lock` in the data folder and checks again inside it, so two handlers that start at once never both move the file: the second finds it done and carries on.
- `uninstall.sh` leaves the data folder alone unless asked. The builder scaffold's `uninstall.sh` deletes it; Whiteboard's does not.

## 6. Element format

What the browser, a Pana and the server all use. Stored as the `data` JSON plus the columns `id`, `type`, `z`.

### Common fields

| Field | Type | Notes |
|---|---|---|
| `id` | string | See section 4, "Ids". |
| `type` | string | One of the types below. Cannot change after create. |
| `x`, `y` | number | Top-left corner, board units. |
| `w`, `h` | number | Size, greater than 0. |
| `z` | string | Fractional key. Sorted as plain strings. |
| `locked` | boolean | Default false. |
| `author` | string | Caller id of the creator. **Set by the server** on create. |
| `author_name` | string | The creator's display name at the time. **Set by the server.** |
| `author_via` | string | `pana` or empty. **Set by the server** from the change's `via`. |

A client cannot set `author`, `author_name` or `author_via`; the server ignores them in a change.

### Types

| Type | Extra fields |
|---|---|
| `sticky` | `color` (tint token name), `wide` (boolean), `text`, `show_author` (boolean) |
| `rect`, `ellipse`, `diamond` | `fill` (tint token name or `none`), `text` |
| `text` | `text`, `size` (`small`, `medium`, `large`), `fixed_width` (boolean) |
| `table` | `row_ids`, `col_ids` (lists of ids), `col_widths` (map from column id to number), `cells` (map from `"<row id>:<col id>"` to text); optional `font_size` (12, 14, 18, 24 or 32) and `cell_styles` (map from `"<row id>:<col id>"` to `{fill?, color?, size?}`) |
| `arrow` | `from_id`, `to_id` (element id or null), `from_anchor`, `to_anchor` (`top`, `right`, `bottom`, `left`, or null), `from_point`, `to_point` (`[x, y]` for a free end, or null), `style` (`straight`, `elbow`), `label` (text) |
| `section` | `name`, `color` (tint token name) |

- **Text** is an object: `{"s": "<plain string>", "marks": [...]}`. A mark is one of `{"bold": [start, end]}`, `{"link": [start, end], "href": "<address>"}`, or `{"line": <line index>, "list": "bullet" | "number", "level": 1..3}`. The browser works out the numbering. Links must start with `http://`, `https://` or `mailto:`. `start` and `end` count UTF-16 code units, as the browser's strings do: an emoji counts 2. Half an emoji (a lone surrogate) is refused with `bad_input` (fixed 7 Dec 2026, PR #23).
- **Colours** are token names from the fixed list of nine tints (`blue`, `cyan`, `green`, `orange`, `pink`, `purple`, `red`, `teal`, `yellow`), never colour values.
- **Sections** do not own their contents. There is no `section_id` on elements. As built in step 6: `name` is a plain string, not a text object, of at most 100 characters counted as board names are, with no control characters (so one line). It may be empty; the browser then shows "Section" without storing it. Sizes (proposed, in `core/limits.py` and `gui/limits.js`): a section placed with a click is 600 by 400, and a drawn or resized one keeps at least 100 on each side. Moving a section and what is inside it is one `set` for each, sent by the browser in one call; the server knows nothing of contents. Arrows may end on a section.
- **Rows and columns** of a table have stable ids (same format as element ids), so adding or removing one does not move anyone else's cell edits.
- **Tables, as built in step 7.** `row_ids` and `col_ids` each hold 1 to 50 (rows) or 1 to 20 (columns) ids, none twice, and no id in both. `col_widths` names only columns of the table, each from 40 to 100,000; a column without a width is 160 wide. `cells` holds only non-empty cells, keyed `"<row id>:<col id>"` with a row and a column of the table, each a text object. A row is as tall as its tallest cell needs (at least 36); the browser works this out and sends `w` and `h` with each change, as for stickies. Proposed sizes in `core/limits.py` and `gui/limits.js`: a new table is 3 by 3, columns 160, rows at least 36, cell padding 8, cell text 14. **Table styles (Juan's FigJam review, 10 Dec 2026).** `font_size` sets the whole table's text size; a table without it uses 14. `cell_styles` styles cells, empty cells too: `fill` is `ink` (the primary text colour, so dark in the light theme), `muted` (the secondary background) or a tint; `color` is `ink`, `paper` (the surface colour) or a tint, and without it the text takes the colour that reads on the fill (paper on ink, the tint's "on" colour on a tint); `size` overrides the table's. A `set` of `cell_styles` merges per cell and per key; `null` (or fill `"none"`) clears a key, `null` for a cell clears its style, and an empty map is dropped. `font_size: null` goes back to 14. Deleting a row or a column drops its styles. A Pana may send `row_styles` beside `rows` on a create; the server turns it into `cell_styles`.
- **Shape and text sizes** (step 4, proposed, in `core/limits.py` and `gui/limits.js`): a shape placed with a click is 200 by 200, and a drawn or resized one keeps at least 20 on each side; shape text has 16 padding. Text box sizes are 16, 24 and 40 board units, with a line height of 1.4 times the size. A list line is indented 24 per level at the 16 size. `fill` is a tint name or `none`.
- **Sticky sizes** (decided 7 Dec 2026, in `core/limits.py` and `gui/limits.js`): 200 wide when square, 400 when `wide`; at least 200 high, and taller when the text needs it (16 padding). The browser grows `h` with the text and sends it with the `text` change. A new sticky is yellow and shows its author. Quick-add puts the neighbour 40 away.

### Z keys

`z` orders elements from back to front. It is a fractional key, so a new key always fits between two others without renumbering anyone.

- Digits are base 62, `0-9A-Za-z`, in ASCII order, so plain string order is the drawing order.
- A key is an integer head and a fraction. The head is one letter that says how many digits follow it (`a` is one digit, `b` two, and so on; `Z`, `Y`, ... for keys below `a0`). The first key is `a0`.
- The fraction never ends in `0`, so each position has one spelling. At most 64 characters.
- `core/zkey.py` and `gui/ids.js` have the same `between`, `above` and `below`. `tests/gui/zkey_vectors.json` holds shared cases; running `tests/backend/test_zkey.py` as a script writes it again.
- The server checks a `z` only for its form. Two elements with the same `z` are drawn in id order.

### Checks on every element

The server checks the merged result of every create and set, not only the fields sent:

- Every required field for the type is present and has the right type.
- Numbers are finite (JSON `NaN` and `Infinity` are refused), and `true` and `false` are not numbers. Sizes are greater than 0 and at most 100,000. Positions are within ±10,000,000.
- Text and names are within the limits of section 13.
- Token names are from the list.
- A arrow's `from_id` and `to_id`, when set, name a live element on the same board that is not an arrow, and not the same element for both ends. Each end has either an element or a free point: an attached end has a null point and an anchor or null (null means the side facing the other end), a free end has a null anchor and a point within the position limits (step 5).
- An arrow's `x`, `y`, `w` and `h` are only the box around it when it was last written (the browser sends them, at least 1 wide and high). Nothing reads them to draw it; the ends do that.
- Unknown fields are refused (`bad_input`), so a typo never gets stored silently.

## 7. The change format

`sync` carries a list of changes, as one JSON string. There are four kinds.

```json
[
  {"op": "create", "el": {"id": "a1...", "type": "sticky", "x": 0, "y": 0, "w": 200, "h": 200,
                          "z": "a0", "color": "yellow", "wide": false,
                          "text": {"s": "Idea", "marks": []}, "show_author": true}},
  {"op": "set", "id": "b2...", "fields": {"x": 120, "y": 40}},
  {"op": "set", "id": "t3...", "fields": {"cells": {"r1:c2": {"s": "Done", "marks": []}}}},
  {"op": "table", "id": "t3...", "action": "insert_row", "target": "r9...", "after": "r1..."},
  {"op": "delete", "id": "c4..."}
]
```

Any change may also carry `"via": "pana"` (section 9).

### `create`

- Adds the element. All fields for its type are needed, except what a Pana may leave out (next part).
- If an element with that id already exists and is live: if its `type` and every field the create sends are as stored, nothing changes (a retry), and the id is still answered in `created`; if not, it is refused as `bad_input` ("id already used"). Fields it leaves out are not compared, and it is not filled in or placed again, so a Pana's create with its own id stays safe to repeat (fixed in 0.11.1; before, the second send was refused).
- If an element with that id exists as a tombstone, the create brings it back with the new fields, and keeps its first author. This is how undo of a delete works, for the browser and for a Pana.

### Creates from a Pana: what the server fills in

To make Panas less error-prone, a create may leave out these fields, and the server fills them:

| Left out | The server uses |
|---|---|
| `id` | A new random id. A create may carry `"ref": "<any short name>"` instead, and other changes in the same call may use that ref anywhere an id is expected (a arrow's `from_id`, a later `set`). The reply maps each ref to its real id. |
| `z` | A key above everything on the board, in the order of the creates. |
| `w`, `h` | The default size for the type, from `core/limits.py`. The GUI has the same numbers; a test checks that they match. |
| `color`, `fill`, `style`, `size`, `wide`, `show_author`, `locked`, `marks` | The defaults in `core/limits.py`. |
| `x`, `y` | Grid placement (below). |

The browser always sends complete creates. The defaults are there for Panas, but anyone may use them.

As built in step 11 (`core/place.py`, 8 Dec 2026), where it differs from or adds to the table:

- Only fields that are **left out** are filled in. A field sent with a wrong value (a text that is a plain string, an unknown colour) is still refused, so a typo never becomes a default.
- Also filled in: `text` (and an arrow's `label`) as empty text, a text box's `fixed_width` (false), a section's `name` (empty), an arrow's `from_id`, `to_id`, anchors and points (null, so each end still needs an id or a point), and a table's `col_widths` (`{}`).
- A table may be given as `"rows": [["Name", "Owner"], ["Ship", "Ana"]]`, rows of plain strings. The server makes the row and column ids (20 characters), the non-empty cells and the size. A table with neither `rows` nor ids is an empty 3 by 3.
- The string defaults (yellow stickies, blue shapes and sections, medium text, straight arrows) are those of the browser's tools; a test reads `gui/tools/*.js` to check them. They live in `core/place.py`, not `core/limits.py`, because `limits.py` holds numbers only.
- Sizes: a sticky's `h` is a guess at what its text needs, using the browser's font size and line height (`STICKY_FONT`, `STICKY_LINE`, `AUTHOR_FONT` in `gui/limits.js`, checked by a test), at least 200. A text box's `w` and `h` are a guess from its longest line and its line count. A table is 160 per column and at least 36 per row. An arrow without a box gets the box between the centres of its ends.
- `ref` and `in_section` go next to `op`; inside `el` they are accepted too. A ref is 1 to 40 characters; a ref used twice in one call is refused (`bad_input`). Refs are swapped for ids before anything is applied, so a later change may use a ref, and so may an earlier one.
- A create with no `id` is **not** safe to repeat: each send makes a new element. A Pana that wants a safe retry sends its own id. `SKILL.md` says so.
- A ref used twice in one call refuses the second create, and the refusal names the ref (0.11.1). A `set` with `in_section` and no fields, for an element that does not exist, is refused as `not_found` (0.11.1; it was `bad_input`).
- The `sync` answer also has `created`, the ids this call created (or brought back), in order, so a Pana can undo its last change. Each `refused` entry also carries the English `detail`, and the `ref` of a create that had one.
- **A create of a type Whiteboard does not know** (spec #183, found on the host on 10 Dec 2026, built the same day). Before, such a create with no `x` and `y` reached grid placement before `model.check` saw it, and was refused with "w and h must be above 0 and at most 100000.": a detail a Pana cannot act on. On the host, a Pana's flowchart lost every step box this way (and the arrows to them, refused because their end was refused), and the Pana read the call's `"ok": true` as success. Now filling in a create (`place.fill`) refuses an unknown `type` first, with the same detail `model.check` gives ("type must be one of: arrow, diamond, ellipse, rect, section, sticky, table, text."; both use `model.bad_type`). Code `bad_input`, with the create's `ref`. The rest of the call still lands. A test in `test_skill_doc.py` sends a create of an unknown type and an arrow to it, with and without `x` and `y`, and checks that both are refused with their refs, the detail names the types, and the other creates land; another resends the two, fixed, with the same refs.

### Grid placement

A create without `x` and `y` is placed by the server, in the same transaction:

- A create may carry `"in_section": "<section id, ref or name>"`. A name must match exactly one live section on the board, or the change is refused as `bad_input`.
- **Inside a section:** the placed elements are laid out in a grid, left to right and top to bottom, below the section's name, with the gap from `core/limits.py`. Columns: the square root of the count, rounded up. If the grid does not fit, the section grows to the right and down to fit it, and the section's new size is part of the same change.
- **Without a section:** the grid starts to the right of the board's existing content, level with its top, with a wide gap. On an empty board it starts at 0, 0.
- Creates that carry their own `x` and `y` are left where they are.
- Placed elements of one call share one grid, in the order they were sent.

As built in step 11 (`core/place.py`, 8 Dec 2026):

- **Columns inside a section** are as many as fit in its width (padding 40, gap 40), not the square root, so a retro's side-by-side sections grow down and never into each other. A new section made in the same call with no `w` of its own is sized first for a square-root grid, before the board's free grid is laid out, so the two never overlap. If not even one column fits, the section grows to the right too.
- **Below what is there.** The grid starts below the lowest element already inside the section (centre inside its frame), with the gap, so a second call fills the section further down and never covers what is in it.
- **Growing** a section on the board is a `set` of its `w` and `h`, with the call's `via`, in the same call. A locked section, or one someone else holds, is not grown; the elements are still placed and may overflow it.
- **Beside the content**, the wide gap is 200 and the columns the square root of the count. Rows are as tall as their tallest element, columns as wide as the widest.
- **Moving into a section.** A `set` may carry `in_section` with no `x` and no `y` in its `fields` (`fields` may be empty). The server places the element in that section's grid as it does a create. This is how a Pana groups stickies by theme. A locked or held element is not placed; the `set` is refused as `locked` or `held`.
- `x` without `y`, or `y` without `x`, is refused (`bad_input`). A section cannot go `in_section` (`bad_input`). `in_section` naming an element that is not a section is `bad_input`.
- Arrows are never placed in a grid.
- The numbers (gap 40, padding 40, the wide gap 200) are `GAP`, `PAD` and `FAR` in `core/place.py`, not `core/limits.py`: every number in `limits.py` must also be in `gui/limits.js`, and the browser never places anything.

### `set`

- Merges `fields` into the stored element. Each field replaces the stored value. This is "last write wins per field".
- `text` and `label` are each one field: the whole text object is replaced.
- `cells` is merged **per cell**: each key in it replaces that cell; a cell set to `null` is cleared. Only one person works on a table at a time (section 9), so this mainly keeps each change small. As built in step 7: a cell set to empty text is cleared too, and a cell of a row or column that is no longer in the table (someone deleted it first) is dropped without a refusal: the delete wins.
- `type`, `id`, `author`, `author_name`, `author_via` cannot be set.
- A `set` on a missing element or a tombstone is refused as `not_found`.
- If the merged element is the same as the stored one, nothing is written and the board version does not move (a retry).

### `table`

Changes the order lists of a table on the server, so a retried insert or delete lands once.

| `action` | Effect |
|---|---|
| `insert_row`, `insert_col` | Puts `target` (a new id) right after `after` (an existing id, or null for the start). If `target` is already in the list, nothing happens (a retry). If `after` is not in the list (someone deleted it), it goes at the end. |
| `delete_row`, `delete_col` | Removes `target` and its cells (and its width, for a column). If it is already gone, nothing happens. |
| `move_row`, `move_col` | Moves `target` to right after `after`. If `target` is gone, nothing happens. |

A table may not end with zero rows or zero columns, nor pass the size limit (section 13).

As built in step 7 (`core/changes.py`, `table_action`, with the same rules in `gui/tools/table.js`, so the browser draws a change before the answer): `after` null puts the row or column first. Two inserts after the same row both land, the later one right after `after`. Deleting the last row or column is refused as `bad_input`. A `table` change on an element that is not a table is `bad_input`; on a locked or held table it is `locked` or `held`, as for a `set`. A table that would pass 50 rows, 20 columns or 90 KB is refused as `too_large`, with a detail that says so ("The table would be larger than 90000 bytes, too big for one call."). The browser then shows "This table is too big to save. Shorten some cells or remove rows."

### `delete`

- Turns the element into a tombstone: `deleted = 1`, a new board version. The `data` is kept until the tombstone is removed, so a pull can still say what was deleted.
- Deleting a tombstone again does nothing (a retry).
- **Arrows left behind.** When an element is deleted, any live arrow still attached to it turns that end into a free point at the anchor's last position, in the same transaction. The browser sends these arrow changes itself in the same call, so its undo covers them; the server does it for whatever the call left attached, which covers Panas. As built in step 5 (`core/changes.py`, `free_ends`): the anchor's position comes from the deleted element's stored box, and an end with no anchor takes the side facing the other end, by the same rule as `gui/canvas/route.js`. Locked arrows and arrows someone holds are freed too, since this keeps the board whole. The arrow is written with the `via` of the delete that freed it.

### Everything is safe to repeat

Every kind of change gives the same result if it arrives twice: a create of an identical element, a set to the same values, a table insert of an id already there, a delete of a tombstone. Votes are not changes in `sync`; they have their own calls (section 10). A call that changes nothing does not move the board version. So a browser that never got its answer simply sends the same changes again.

## 8. Sync and pull, step by step

### Why two calls

- `pull(board_id, since_version, presence)` is a **query**. An open board calls it about once a second when it has nothing to send.
- `sync(board_id, since_version, changes, presence)` is an **event**. A board calls it only when it has changes, as soon as they are queued (batched over a few tens of milliseconds).

After a successful event, the platform tells every open copy of the trick that data changed. If the once-a-second poll were an event, every open board would set this off every second. With the split, the signal means real changes only, and the GUI uses it as a hint to pull at once. `pull` still writes presence files, but not the database.

### `pull`

1. Read the caller (section 11). Find their role on the board. Refuse if they have no access (`not_member`) or the board is in Trash (`board_in_trash`).
2. Parse `since_version` (integer, 0 or more) and `presence` (section 9).
3. Write the caller's presence file.
4. Read `boards.version` and `floor_version`, in this order:
   - If `since_version` equals `version`: answer at once with no changes. A new, empty board has version 0, so `since_version` 0 there is this case.
   - If `since_version` is below `floor_version`, or above `version` (a bug, or a board built again): answer `reload: true` (next part).
5. Read the elements with `version > since_version`, tombstones included, in version order.
6. If the reply would pass about 1.5 MB encoded, answer `reload: true` instead.
7. Read everyone's presence files (section 9).
8. Read the board's vote round, if any (one indexed read; section 10, "Voting").
9. Answer.

```json
{"ok": true, "version": 412, "role": "editor",
 "changes": [ {"id": "...", "type": "sticky", "deleted": false, "version": 410, "updated_by": "...", "via": "", ...fields}, ... ],
 "presence": [ ... ],
 "me": "<the caller's id>",
 "holding": {"<element id>": 1733400000.5},
 "my_color": "teal",
 "pana_names": {"<caller id>": "<Pana name>"},
 "vote": null,
 "reload": false}
```

`my_color` is the caller's own people colour on this board (section 9), or null; the browser draws the caller's vote hearts with it (since 0.15.5). `pana_names` maps a caller id to their Pana's own name, for everyone here whose Pana has one, the caller included, so a Pana's changes can be labelled with its name (since 0.13.x, #60). `me` and `holding` are the caller's own id and fresh holds, with the time each was first held (section 9). The browser needs them to see whose hold came first when two people select the same element. `vote` is the caller's view of the board's round, or `null` (section 10, "Voting").

`role` is in every answer (`host`, `admin`, `owner`, `editor` or `viewer`, section 11), so a role change, a new Group Role or leaving the board's Group applies at once without a reload. A person who lost access (their row removed, taken out of the board's Group, or the board's Group changed) gets `not_member` on the next pull, and the GUI closes the board.

### `sync`

1. Read the caller and role, as in `pull`. A viewer's `sync` is refused as a whole (`role_refused`); viewers send presence through `pull` only.
2. Parse and check `changes`: valid JSON, a list, at most 2,000 changes. A malformed list is refused as a whole (`bad_input`); a longer list as `limit_reached` (section 13).
3. Write the caller's presence file (before the transaction, so the lock below sees it). Read everyone's presence files (for the selection lock).
4. `BEGIN IMMEDIATE`. Read the board row again inside the transaction.
5. For each change, in order:
   - Resolve refs to ids.
   - Check it against the rules below. If it breaks one, add `{id or ref, code}` to `refused` and go on to the next change. Changes are accepted or refused one by one; one bad change does not stop the rest.
   - Apply it in memory, check the merged element (section 6), and write it with version `version + 1`.
6. Fix arrows left attached to deleted elements (section 7). If a round is running, delete its votes on the elements this call deleted, so they go back to their voters for good (section 10, "Voting").
7. Check the board limits (section 13) against the result. If the call would pass one, roll back and refuse the whole call (`limit_reached`).
8. If anything changed, set `boards.version = version + 1` and update `element_count`. Commit.
9. If the call has `via: "pana"`, write the Pana's hold (section 9) with the ids that changed.
10. Read the elements changed since `since_version` (this includes the caller's own accepted changes, with their new version) and answer like `pull`, plus `refused`, `ids` and `created` (step 11). `"ok": true` covers the call, not each change: a caller must read `refused` to know what landed. `SKILL.md` tells a Pana to read it before answering its person (spec #183).

```json
{"ok": true, "version": 413, "role": "editor", "changes": [...], "presence": [...],
 "me": "...", "holding": {...}, "vote": null, "reload": false,
 "refused": [ {"id": "b2...", "code": "locked", "detail": "This element is locked."} ],
 "ids": { "idea1": "Xk3...", "idea2": "p9Q..." },
 "created": ["Xk3...", "p9Q..."]}
```

Before step 5, refs are swapped for ids, and what a Pana left out is filled in and placed (section 7), for the whole list at once, in the same transaction (`core/place.py`).

### Rules checked on each change

| Rule | Refused with |
|---|---|
| The caller is an editor, the Owner, an Admin or the Host. | `role_refused` |
| The element is not locked, unless the change is a `set` whose only field is `locked: false`. Applies to `set`, `delete` and `table`. | `locked` |
| A arrow being created or reattached does not attach to a locked element. An end that stays on the element it was on is not checked again, so an arrow to a locked element can still get a new label or style. | `locked` |
| The change does not touch an element that someone else holds with a fresh selection lock (section 9). This covers `set`, `delete` and `table`, and every cell of a held table. | `held` |
| The element exists and is live (`set`, `table`). A `delete` of an id that never existed is refused too; a delete of a tombstone is a retry. | `not_found` |
| The merged element passes the checks of section 6, and the text limits of section 13. | `bad_input` or `too_large` |

- `via: "pana"` is stored and shown. It never changes what a caller may do: rights come only from the caller's role.
- The browser undoes a refused change on screen and shows why, from the code.

### Tombstones and reload

- A tombstone is kept for 24 hours after its delete. Housekeeping then removes it and raises the board's `floor_version` to the highest version it removed.
- A `pull` or `sync` whose `since_version` is below `floor_version` might have missed a delete, so it gets `reload: true` and no changes. The same answer is used for a `since_version` above the board's version and for any reply that would pass about 1.5 MB. `since_version` 0 is not a reload by itself: it equals the version of a new board.
- On `reload: true`, the browser loads the board again through `get_board` pages and keeps its unsent changes on top.
- Undo of a delete still works after the tombstone is gone: the browser and the Pana keep the full element and send it back as a `create`.

### Board versions and the "no change" answer

- One `sync` call that changes something moves the board version by exactly one, whatever the number of changes. All changes of one call land under one version, so everyone sees a Pana's batch appear at once.
- A `pull` with nothing new reads two integers and the presence folder, and answers. That is the common case and must stay cheap.

## 9. Presence and the selection lock

### Files

- One file per person per board: `presence/<board_id>/<caller file name>.json` in the data folder.
- The caller file name is the caller id if it has only `A-Za-z0-9_-`, else the caller id in hex. The Host is `admin`.
- Each file is written only by its own person's calls, with a temporary file and a rename, so a reader never sees half a file and two people never write the same file.
- No lock is needed and the database is never touched for presence.

### What a person sends

`presence` is a JSON string, sent by every `pull` and `sync`. In an event it is still required by the schema; an empty string means "no change to my presence, but I am here".

```json
{"holding": ["<element id>", ...],
 "via": "pana" | "",
 "note": "added 20 items" | "",
 "phone": true | false}
```

- `holding` is what the person has selected: element ids only. Typing in a table cell holds the table's id. At most 1,000 ids; the browser does not let a person select more than that at once.
- A viewer's `holding` is ignored: viewers cannot select.
- `phone` (optional, false when left out; 0.15.5) is true from the read-only phone view. Such a person shows in "who is here" but cannot vote, so they do not count when the server checks whether everyone has voted (section 10, "Voting"). Anything other than true or false is `bad_input`.

The server adds the rest when it writes the file:

```json
{"caller": "<caller id>", "name": "<display name>", "color": "<people colour>",
 "sticky": true, "key": "<email or caller id>", "joined": 1733400000.1, "phone": false,
 "holding": {"<element id>": 1733400000.5, ...}, "via": "", "note": "", "seen": 1733400003.2}
```

- `holding` becomes a map from each id to the time the person first held it. An id the person already held keeps its old time; a new id gets the current time. If the person's file was 5 seconds old or more (their holds had lapsed), every id counts as new, so someone who held an element meanwhile keeps it.
- `name` comes from `people.display_name` or the `host` row, never from the caller.
- `color` is one of ten people colours (`PALETTE` in `core/presence.py`; `gui/colors.js` holds the same list with the hex values): `indigo`, `red`, `green`, `orange`, `purple`, `teal`, `magenta`, `blue`, `olive`, `cyan`. They are not the nine content tints. Since 0.15.5 (#135):
  - A person's own colour is FNV-1a of `key`: their email, lowercased, or the caller id when there is none (the Host, whose caller id is `admin`). So it is the same on every board and every screen (`color_of`, `color_key`).
  - On a new visit (no file, a file 10 seconds old or more, a different `key`, or a file from before 0.15.5) the server gives the person their own colour, or the next one in `PALETTE` that nobody else on the board has (`free_color`), and stores it with `sticky: true` and `joined`. They keep it until they leave, whoever comes or goes meanwhile. Past ten people, colours repeat.
  - Reading the files (`assign_colors`), two people who joined at once and kept the same colour are told apart: the later joiner (by `joined`, then caller id) moves to the next free colour, the same way for everyone viewing. That person's own next `pull` or `sync` stores the moved colour in their own file (`read_mine`, `keep_shifted_color`), so it stays theirs when the other person leaves. Only the caller's own file is ever written.
- `key` is what the colour hashes, `joined` when this visit started, `sticky` that the colour is kept for the visit, `phone` as sent.
- `note` is kept for 5 seconds after it was last sent, then dropped from the file on the next write.

### What a person gets back

Every file in the board's folder with `seen` in the last 10 seconds, except the caller's own: `caller`, `name`, `color`, `holding`, `via`, `note`, `seen`. The caller's own colour on this board comes back apart, as `my_color` at the top of the reply (null when they have no file), for their vote hearts. `holding` stays a map from id to first-held time, and is empty when `seen` is 5 seconds old or more (the hold is no longer fresh). Older files are skipped, and removed by housekeeping after an hour. The caller's own fresh holds come back apart, as `holding` at the top of the reply, next to `me` (section 8).

### The selection lock

- A person holds an element while their presence lists it in `holding` and their `seen` is less than 5 seconds old. The browser renews it with every pull while the selection lasts.
- Another person's `set`, `delete` or `table` change to a held element is refused as `held`. A held table refuses changes to every cell. Creating an arrow that attaches to a held element is allowed: it changes the arrow, not the element.
- **Two people, one element.** If two people hold the same element, the one with the earlier time holds it; on a tie, the lower caller id. The other person's GUI sees this on its next pull and drops that element from its selection, with anything typed in it.
- **A Pana's changes.** A `sync` with `via: "pana"` writes the Pana's person's presence with `holding` set to the ids that call changed and `note` set to what it did. Nobody renews it, so the hold ends after 5 seconds; it is there so others see "<person>'s Pana" on those elements. A Pana's changes to elements others hold are refused as `held`, like anyone's.
- **Locks, votes and the selection lock are separate.** A `locked` element can still be selected and held. A held element can still get votes.

## 10. Every call

Inputs that are lists or objects travel as one `string` field holding JSON. Query parameters are declared `string` and converted in the handler. Every event field is required by the schema; an "empty" input is sent as an empty string.

### Queries

| Query | Params | Who | Returns |
|---|---|---|---|
| `pull` | `board_id`, `since_version`, `presence` | viewer | Section 8. |
| `list_boards` | none | anyone | `boards`: the boards the caller may see, not in Trash: the boards they own, the boards with a `members` row for them, and the boards of the Groups they are in; every board for the Host and Admins (section 11). Each has `id`, `name`, `role` (`host`, `admin`, `owner`, `editor` or `viewer`, as `board_role` gives it, section 11), `via` (how the caller reaches the board, for the "Mine" and "Shared with me" filters: `owner` when it is theirs, `row` through a `members` row, `group` through the board's Group, or `all` for the Host and Admins on a board they reach only through their mark; the first that applies), `updated_at` (the newest element change, else the board's `created_at`), `element_count`, `thumb_version` (the Board version of the board's thumbnail, or null when it has none; issue #117), `board_version` (the board's own Board version, `boards.version`; issue #175: with both, the browser tells an out-of-date thumbnail and redraws it when the list heals itself, `whiteboard-frontend.md`, section 15), and the board's Group: `group_id`, `group_name` and `group_role`, or all three null for "No group". Each board also has `members` (issue #115): the board's Members without the caller, for the card's Member row: the Owner first, then Editors, then Viewers, each by name (ignoring case). Someone in the board's Group counts with the Group's Role, unless their own row decides; each person comes once. Each entry is `name` (the `people.display_name`, which can be empty) and `color`, the person's own people colour from their email (`person_color`, the rule of section 9 before a board's collision shift), so the card, the members panel, People and "Who is here" agree (since 0.15.5). No id and no email. The Host and Admins who have no row and are not in the Group are never in it. A board shared with nobody else has an empty list. One query (`CARD_MEMBERS`), grouped in Python: for the Host and Admins every board not in Trash, for a Collaborator only the boards they see (`SEES`, the same rule as the list), so a Collaborator's call never reads other boards' Members. On a Collaborator's first visit it adds their `people` row, or binds the Circle row with their email, in a short write transaction (section 11). Also `is_host` (true only for the Host) and `is_admin` (true for the Host and every Admin) (proposed: `is_host` replaces 0.15.x's `is_host_owner`), `groups` (every Group, by name: `id`, `name`; for the filter and the New board picker), `admin_name` (the Host's display name, or null; the field name is kept from before), `my_id` (the caller's person id, null for the Host), and `my_name` (the caller's `people.display_name`, or null when empty; since issue #65 a Collaborator always has one). Also `in_trash`: how many boards `list_trash` would list for the caller. Also `version`: the host's manifest version. The list's footer compares it with the GUI bundle's own version, so a cached old bundle shows (issue #67). The 0.14.x and 0.15.x fields `is_host_owner`, `is_manager`, `manager`, `access_requested`, `access_requests`, `manager_requested` and `manager_requests` are no longer sent from 0.16.0. |
| `get_board` | `board_id`, `cursor` | viewer | A page of live elements (below). |
| `read_board_text` | `board_id` | viewer | The board as plain text, for Panas (below). |
| `list_votes` | `board_id` | viewer | `votes`: every ended round of the board, newest first (section 10, "Voting", "Past votes"). A running round is left out. |
| `list_members` | `board_id` | viewer | `members`: the Host row first (`host: true`, display name, `id` null, cannot be removed), then the Owner (`owner: true`, with `id`, `display_name`, `joined`; when the Host owns the board, the Host row has `owner: true` and there is no second row, proposed; the panel always shows the Host row, under the Owner, issue #205), then each person with a `members` row, by display name: `id` (the person id), `display_name`, `role`, `joined` (whether their `people.caller_id` is bound), all from `people`. Admins show only when they have a row or are the Owner. Then `group`: the board's Group (`id`, `name`, `role` = `boards.group_role`), or null for "No group", with `people`: everyone in it by display name (`id`, `display_name`, `joined`, and `own_row`: true when they also have a `members` row, which decides their Role). A Group person is shown, not editable, in this list. Every row and Group person also has `color`: the person's own people colour from their email (the Host row: from `admin`), for the Avatar (since 0.15.5). No email. Also `me`: the caller's person id, or `"admin"` for the Host. |
| `list_people` | none | anyone | `people`: every row by display name: `id`, `display_name`, `joined`, `color` (the person's own people colour from their email, since 0.15.5). Only the Host also gets `email`, `source`, `seen_at`, `admin` (true for an Admin, issue #122), `groups` (each person's Group ids) and `owned`, how many boards the person owns, Trash included: the number `remove_person` would answer, so "Remove from Whiteboard" can say it before it asks (one `GROUP BY owner_id` count over `boards`; issue #185, proposed). Everyone uses it as the picker in "Who has access"; the Host also for People and "Add people" to a Group. Also `circle`: the Host's Circle people whose email is not in `people`, each `key` (the first 16 hex characters of the SHA-256 of the lowercased email) and `display_name`, plus `email` for the Host only; and `circle_ok`. Circle names lose control characters, and an email listed twice comes once. An empty Circle name stays empty for everyone but the Host, who sees the part of the email before the `@` instead; `add_circle_member` stores it empty, and the person's first call fills it from their email (section 11). The Circle is read with a 2 s timeout; if it fails, `circle` is empty and `circle_ok` is false, and the call still succeeds. Before 0.16.0 only owners, Group managers and admins could call it. |
| `read_circle` | none | the Host only | The Host's Circle: `people`, a list of `display_name` and `email`, each with `listed` (already in `people`). It calls `GET /tricks/com.pana.panas/_api/queries/get_circle` on the host over the loopback, with a 5 s timeout. The address is `http://127.0.0.1:<WEBHOOK_PORT>`: every handler inherits `WEBHOOK_PORT` from the server, and 8443, the platform's default, is the fallback (`pana-platform.md`, section 3, 7 Dec 2026). `WHITEBOARD_CIRCLE_URL` overrides the whole address in tests and the dev server. Not documented for tricks; any failure answers `circle_unavailable`. |
| `list_groups` | none | anyone | `groups`, every Group by name: `id`, `name`, `count` (people in it), `boards` (boards in it, Trash included, so the Host sees before `delete_group` how many boards will lose it; proposed), and `people` (person id, display name, `joined`, `color`), for the Group picker and the preview of changes to Group access in Share. Everyone sees every Group: any Collaborator may put their board in any Group. The 0.15.x fields `managers` and `manager` are no longer sent. |
| `list_trash` | none | anyone (the list is filtered) | `boards`: the boards in Trash that the caller owns (every board in Trash, for the Host and Admins), newest deletion first: `id`, `name`, `element_count`, `deleted_at`, and `days_left`, the days before housekeeping deletes it for good, rounded up (15 just after the delete, 1 on its last day, 0 once it is due). Someone who owns nothing in Trash gets an empty list. Editors, Viewers and Group people never see a board in Trash. |
| `get_thumbnails` | `board_ids` (up to 20 board ids, by commas) | anyone (the list is filtered) | `thumbnails`: for each asked board the caller may see (as `list_boards` shows it, not in Trash) that has a picture: `board_id`, `board_version`, `type` (`image/webp` or `image/jpeg`) and `image` (base64). Boards the caller may not see, unknown or malformed ids and boards with no picture are left out: never an error for the whole call. More than 20 ids: `bad_input`. Twenty pictures of at most 32 KB fit well under the 2 MB reply. |
| `overview` | none | the Host only | `schema_version`, board count, element count, database size. Cheap; for Backstage's health check. |
| `get_language` | none | anyone | `lang`: the caller's screen language (`en`, `es` or `pt`), or null when no Pana has set it. The Host's row is keyed `admin`, everyone else's by their person id. The GUI reads it at boot (frontend section 4). Since 0.15.5 (#135). |

#### `get_board` paging

- First call: `cursor` is empty. The answer carries `as_of` (the board version at that moment), `role`, and the board's name.
- Pages walk live elements ordered by id. Each page stops before it would pass about 1.5 MB encoded, and carries `next_cursor` (the last id) or null at the end.
- After the last page, the browser calls `pull` with `since_version = as_of`. That brings anything changed while the pages were loading, deletes included.
- An element seen twice (in a page and in the catch-up pull) keeps the copy with the higher board version.
- No snapshot is made and no lock is held between pages.

#### `read_board_text`

For a Pana that wants to read or summarise a board. Text only, no positions beyond what grouping needs.

- Each section, by name, with the elements whose centre is inside its frame, top to bottom then left to right.
- Then the elements in no section.
- A sticky is one line with its text and author. A shape or text box is its text. A table is its rows, cells separated by `|`. A arrow is `<from text> → <to text>` with its label.
- A running round adds one line with its prompt and nothing else. Results of an ended round add `(votes: n)` to each line that got votes, and a last line with the top elements. Who voted is never in it.
- Each line carries the element's id in brackets, so the Pana can act on it.
- If the text would pass about 1.5 MB, it is cut and `truncated: true` is set.

As built in step 11 (`core/readtext.py`, 8 Dec 2026): the answer is `board` (`id`, `name`), `role`, `version` (the board version it was read at, one read transaction), `bounds`, `text` and `truncated`. `bounds` (added in 0.11.1) is the box around the live elements, arrows left out (`x`, `y`, `w`, `h`), or null on an empty board, so a Pana places a recipe beside the content without paging through `get_board`. The text starts with `Board: <name>`. Sections are `## Section "<name>" [<id>]` (an unnamed one reads "Section"), sorted top to bottom then left to right, with "(empty)" when nothing is in them; an element whose centre is in several sections counts for the smallest. Then `## Not in a section` (`## Elements` on a board with no sections), then `## Arrows`: arrows get their own group, because their box is not where they are drawn. Lines: `- [<id>] sticky: <text> (<author>)`, where the author is "<name>'s Pana" when a Pana made it; `- [<id>] rectangle: <text>` (also `ellipse`, `diamond`, `text`); a table is `- [<id>] table, 2 rows by 3 columns:` and one `  | a | b | c |` line per row; an arrow is `- [<id>] arrow: "<from>" → "<to>" (label: <label>)`, with `(free end)` for an end on no element. New lines inside a text show as ` / `. `(locked)` marks a locked element. A running round adds `A vote is running: "<prompt>". Its results show when it ends.` (`A vote is running. Its results show when it ends.` when it has no question, since #211); an ended one adds `Results of the vote "<prompt>" (ended):` near the top, `(votes: n)` on lines that got votes, and a last `Top:` line with the elements among the three highest totals, ties included. Since 0.15.5 (#135) the GUI marks only the winners (the single highest total, ties included), so this line can name more elements than the board marks; `top_ones` in `core/readtext.py` was not changed. Who voted is never in it. An empty board reads "The board is empty."

### Events

| Event | Fields | Who | Effect |
|---|---|---|---|
| `sync` | `board_id`, `since_version` (integer), `changes`, `presence` | editor | Section 8. |
| `create_board` | `name`, `group_id` | anyone | New empty board, owned by the caller: `owner_id` is the caller's person id, or null for the Host. No `members` row is made for the Owner. An empty `group_id` (or none at all, from an old tab or a Pana) is "No group"; any Group may be picked, the caller does not have to be in it (`not_found` for an unknown id). The board's `group_role` is `editor`, always (11 Dec 2026, Juan decided). Answers `board` (`id`, `name`, `role`, `updated_at`, `element_count`, `group_id`, `group_name`, `group_role`). Before 0.16.0 a caller had to be in the chosen Group. |
| `rename_board` | `board_id`, `name` | owner | |
| `duplicate_board` | `board_id`, `name` | owner of the board | New board with the live elements, same ids, each at version 1, and board version 1 (0 when the board is empty). Each element keeps its author (`updated_by`, `via`). The copy has the content only: no members, no Group ("No group", `group_role` `editor`), no tombstones and no vote rounds. The caller owns it (`owner_id` is their person id, or null for the Host), also when an Admin or the Host duplicates someone else's board. A `group_id` field sent by an old tab is ignored. The original's thumbnail is copied (issue #119): a picture of the original's current Board version gets the copy's Board version, so the copy's card shows it as up to date; an out-of-date picture gets `thumb_version` 0, so the browser still draws it again; an empty copy gets no picture. Answers `board` like `create_board`, with the copy's `thumb_version` and `board_version` (1, or 0 when empty; issue #175). A board in Trash cannot be duplicated (`board_in_trash`). |
| `delete_board` | `board_id` | owner | Sets `deleted_at`. The board goes to Trash with its thumbnail (issue #119); everyone on it gets `board_in_trash` on their next call. Answers `board` (`id`, `deleted_at`, `days_left`). A board already in Trash is refused (`board_in_trash`). |
| `restore_board` | `board_id` | owner | Clears `deleted_at`; members, content and thumbnail come back as they were. Answers `board` as a `list_boards` row, with `thumb_version` and `board_version`. Restoring a live board changes nothing. A board past its 15 days (`days_left` 0) is refused with `not_found`: housekeeping may already be deleting it, and a restore could bring back half a board. |
| `save_thumbnail` | `board_id`, `board_version` (integer), `image` | editor | Stores the board's picture (issue #117). `image` is a WebP or JPEG in base64, at most 32 KB before base64 (`too_large`), checked by its first bytes (`bad_input` for anything else); an empty `image` deletes the stored picture (an empty board). `board_version` is the Board version the picture shows: newer than the board, `bad_input`; lower than the stored picture's, the save is ignored (`saved: false`), so a slow browser never puts back an older picture. Answers `saved` and `thumb_version`. |
| `set_member` | `board_id`, `person_id`, `role` | owner | Adds or changes a person's own row, `editor` or `viewer`. The person id must be in `people` (`not_in_people`); the GUI sends the id of the person picked. The Owner is refused (`owner_fixed`). The row decides over the board's Group, up or down: a person in a Group with "can edit" can be given "can view" here. Answers `member`. |
| `add_circle_member` | `board_id`, `circle_key`, `role` | owner | Adds a person from the Host's Circle to the board in one step. Reads `get_circle` again and finds the entry whose key matches (`not_in_circle` otherwise, `circle_unavailable` if it cannot be read); adds them to `people` as `add_person` does (`source: circle`, safe to repeat, the People limit applies), then adds or updates their row as `set_member` does. The key, not the email, travels from the screen, so only the Host ever sees an email. Answers `member`. |
| `remove_member` | `board_id`, `person_id` | owner | Deletes the person's own row and their presence file. Refuses the Owner (`owner_fixed`). If the person is in the board's Group, they keep the Group's access (and their presence file is then left alone, proposed); otherwise they get `not_member` on their next call. Removing a person with no row changes nothing and answers `ok`. |
| `set_board_group` | `board_id`, `group_id`, `group_role` | owner | Sets the board's Group. `group_id` empty is "No group" (`group_id` null); any Group may be picked (`not_found` for an unknown id), the caller does not have to be in it. The Group always gets "can edit": the call stores `group_role` `editor`, also with "No group". `group_role` may be empty or `editor`; `viewer` or anything else is `bad_input` (11 Dec 2026, Juan decided; before, `viewer` or `editor`, and empty kept the stored one). The change applies on everyone's next call: a person who had access only through the old Group gets `not_member`. A board in Trash answers `board_in_trash`, as for every call but `restore_board` (proposed). Answers `board` as a `list_boards` row. Safe to repeat. New in 0.16.0. |
| `set_admin_name` | `display_name` | the Host only | Sets the Host's display name (the call name is kept from before). |
| `set_my_name` | `display_name` | anyone | Sets the caller's own `people.display_name`. The GUI asks for it only as a fallback, when `my_name` is null: the back end names every Collaborator (section 11). The Host uses `set_admin_name`. |
| `set_language` | `lang` (`en`, `es` or `pt`, or empty to clear) | anyone, for themselves only | Stores the caller's screen language in `languages` (section 4), for every board and the list; empty deletes the row, and the screen follows the browser again. Anything else is `bad_input`. Answers `lang` (null when cleared). The person's Pana sends it, from the language its person chats in most (`SKILL.md`, "Language"); the GUI never does. Since 0.15.5 (#135). |
| `add_person` | `email`, `display_name` | the Host only | Adds a person from the Host's Circle to `people` (`source: circle`, no `caller_id`, a new person id). The email comes from `read_circle`; nobody types it. If the email is already listed, answers that person unchanged, so it is safe to repeat. Answers `person`. |
| `set_person` | `person_id`, `display_name`, `manager` (boolean, ignored since 0.14.0) | the Host only | Updates the name of a person in `people` (`not_found` otherwise). An empty `display_name` keeps the stored name. Answers `person`. |
| `set_admin` | `person_id`, `admin` (boolean) | the Host only | Marks or unmarks a person in `people` as an Admin (`not_found` otherwise). An Admin calling it gets `host_only`. Safe to repeat. Unmarking takes effect on the person's next call: they keep their own boards and rows. Answers `person`, with `admin`. Issue #122; the Host only since 0.16.0 (before, any admin). |
| `remove_person` | `person_id` | the Host only | Deletes the person's `members` rows, `group_people` rows, `languages` row and presence files, sets `owner_id` (and `owner_email`) to null on every board they owned, Trash included, so the Host becomes the Owner (the boards keep their Group, Group Role and other rows), and deletes the `people` row. This is the only call that changes a board's Owner. It works on an Admin too. It cannot stop the Pana share; if the person calls again, a new `visit` row is made, with access to no board. Answers `ok` and `boards`, how many boards the Host now owns from them (proposed). |
| `create_group` | `name` | the Host only | Adds a Group with a new id. Name trimmed, 1 to 60 characters, unique ignoring case (`name_taken`). At most 50 Groups (`limit_reached`). Answers `group` (as a `list_groups` row). |
| `rename_group` | `group_id`, `name` | the Host only | Renames it, with the same checks (`not_found` for an unknown id). Answers `group`. |
| `delete_group` | `group_id` | the Host only | In one write transaction: sets `group_id` to null on every board of the Group, Trash included (their `group_role` is left as it was, proposed), deletes its `group_people` rows and the Group. Allowed at any time. The boards keep their Owner and their own rows; the Group's people lose the access that came only through it, on their next call. Answers `ok` and `boards`, how many boards lost the Group (the GUI shows that count before it asks, from `list_groups`). `not_found` for an unknown id. |
| `add_group_person` | `group_id`, `person_ids` (a JSON list), `circle_keys` (a JSON list) | the Host only | Puts people in the Group: each person id must be in `people` (`not_in_people`, and nothing is added); each Circle key is found in the Host's Circle as `add_circle_member` does it (`not_in_circle`, `circle_unavailable`) and the person is added to `people` first (`source: circle`). Either list may be empty (`[]` or an empty string). Someone already in it is left as they are, so it is safe to repeat. They get the board's `group_role` on every board of the Group on their next call. At most 200 people per Group (`limit_reached`). Answers `group`. |
| `remove_group_person` | `group_id`, `person_id` | the Host only | Takes the person out of the Group (`not_in_group` when they are not in it). Only the access that came through the Group goes: the boards they own (in that Group or not) stay theirs, and their own `members` rows stay. Answers `group`. Before 0.16.0 the boards they owned in the Group went to the Host; not any more. |
| `update_timer` | `board_id`, `action`, `revision` (integer), `minutes` (integer) | viewer | Controls the shared board timer. |
| `start_vote` | `board_id`, `prompt`, `votes_each` (integer), `minutes` (integer; 0 for no time limit) | editor | Starts a round (section 10, "Voting"). |
| `end_vote` | `board_id` | the round's starter; owner only while the starter is not on the board | Ends the running round (`end_reason` `person`). |
| `vote` | `board_id`, `element_id`, `delta` (integer, 1 or -1), `via` | viewer | Adds or takes back one of the caller's votes. |
| `clear_vote_results` | `board_id` | editor | Takes the results off the board: marks every round of the board `cleared`. The rounds stay in past votes. |
| `show_vote_results` | `board_id`, `round_id` | editor | Puts the results of a past round back on the board: marks every other round `cleared` and this one not. `not_found` for a round that is not this board's or has not ended; `vote_running` while a round runs. |
| `housekeeping` | none | the Host only | Runs housekeeping now (section 14), with a budget of 20 seconds. Called by the weekly routine. Answers what it removed: `boards`, `tombstones`, `presence_files`, `backups`, and `done` (false when work was left for the next run). |

- Every event answers `{"ok": true, ...}` with what it changed, or an error.
- **Removed in 0.16.0.** `set_owner`, `set_group_manager`, `request_access`, `dismiss_access_request`, `request_manager` and `dismiss_manager_request` are gone. The dispatcher answers them like any name it does not know, `unknown_call`, and a tab still open on 0.15.x reloads. There is no call that hands a board over.
- Board names and prompts are trimmed and must not be empty.
- PNG export happens in the browser. It has no call.
- There are no template calls in the MVP. A Pana makes a retro or a brainstorm through `sync`, following the recipes in `SKILL.md`.

### Shared board timer (#200)

Migration 012 adds one `board_timers` row per board that has used a timer. A running timer stores a deadline in Unix seconds, a paused timer stores the remaining seconds and an ended timer keeps only its revision. Expiry needs no write. Deleting the board permanently removes the row. A duplicate starts idle.

Every `pull`, `sync` and `update_timer` returns `timer` with `revision` (initially 0), `status` (idle, running, paused or finished) and `seconds` remaining. A Member can send `start` (1 to 60 minutes), `pause`, `resume`, `add` (one minute, capped at 60 remaining) or `end`. Send 0 minutes for actions other than start. Inside one write transaction the server checks access, status and revision. A successful action advances only the timer revision and returns `applied: true`. A stale or inapplicable action returns the current timer and `applied: false`. Voting and editing run independently.

### Voting

- **Starting.** `start_vote` is refused with `vote_running` if a round already runs on the board. Otherwise it closes the last round if it ended by itself (it writes the `ended_at` and `end_reason` worked out below, so `one_open_round` holds), marks every older round `cleared`, inserts the new round, and deletes the oldest rounds and their votes beyond `MAX_PAST_VOTES` (50) ended rounds. Before #216 (15 Dec 2026) it deleted every older round. `prompt` may be empty (#211): it is trimmed and up to 200 characters; the GUI then shows "Vote on the ideas". `votes_each` is 1 to 20; the GUI offers 3. `minutes` is 0 (no time limit) or 1 to 60; the GUI offers 3. Every key of an event schema is required (section 2), so a caller that wants no limit sends 0.
- **Time limit.** A round with `minutes` stores `ends_at = started_at + minutes * 60`. A round whose `ends_at` has passed counts as ended everywhere: `vote` and `end_vote` answer `no_vote`, `pull` and `sync` answer its totals, and a new round can start. Nothing is written when the time runs out, so `pull` stays read-only; `ended_at` stays null on such a round until the next `start_vote` closes it. Every answer works out its end the same way (`_ended` in `core/votes.py`): `ended_at` and `end_reason` when written; else the earlier of `ends_at` (`time`) and `all_voted_at + 10` (`all_voted`) that has passed. The clock is `core/clock.py`.
- **Voting.** `vote` needs a running round (`no_vote`) and a live element of type `sticky`, `rect`, `ellipse`, `diamond` or `text` (`not_votable`). Locked and held elements can get votes. `delta: 1` adds one if the caller has votes left (`no_votes_left`); `delta: -1` takes one back, and does nothing if the caller has none there. Any role may vote, viewers included. A call with `TRICK_PAYLOAD_VIA` of `pana` is refused as `role_refused` (see below).
- **Closing when everyone has voted** (0.15.5, #135). After each `vote` call, the server checks who is here: every presence file of the board seen in the last 10 seconds (`presence.read_all`), whoever wrote it last (the person or their Pana), without the read-only phone view (`phone: true`), plus the caller. When each of them has used all `votes_each` votes on live elements, it sets `all_voted_at` (once); when someone has votes left again, it clears it (`note_all_voted` in `core/votes.py`). A deletion that gives votes back (`forget`) also clears it. The round counts as ended `VOTE_GRACE_SECONDS` (10) after `all_voted_at`, the same way as a passed `ends_at`: nothing more is written, so `pull` stays read-only. This is checked on `vote` calls only, so someone who opens the board during those 10 seconds does not hold the round open (accepted).
- **The board is read-only while a round runs** (#169, 10 Dec 2026). While a round runs on the board, these calls are refused with `vote_running` and change nothing: `sync` with any element change (a `sync` with no changes, which only carries presence and holds, still works), `rename_board`, `delete_board`, `set_member`, `add_circle_member`, `remove_member` and `set_board_group`. The rule has no exception for the starter, the Owner, Admins or the Host, and none for a Pana. `vote`, `end_vote`, `pull`, `get_board`, `read_board_text`, `list_members`, `save_thumbnail` and `duplicate_board` (which makes a new board) work as usual. Calls of the Host that reach many boards at once (`remove_person`, `delete_group`) are not blocked.
- **The grace window.** For `VOTE_START_GRACE_SECONDS` (5) after `started_at`, `sync` still takes element changes, so a person who was typing when the round started, and learns of it at their next poll, does not lose their work. The client sends only changes made before it saw the round (front end, section 10). After the 5 seconds, every element change is refused.
- **Ending** (#210, 15 Dec 2026). `end_vote` is allowed to the round's `started_by`. Anyone who passes an `owner` check (the board's Owner, Admins, the Host) may end it only while the starter is not on the board: no presence file of the board seen in the last 10 seconds is the starter's (`presence.read_all`, phone view included). Anyone else gets `role_refused`. It writes `ended_at` and `end_reason` `person`. Before #210 the Owner, Admins and the Host could always end it.
- **What `pull` and `sync` carry.** `vote` is null when the board has no round, or none on the board (every round cleared). While a round runs: `{"id", "prompt", "votes_each", "started_by_name", "can_end", "mine": {"<element id>": n}, "left": n, "ends_in": n, "closing_in": n}`, where `mine` and `left` are the caller's own, `ends_in` is the whole seconds left (never below 0), or null when the round has no time limit, and `closing_in` is the whole seconds until the round closes because everyone has voted, or null (since 0.15.5). It is relative, so the host's clock and the browsers' clocks never have to agree. When `can_end` is true it also carries `here` (how many people are on the board, not on the phone view, the caller included) and `waiting` (the display names of those who still have votes left, sorted), for the "End for all" confirm (#210). After it ends, the round on the board (the one not cleared): `{"id", "prompt", "ended": true, "totals": {"<element id>": n}, "votes_each", "people", "votes", "ended_at", "end_reason"}`, with totals over live elements only; `people` is how many voters have a vote on a live element, `votes` the sum of the totals, `ended_at` epoch seconds (the GUI shows it as a time of day). `waiting` names who has votes left, never what anyone voted for. No answer ever holds another person's votes or a voter's name.
- **Past votes** (#216, 15 Dec 2026). A board keeps every round that ended, up to `MAX_PAST_VOTES` (50); `start_vote` deletes the oldest beyond. `list_votes` answers `votes`: one row per ended round, newest first, `{"id", "prompt", "started_at", "ended_at", "end_reason", "votes_each", "people", "votes", "totals", "shown"}`, where `totals` count live elements only (an element in Trash or deleted gives no votes, and one brought back counts again) and `shown` says it is the round on the board. It is a query: a round that ended by itself is listed with its worked-out end, nothing written. At most 50 rounds with their totals keeps the answer well under the 2 MB reply limit. `clear_vote_results` takes results off the board without deleting the round; `show_vote_results` puts a past round back. Deleting a board for good deletes its rounds and votes (the cascade); `duplicate_board` copies none.
- **Every vote event** answers with the same `vote` object, so the voter's counter moves at once.
- **Panas do not vote.** The handler cannot tell a Pana from its person (section 11). `vote` takes a `via` field like `sync` and refuses `pana`, and `SKILL.md` tells Panas never to call it. A Pana that does not label itself is not stopped; this is best effort, like the "<person>'s Pana" label.
- **Board version.** Voting calls do not change elements and do not move the board version. The next `pull` of each person carries the new `vote` object.
- **Duplicating a board** does not copy its rounds.
- **A deleted element** gives its votes back. While a round runs this can only happen in the grace window. Votes on deleted elements never count in `mine`, `left` or `totals`. While a round runs, `sync` also deletes the votes on what it deletes, so an undo that brings the element back does not bring its votes back over the voter's number. After the end, totals skip deleted elements; an element brought back shows its total again.
- **How it is built** (step 10, 8 Dec 2026). `core/votes.py` holds the rules; the events (and, since #216, the `list_votes` query) are in `app.py`, and `hot.py` adds the `vote` object to `pull` (in the same read transaction as the changes) and `sync`. `started_by` and `voter` are the caller id (`TRICK_CALLER_ID`, or `admin` for the Host). `started_by_name` is the starter's `people.display_name` (else the part of the email before the `@`), or the Host's name. `clear_vote_results` with no ended round, or while a round runs, changes nothing and still answers `ok`. Every vote call answers in one short write transaction.

## 11. Who is calling, and roles

Redesigned 10 Dec 2026 (step 17, 0.16.0). Two levels: the whole trick (the Host, Admins, Collaborators) and each board (Owner, Editor, Viewer). Group managers, access requests and handing a board over are gone.

### The values the platform sets

The server sets these from a signed token on every call. A Collaborator's screen cannot fake them.

| Value | The Host's own call | A Collaborator's call |
|---|---|---|
| `TRICK_CALLER_ROLE` | `owner` | `guest` |
| `TRICK_CALLER_ID` | not set | the Collaborator's Pana user id |
| `TRICK_CALLER_EMAIL` | not set | the Collaborator's email |
| `TRICK_CALLER_PERMISSION` | not set | always `edit` today; ignored |

- `owner` is the platform's word for the person who hosts Whiteboard on their Pana. In Whiteboard that person is the **Host**. A board's **Owner** is Whiteboard's own idea (`boards.owner_id`) and has nothing to do with this value. `guest` is the platform's word for everyone else; Whiteboard calls them Collaborators.
- A missing or unknown `TRICK_CALLER_ROLE` is refused (`no_caller`).
- The handler cannot tell a person's click from their Pana's action. Both arrive the same way. That is fine: a Pana has its person's rights.

### Finding the person

For every Collaborator's call:

1. Find the `people` row whose `caller_id` is `TRICK_CALLER_ID`. Found: that is the person; go to step 5. The email is not read.
2. Not found, so this is the person's first call. Trim and lower-case `TRICK_CALLER_EMAIL` and find the `people` row with this email. None: add one now (`source: visit`, a new person id, the name below, `caller_id` bound). Steps 2 to 4 run in one short write transaction, once per person. In practice that is `list_boards`, but every call does it.
3. The row has no `caller_id` (added from the Circle): bind it now to `TRICK_CALLER_ID`, and give it the name below if its Circle name was empty.
4. The row has another `caller_id`: `identity_mismatch`, and no row is added. The Host fixes this by removing that person from People; the next call adds the caller again.
5. The row has `admin = 1`: the person is an **Admin** for this call (`mark_admin` in `core/caller.py`; `hot.py` does the same, with one indexed read). Unmarking takes effect on their next call.

The Host skips all of this: there is no `people` row, the caller id is `admin`, and the name is in `host`.

**The name (issue #65, 9 Dec 2026).** Nobody is asked for a name: Pana gives a trick no caller name. Before step 2's write transaction, app.py looks the email up in the Host's Circle (`get_circle`, 2 s timeout) and takes its name. If the Circle has no name for the email, or cannot be read, the name is the email's local part, without a `+tag`, split on `.`, `_` and `-`, each word capitalized (`camila.rojas@pana.com` is "Camila Rojas"). It is cut to 60 characters. A name already in the row is never replaced. A failing Circle never fails the call. A Collaborator who came before issue #65 and has an empty name gets one the same way on their next call that is not `pull` or `sync`. `pull` and `sync` (hot.py) never read the Circle: a person they add gets the email name.

`seen_at` is updated at most once a minute, and never by `pull` or `sync`, so polling does not write to `people`.

### A caller's Role on a board

`board_role` in `core/caller.py` works it out on every call about a board. First match wins:

1. The Host: `host`.
2. An Admin: `admin`.
3. The person whose id is `boards.owner_id`: `owner`. A null `owner_id` means the Host owns the board, which step 1 already covers.
4. A `members` row for this board and person id: its `role`, `editor` or `viewer`. A person's own row decides over the board's Group, up or down: an Editor row beats a Group with "can view", and a Viewer row beats a Group with "can edit".
5. A `group_people` row for the board's `group_id` and this person id: `boards.group_role`, always `editor` (11 Dec 2026, Juan decided). A board with a null `group_id` ("No group") skips this step.
6. Otherwise: `not_member`. A board that does not exist answers `not_member` too, for everyone but the Host and Admins, so a Collaborator cannot learn which board ids exist. The Host and Admins get `not_found` for a missing board.

Steps 3 to 5 are one indexed query: the board, with `LEFT JOIN`s on the person's `members` row and on `group_people` for the board's `group_id` and this person id. So `pull` and `sync` stay cheap. The link to the Group is live: nothing is copied into `members`, so adding a person to a Group, taking them out, deleting the Group or changing the board's Group applies on the person's next call.

An Admin keeps their own person id, name and caller id: boards they create have their person id as `owner_id`, presence and `updated_by` show their caller id, and the hot path names them by their own name. `list_members` answers `me` as their person id. Code that needs the Host's missing `people` row checks `is_host` (`TRICK_CALLER_ROLE=owner`), not `is_admin`. `overview` and the other Host-only calls check `is_host`, so an Admin gets `host_only`.

### Minimum role per call

The roles rank viewer < editor < owner < admin = host. An `owner` check passes for the board's Owner, Admins and the Host. Each call needs at least:

| Call | Minimum |
|---|---|
| `pull`, `get_board`, `read_board_text`, `list_members`, `vote`, `list_votes` | viewer of the board |
| `list_boards`, `list_people`, `list_groups`, `create_board`, `set_my_name`, `get_language`, `set_language`, `get_thumbnails`, `list_trash` | anyone who can reach the trick (`get_thumbnails` and `list_trash` answer only boards the caller may see or restore; the language is the caller's own) |
| `sync`, `start_vote`, `clear_vote_results`, `show_vote_results`, `save_thumbnail` | editor of the board |
| `end_vote` | the round's starter; owner of the board only while the starter is not on it |
| `set_member`, `add_circle_member`, `remove_member`, `set_board_group`, `rename_board`, `duplicate_board`, `delete_board`, `restore_board` | owner of the board |
| `add_person`, `set_person`, `set_admin`, `remove_person`, `read_circle`, `set_admin_name`, `create_group`, `rename_group`, `delete_group`, `add_group_person`, `remove_group_person`, `overview`, `housekeeping` | the Host only; an Admin gets `host_only` |
| `set_owner`, `set_group_manager`, `request_access`, `dismiss_access_request`, `request_manager`, `dismiss_manager_request` | removed in 0.16.0; `unknown_call` |

- Anyone who can reach the trick is someone the Host shared Whiteboard with in Pana: the platform refuses everyone else before the handler runs. A trick cannot start or revoke a share, so Whiteboard never tries.
- Every Collaborator may create boards and becomes their Owner. Ownership never moves, except that `remove_person` makes the Host the Owner of the person's boards (`owner_id` becomes null).
- `list_boards` and `get_thumbnails` use one rule (`SEES`): the boards the caller owns, the boards with a `members` row for them, and the boards of the Groups they are in; every board for the Host and Admins.
- A board's Group: any Collaborator can put a board they own in any Group (`create_board`, `set_board_group`), without being in it. `remove_group_person` takes away only the access that came through the Group. `delete_group` sets `group_id` to null on its boards, Trash included.
- Pana's calls (`read_board_text`, server-side placement through `sync`, `create_board`) use the same `board_role`, so a Pana acts as its person and nothing more.
- Nobody can remove the Host or give them a role: `set_member` and `remove_member` refuse the Host (`role_refused`). Only the Host marks and unmarks Admins and removes people, Admins included. The Owner cannot be removed from their board or have their Role changed (`owner_fixed`), and always has edit.
- A board in Trash is refused (`board_in_trash`) by every call except `restore_board` and `list_trash`.

## 12. Errors

Every failure is `{"ok": false, "error": "<code>", "detail": "<English sentence>"}` with exit 0. The GUI shows its own English or Spanish text for each code; a Pana reads the English detail. Details never include stack traces, file paths or other people's data.

| Code | When |
|---|---|
| `no_caller` | The platform gave no caller role. |
| `not_member` | The caller has no access to this board: not the Owner, no row of their own, not in the board's Group. Also for a board that does not exist. |
| `identity_mismatch` | On a first call, the email matches a person in People who is already bound to a different Pana user. |
| `not_in_group` | `remove_group_person`: the person is not in that Group. |
| `name_taken` | A Group with this name already exists (ignoring case). |
| `not_in_people` | The person is not in People. |
| `not_in_circle` | `add_circle_member` or `add_group_person`: no entry in the Host's Circle has that key any more. |
| `circle_unavailable` | The Host's Circle could not be read. |
| `role_refused` | The caller's role does not allow this call or change. |
| `host_only` | Only the Host can do this; an Admin calling a Host-only call gets it (proposed: it replaces `admin_only`, which 0.16.0 no longer sends). |
| `owner_fixed` | The board's Owner cannot be removed from it or given a Role. Ownership is never handed over. |
| `board_in_trash` | The board is in Trash. |
| `not_found` | The board, element or member does not exist. |
| `locked` | The element is locked. |
| `held` | Someone else has this element selected. |
| `vote_running` | A round is running on this board: a second `start_vote`, or a change to the board during the round (section 10, "Voting"). |
| `no_vote` | No round is running on this board. |
| `no_votes_left` | The caller has used all their votes. |
| `not_votable` | This element cannot get votes (an arrow, a section or a table), or it is gone. |
| `bad_input` | An input is missing, malformed or not allowed. The detail says which. |
| `too_large` | One value is over its limit (text, name, table size). |
| `limit_reached` | The call would pass a board limit (elements, members, changes per call). |
| `unknown_call` | The dispatcher does not know the call's name, for example a call removed in 0.16.0 (`set_owner`, `set_group_manager`, `request_access`, `dismiss_access_request`, `request_manager`, `dismiss_manager_request`). The GUI reloads. |
| `internal` | Anything unexpected. The traceback goes to stderr. |

- In `sync`, refused changes use the same codes, one per change, in `refused`.
- `not_manager`, `group_not_empty` and `admin_only` are no longer sent from 0.16.0: Group managers are gone, a Group can be deleted at any time, and Host-only calls answer `host_only`.
- HTTP errors from the platform (400, 410, 413, 500, 504) never reach this format; the GUI handles them separately, as `whiteboard-tech.md` says.

## 13. Limits

All in `core/limits.py`, so they can be raised later in one place.

| Limit | Value | Refused with |
|---|---|---|
| Live elements per board | 5,000 | `limit_reached` |
| Text per element (each `text`, `label`, each table cell) | 10,000 characters, counted in UTF-16 units as the browser does (an emoji counts 2) | `too_large` |
| Table size | 50 rows × 20 columns | `too_large` |
| Changes per `sync` call | 2,000 | `limit_reached` |
| Encoded size of one input field (`changes`, `presence`, each as the server receives it) | 100 KB | `too_large` |
| Ids in `holding` | 1,000 | `bad_input` |
| Vote prompt | 200 characters, may be empty (#211) | `too_large` |
| Past votes kept per board | 50 ended rounds (`MAX_PAST_VOTES`); the oldest goes when a new round starts | none |
| A round's time limit | 0 (none) or 1 to 60 minutes; the GUI offers 3 | `bad_input` |
| Encoded size of one element after a change | 90 KB, so it fits in one call | `too_large` |
| Board and section names | 100 characters | `too_large` |
| Display names | 60 characters | `too_large` |
| Members per board | 100 | `limit_reached` |
| People | 1,000 | `limit_reached` |
| Groups per Host | 50 | `limit_reached` |
| People per Group | 200 | `limit_reached` |
| Group names | 1 to 60 characters | `bad_input`, `too_large` |
| Reply size (`pull`, `sync`, a `get_board` page, `read_board_text`) | about 1.5 MB | `reload: true`, next page, or `truncated: true` |
| A link's address | 2,000 characters, starting with `http://`, `https://` or `mailto:` | `bad_input` |
| A board thumbnail's image (`MAX_THUMB_BYTES`) | 32 KB before base64, WebP or JPEG | `too_large`, `bad_input` |
| Board ids in one `get_thumbnails` (`THUMB_BATCH`) | 20 | `bad_input` |

The product targets are 500 elements to open in under 2 seconds and 1,000 to stay smooth. 5,000 is a ceiling, not a target.

## 14. Housekeeping

### What it does

1. Removes boards whose `deleted_at` is more than 15 days old: elements, members, vote rounds and votes, the board row and its presence folder. The board's thumbnail goes with the board row, through the foreign key's `ON DELETE CASCADE` (issue #119); Whiteboard has no other way to delete a board for good.
2. Removes tombstones more than 24 hours old and raises each board's `floor_version` (section 8).
3. Removes presence files not written for an hour (by the file's modification time), and presence folders of boards that no longer exist.
4. Keeps the last 3 pre-migration copies and removes older ones.

### When it runs

- **Inside normal calls.** Any call handled by `app.py` reads `meta.last_housekeeping`. If it is more than an hour old, the call claims the run by setting it to now in a short `BEGIN IMMEDIATE` transaction (only one caller wins), answers its own request first in memory, then cleans with a budget of about 2 seconds, then prints its answer. Work left over waits for the next run. `pull` and `sync` never do housekeeping.
- **A weekly routine** on the host's Pana calls the `housekeeping` event, so a Whiteboard nobody opens still cleans up. Each run wakes the Pana and costs a little in tokens, which is why it is weekly. The skill doc tells the Host's Pana how to set it up.
- Removing a big board, or many tombstones, is done in chunks of 2,000 rows, each in its own short write transaction, so one run never holds the write lock for long. A board restored while its rows are being removed is checked again inside the last transaction and kept.
- A failure inside housekeeping is logged and never fails the call that ran it.
- The numbers (15 days, 24 hours, one hour) are `TRASH_DAYS`, `TOMBSTONE_SECONDS` and `PRESENCE_FILE_SECONDS` in `core/limits.py`. The code is `core/housekeeping.py`; `hot.py` does not import it.

## 15. Tests

The approach follows the testing guide in `github.com/juanelojga/pana-system-design` (`docs/testing.md`, 5 Dec 2026) and its worked example, `examples/com.example.notes`. Only what is on the host: Python `unittest`, Node `node --test`, `agent-browser`. Nothing that needs `pip` or `npm install`.

### Layout

```
tests/
  run.sh                          unit + integration; "e2e" for browser tests
  backend/test_changes.py         unit: create, set, cells, table ops, delete, retries
  backend/test_rules.py           unit: every row of the rights table as each of the seven actors, identity binding, People
  backend/test_sections.py        unit: the section type, moving a section with its contents, the lock rule (step 6)
  backend/test_votes.py           unit: rounds, votes, hidden totals, votes back on delete, Pana refused, closing 10 s after everyone has voted, the board read-only during a round (every refused call, the 5 s grace window, no exception for the Host or a Pana)
  backend/test_language.py        set_language and get_language, the Host and a Collaborator, bad values, clearing (0.15.5)
  backend/test_presence_colors.py people colours: the colour from the email, the next free one on a board, kept for the visit, the stored shift (0.15.5)
  backend/test_sync.py            unit: board versions, floor, reload, paging, presence
  backend/test_trash.py           unit: duplicate, delete, Trash and restore, days left, housekeeping and the floor; the thumbnail through them (issue #119)
  backend/test_place.py           unit: Pana defaults, refs, grid placement, moves into a section, undo, SKILL.md's calls and examples
  backend/test_readtext.py        unit: read_board_text, its order, roles and votes
  backend/test_thumbnails.py      unit: save_thumbnail rights, size and format refusals, older and clearing saves; get_thumbnails filtering; thumb_version (issue #117)
  backend/test_migrations.py      unit: each migration from a fixture database of every earlier schema version, 010 included
  backend/test_access.py          unit: the 0.16.0 access model: role order, the board's Group and its Role, set_board_group, via, "Who has access" (step 17)
  backend/test_groups.py          unit: the Group calls, the Host only, limits, Circle keys, delete_group at any time (step 17)
  backend/test_admins.py          unit: Admins: host_only on every Host-only call, every board, unmarking on the next call (step 17)
  backend/test_handlers.py        integration: every call through scripts/run.sh, as the server runs it
  backend/fixtures/               small databases of earlier schema versions
  load.py                         the load gate (below)
```

Tests stay out of `gui/`, because everything under `gui/` is served and scanned by the link check.

### What they check

- **Unit tests** load `backend/app.py` and `backend/hot.py` by path, point `TRICK_APP_SUPPORT` at a temporary folder, create the schema with the real `install.sh`, and call `main()` as the server would, with stdout captured and parsed as JSON. Payloads are built with `json.dumps`, as the server does, including quotes, new lines and Spanish characters. The clock is patched through one helper.
- **Every rule has a test**: each row of the rules table in section 8, each error code, each limit, as the Host, as an Admin and as a Collaborator in each role (`TRICK_CALLER_ROLE=guest` with an id and email).
- **Votes stay secret**: no answer of any call, to any caller, holds another person's votes or a voter's id, before or after the round ends.
- **Retries**: every kind of change sent twice gives the same board and the same board version.
- **People**: a first call adds a `visit` row named from the Circle, or from the email when the Circle has no name or fails, and never replaces a name already there; a Circle row is bound by email on the first call and keeps its person id; a second Pana user with the same email gets `identity_mismatch` and no row; a Pana user whose email changed stays the same person; no member call returns an email; `set_member` refuses a person id not in `people`; migration 003 gives every person, member and owner a person id with nothing lost; `pull` and `sync` never write `people`. `read_circle` is tested against a fake `get_circle` on a local port, including a failure. `list_people` answers every caller, gives emails, Groups, the Admin mark and `owned` only to the Host (`owned` counts boards in Trash too and equals what `remove_person` then answers; issue #185), offers only Circle people not in `people`, and still answers when the Circle fails; `add_circle_member` adds the person once, refuses a wrong key and a non-owner, and keeps the People limit.
- **Access** (step 17, 0.16.0, `test_rules.py`, `test_access.py`, `test_groups.py`, `test_admins.py`, and migration 010 in `test_migrations.py`): every row of the rights table in `whiteboard-product.md` section 3 is a test (`test_rules.py`, `MinimumRoleTest`), as the Host, an Admin, a board's Owner, an Editor, a Viewer, a person in the board's Group and a Collaborator with no access. Also:
  - **Role order.** The first match wins: the Host, then an Admin, then the Owner, then the person's own row, then the board's Group. An Admin who also has a Viewer row gets `admin`; the Owner who is also in the Group with "can view" gets `owner`; a missing board is `not_member` for a Collaborator.
  - **Own row beats the Group**: a Viewer row in the board's Group, which always has "can edit", can only view (`role_refused` on a `sync` change). `remove_member` on such a person leaves them the Group's "can edit". `set_board_group` with `group_role` `viewer` is `bad_input`.
  - **The Group link is live.** `add_group_person` gives access on the next `pull`; `remove_group_person` takes it away on the next `pull` (`not_member`) but leaves the person's own boards and rows; `set_board_group` to another Group or to "No group" closes the board for people who had only the old Group. `add_group_person` with Circle keys adds the people to `people` first.
  - **Groups are not needed to create.** Every Collaborator creates a board with "No group" or with any Group, also one they are not in; `create_board` makes no `members` row for the Owner; an unknown `group_id` is `not_found`.
  - **Duplicate.** The copy has "No group", no members, `group_role` `editor`, and is owned by the caller, also when an Admin or the Host duplicates.
  - **`delete_group`** works on a Group with boards, Trash included; afterwards every one of them has `group_id` null, the answer counts them, the Owners and own rows stay, and the Group's people get `not_member` on boards they reached only through it.
  - **`remove_person`** leaves no `members`, `group_people` or `languages` row, sets `owner_id` to null on every board the person owned (Trash included), so the Host is the Owner, and keeps those boards' Groups and rows; it works on an Admin; the person's next call makes a new `visit` row with access to no board.
  - **Host-only calls.** An Admin gets `host_only` from `set_admin`, `remove_person`, `add_person`, `set_person`, `read_circle`, `set_admin_name`, `create_group`, `rename_group`, `delete_group`, `add_group_person`, `remove_group_person`, `overview` and `housekeeping`; a Collaborator gets the same. An Admin passes every `owner` check on every board, sees every board and all of Trash, and owns the boards they create. Unmarking an Admin takes effect on their next call, `pull` and `sync` included, and leaves their own boards and rows.
  - **No handover.** `set_owner`, `set_group_manager`, `request_access`, `dismiss_access_request`, `request_manager` and `dismiss_manager_request` answer `unknown_call`. `set_member` and `remove_member` on the Owner answer `owner_fixed`; on the Host, `role_refused`.
  - **Migration 010** run on a copy of a 0.15.x database keeps every board, Owner, member row, Group, Group person and Admin mark; sets `group_id` to null on every board (011 then sets `group_role` to `editor` everywhere); and nobody gets access they did not have (a 0.15.x Group manager and a plain Group member both get `not_member` on a board where they have no row). `install.sh` run twice after it leaves every `group_id` null (no "Pana team" repair).
  - No call returns an email except to the Host.
- **Two people at once**: interleaved changes to different elements survive; a change to an element someone else holds is refused as `held`; the earlier of two holds wins.
- **Integration tests** run each handler with `bash scripts/run.sh` and `TRICK_*` variables, with a 30-second timeout, and check exit 0 and one JSON document on stdout. `install.sh` runs twice. The manifest is checked the way the validator and installer check it: `id`, `name`, `version`; `id` equals the folder name; handlers and scripts are executable; schema types are allowed; every query parameter is `string`; every call in section 10 is declared.
- **Defaults in step**: the default sizes in `core/limits.py` match the GUI's copy.
- **Health**: `overview` answers 200 on a fresh install, for Backstage's check.

### The load gate

`tests/load.py` fakes 20 people on one board. It runs the real `scripts/run.sh`, one process per call as Pana does, in a fresh data folder that the real `install.sh` makes, so it never touches a live trick's data. Each fake person pulls once a second with presence; every 6 seconds each one sends a `sync` with one new sticky and a move of their last one, about 200 creates a minute in all, every call far under 100 KB. It runs for 5 minutes (`--seconds` and `--people` change that) and reports the median and 95th percentile time of `pull` and `sync`, errors, the host's CPU (from `/proc/stat`) and the calls' own CPU (their user and system time).

Pass mark (`whiteboard-plan.md`, step 3): 95th percentile under 250 ms for `pull` and under 500 ms for `sync`, no errors, and the trick's handlers using under half of the host's CPU. If it fails, section 16 applies. What the data-changed signal costs is measured on the host by hand, as `load.py` calls the handlers directly.

### Running them

```bash
bash tests/run.sh
```

- It runs locally and in GitHub Actions for every pull request, and Pana runs it on the host against `.beta` for the steps that need a host check (`whiteboard-plan.md`, section 3). Each build step's "Done when" includes it passing.
- **GitHub Actions** in the trick's repo runs the same command on every pull request, with Python 3.12 and Node 22 to match the host, so Juan sees a failure before merging. Backstage does not read GitHub checks; this is for Juan, not for Backstage.
- The load gate runs by hand, on the host, in the first test steps and after any change to `hot.py` or `core/`.

## 16. If the lean Python start is too slow

If the load gate fails with the lean Python start, `pull` and `sync` move to a static Go binary, `bin/whiteboard-sync`, built for `x86_64` Linux with `CGO_ENABLED=0` and a pure-Go SQLite driver.

- **Same contract.** It reads the same environment variables, opens the same `whiteboard.db` with the same settings, reads and writes the same presence files, applies the same rules, and prints the same JSON. Sections 6 to 9, 11 and 12 are its specification.
- **Same tests.** The integration tests call `scripts/run.sh`, so they run unchanged against the binary. They are the proof that the two behave the same.
- **Only `run.sh` changes**: `pull|sync) exec "$DIR/bin/whiteboard-sync" "$NAME" ;;`.
- **Built outside the host**, by a GitHub Actions job in the trick's repo or on Juan's computer, and committed with the executable bit. Pana cannot rebuild it. Each build step that changes it says how it was built.
- Everything else stays in Python.

## 17. Phase 2 hooks

Kept in mind so the MVP does not block them. None of this is built in the MVP.

- **Backup.** A daily snapshot with SQLite's online backup API during housekeeping, and a host-only download of the database. Moved out of the MVP on 5 Dec 2026.
- **Templates** come back with the `templates` table kept from migration 001, and their calls.
- **New element types and fields** (freehand, stamps, images, rotation, grouping elements, pages) need no schema change: `data` is JSON and changes are per field. Each new type adds its checks to `core/model.py` and a row to section 6.
- **Section membership, hide and reveal** add a `section_id` field and a `hidden` flag. Hidden contents are left out of `pull` for people who may not see them, so `pull` gets a per-caller filter.
- **Cursors and following** add fields to the presence file. The per-person file keeps this cheap.
- **Comments** need their own tables and a write path that viewers may use, separate from `sync`.
- **Version history** copies a board's live elements on a schedule into a new table.
- **One list of own and shared boards** extends `list_boards` with calls through Pana's local share route, with a short timeout per host. Needs a test first.

## 18. Risks and open points

- **No backup in the MVP.** Board data lives only in the host's data folder. Backstage backs it up before each release switch, and Whiteboard copies the database before each migration, but nothing protects against a lost host or a bad delete from Trash after 15 days. Backup is planned for Phase 2.
- **The load gate.** If neither the lean Python start nor the binary passes, polling slows for everyone.
- **The data-changed signal.** Whether it reaches a Collaborator's frame is **unknown**. The once-a-second poll does not depend on it.
- **Clocks.** Presence freshness, the selection lock and housekeeping use the host's clock only, never the browser's, so people's clocks do not matter.
- **The Owner, an Admin or the Host can delete a board.** Trash keeps it 15 days. Data in Trash still uses the host's disk.
- **Host offline** means its boards are offline: with one company host, every board at once.
- **Panas and votes.** A Pana that does not label itself with `via: "pana"` can vote as its person. Only the skill doc stops it.
- **The Host can read votes.** Votes are stored with their voter in the Host's database. Whiteboard never shows them, but the Host can open the file.
- **Pana costs.** The weekly housekeeping routine wakes the host's Pana once a week. Whether a Collaborator's events also wake it is **unknown**.
- **Reading the Circle.** `read_circle` uses the Circle trick's `get_circle` over the loopback, which is not documented for tricks and can change. If it breaks, "Add from Circle" and `add_circle_member` fail with `circle_unavailable`, `list_people` answers with `circle_ok: false`, and people join People only on their first visit, named from their email.
- **Email as the key before a first visit.** The Circle and Pana's share list give emails only, and a Circle entry has no Pana user id (`pana-platform.md`, section 3, 7 Dec 2026). So a person added from the Circle is matched by email on their first call; after that the Pana user id is the key. If a person's Pana email changes before their first visit, the row added from the Circle does not match and a second, `visit` row is made; the Host removes the old one.
- **The pass mark of the load gate** (section 15) is the plan's; it may need tuning after the first run on the host.

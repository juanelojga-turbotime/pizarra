# Whiteboard: backend design for the MVP

Status: draft for Juan, 5 Dec 2026. Written from a question session with Juan the same day. Updated 7 Dec 2026 for the FigJam design review: the selection lock, the admin and owner roles, voting, and no templates in the MVP. Updated again the same day: access by Pana user, the People list and managers. Updated 9 Dec 2026 for Groups (issue #73): the host-wide manager mark gives way to Groups and Group managers, and the manager request to the access request (issue #81). Updated 10 Dec 2026 for 0.15.5 (#135): people colours, each person's screen language (`set_language`, `get_language`, migration 009), and voting rounds that close by themselves once everyone has voted. Updated the same day for issue #163 (not built yet): no Group managers, the `group_viewer` role for Group members on boards that are not private, private boards (migration 010, `set_private`), admin-only Group calls, and `waiting` on added members.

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
| 18 | Roles | Admin (the platform's `owner` caller), and per board one owner, editors and viewers. The owner is a column on the board, `owner_id` (a person id, migration 003; `owner_email` from migration 002 is kept in step); `members.role` stays `editor` or `viewer`. Added 7 Dec 2026. |
| 21 | People and managers | The `people` table, added by migration 002, is the host's People list: one row per person, with a Whiteboard person id (migration 003). A person is their Pana user (`TRICK_CALLER_ID`) once they have called; the email is only the hidden key that matches a row added from the Circle on its first call. Calls name people by person id, never by email (issue #14, 7 Dec 2026). Members are picked from it. Since 0.14.0, Groups (decision 22) decide who may create boards; `people.manager` is no longer read. An owner or an admin adds people from the host's Circle through `add_circle_member` in the members panel; since issue #163 the GUI no longer calls `read_circle` and `add_person`, which stay for an admin's Pana. Added 7 Dec 2026. |
| 22 | Groups | Two tables, `groups` and `group_people`, and `boards.group_id` (migration 006). Every board belongs to one Group. Every Group member may create boards in it, and gets the role `group_viewer` on every board of that Group that is not private and where they are not a member. Only the admin keeps the Groups and adds and removes their people. Added 9 Dec 2026 (issue #73); Group managers and `group_manager` removed 10 Dec 2026 (issue #163). |
| 19 | Selection lock | Whatever a person has selected is held for them through their presence file. It replaces the text lock. Added 7 Dec 2026. |
| 20 | Voting | Two tables, `vote_rounds` and `votes`, and four events. Votes are stored with their voter, but no call ever returns who voted for what. Added 7 Dec 2026. A round may have a time limit (`ends_at`, migration 004) and then ends by itself, with nothing written when the time runs out. Added 8 Dec 2026 (step 14). A round also ends by itself 10 s after everyone on the board has used all their votes (`all_voted_at`, migration 009). Added 9 Dec 2026 (0.15.5, #135). |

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

CREATE TABLE host (                 -- the admin's display name (the name is kept from 001)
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
  updated_by TEXT NOT NULL,        -- caller id, or 'admin'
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

CREATE TABLE people (                 -- the People list
  email        TEXT PRIMARY KEY,      -- trimmed, lower case
  caller_id    TEXT UNIQUE,           -- Pana user id, bound on the person's first call
  display_name TEXT NOT NULL,         -- Circle name, else made from the email on the first visit
  manager      INTEGER NOT NULL DEFAULT 0,  -- 1: may create and own boards (0.2.0 to 0.13.x; not read from 0.14.0)
  source       TEXT NOT NULL CHECK (source IN ('visit', 'circle')),
  added_at     INTEGER NOT NULL,
  seen_at      INTEGER                -- last call, or null before the first visit
);
-- 005_manager_request.sql (issue #66, 9 Dec 2026)
ALTER TABLE people ADD COLUMN manager_requested_at INTEGER;  -- a guest asked to make boards; not read from 0.14.0

CREATE TABLE vote_rounds (
  id         TEXT PRIMARY KEY,      -- made by the server
  board_id   TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  prompt     TEXT NOT NULL,
  votes_each INTEGER NOT NULL CHECK (votes_each BETWEEN 1 AND 20),
  started_by TEXT NOT NULL,         -- caller id, or 'admin'
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,               -- null while the round runs
  cleared    INTEGER NOT NULL DEFAULT 0, -- results removed from the board
  ends_at    INTEGER,               -- migration 004: when the round ends by itself, epoch seconds; null: no time limit
  all_voted_at INTEGER              -- migration 009: when everyone present had used all their votes; null: not everyone has
);
CREATE UNIQUE INDEX one_open_round ON vote_rounds (board_id) WHERE ended_at IS NULL;

CREATE TABLE votes (
  round_id   TEXT NOT NULL REFERENCES vote_rounds(id) ON DELETE CASCADE,
  voter      TEXT NOT NULL,         -- caller id, or 'admin'; never returned by any call
  element_id TEXT NOT NULL,
  count      INTEGER NOT NULL CHECK (count >= 1),
  PRIMARY KEY (round_id, voter, element_id)
);

-- 003_person_ids.sql (issue #14, 7 Dec 2026)
ALTER TABLE people ADD COLUMN id TEXT;            -- Whiteboard person id; calls use it
CREATE UNIQUE INDEX people_by_id ON people (id);
ALTER TABLE members ADD COLUMN person_id TEXT;    -- people.id
CREATE UNIQUE INDEX members_by_person ON members (board_id, person_id);
ALTER TABLE boards ADD COLUMN owner_id TEXT;      -- people.id; null: the admin owns the board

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
  manager   INTEGER NOT NULL DEFAULT 0 CHECK (manager IN (0, 1)),
  PRIMARY KEY (group_id, person_id)
);
CREATE INDEX group_people_by_person ON group_people (person_id);

ALTER TABLE boards ADD COLUMN group_id TEXT;              -- groups.id; filled for every board
CREATE INDEX boards_by_group ON boards (group_id);
ALTER TABLE people ADD COLUMN access_requested_at INTEGER; -- a person in no Group asked for access; null: no open request
ALTER TABLE people ADD COLUMN access_note TEXT NOT NULL DEFAULT '';  -- their optional note, at most 200 characters
```

Migration 007 (issue #122, 9 Dec 2026) adds one column: an admin other than the Host owner.

```sql
ALTER TABLE people ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;  -- 1: an admin marked this person as admin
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
  person_id TEXT PRIMARY KEY,       -- people.id, or 'admin' for the Host owner, who has no People row
  lang      TEXT NOT NULL CHECK (lang IN ('en', 'es', 'pt')),
  set_at    INTEGER NOT NULL
);
ALTER TABLE vote_rounds ADD COLUMN all_voted_at INTEGER;
```

Migration 010 (issue #163, 10 Dec 2026, not built yet) adds one column: whether a board is hidden from its Group.

```sql
ALTER TABLE boards ADD COLUMN private INTEGER DEFAULT NULL CHECK (private IN (0, 1));  -- 1 or null: only members and admins see it
UPDATE boards SET private = 1;      -- every board that exists stays as visible as before
```

0.16 always writes 0 or 1 (`create_board` 0, `duplicate_board` the original's value, `set_private` either). Null comes only from 0.15.x during a rollback, and every read treats it as private. `group_people.manager` is left as it was, so a rollback to 0.15.x finds its Group managers again.

Migration 006 then fills the new tables, in the same transaction: one starting Group named "Pana team"; every board's `group_id` set to it; a `group_people` row for every person in `people`, with `manager` 1 where `people.manager` is 1. Waiting manager requests are not copied: everyone on the list is now in "Pana team" and may create boards, so what they asked for is done, and an access request (for people in no Group) would only show stale rows in People. `access_requested_at` starts null for everyone. Nobody loses access: everyone who could create boards still can, and every old manager sees every board. `people.manager` and `manager_requested_at` stay one Release, unread, so a rollback to 0.13.x still works (it ignores Groups; new boards made after 006 then show for their members as before). A later migration stops writing them; columns are never dropped.

**Boards with no Group.** A rollback to 0.13.x makes boards with `group_id` null, and 006 does not run a second time when 0.14.0 comes back. So `install.sh`, which Backstage reruns on every update, ends with a repair step after the migrations: it puts each board whose `group_id` is null into "Pana team" (made again if it was deleted), in one short write transaction. It is safe to repeat and costs one indexed query when there is nothing to fix. Handlers do not run it, so no call (not even `pull`) writes for it. After it, every board has a Group. From migration 010 the same repair step also sets `private = 1` where it is null, so a board 0.15.x made during a rollback stays hidden from its Group. What 0.13.x changed in `people.manager` or `manager_requested_at` during the rollback is not carried over: a person it made a manager is in no Group until the admin adds them, and a request made then is lost and must be made again.

Migration 003 gives every `people` row a random id, then fills `members.person_id` and `boards.owner_id` from the emails. A member or owner email that is not in `people` gets a `circle` row first, so nothing is lost. The email columns stay and every write keeps them in step (`members.email`, `boards.owner_email`), so 0.2.1 can still read and write the data after a rollback. Rows that 0.2.1 writes after such a rollback have no person id; going forward again would need a repair, so roll back only if needed.

- **The admin** is on every board but is not stored as a row in `members`. A call with `TRICK_CALLER_ROLE=owner` is the admin (the platform's word `owner` means the person who runs the host's Pana, not a board's owner). The admin's caller id is the fixed value `admin`. The admin's display name is the one row in `host`, a table name kept from migration 001.
- **The board's owner** is `boards.owner_id`: the person id of a `members` row whose `role` is `editor`, or null when the admin owns the board. A handover changes this column (and `owner_email` with it) only; the old owner keeps their `editor` row.
- **The People list** is `people`. Each row has a person id (`people.id`), made by the server. A guest's first call adds their row (`source: visit`, a name from the Circle or the email, `caller_id` bound). The admin adds rows from the Circle (`source: circle`, the Circle name, `caller_id` null until the first call). The admin is not in `people`.
- **Who a person is.** Once bound, a person is found by `caller_id` (their Pana user) only. The email matters only while `caller_id` is null: it is how the first call finds the row the admin added from the Circle. The email is stored but never shown to anyone except the admin, in the People list, as a second line. If a person's Pana email changes later, they stay the same person; the stored email is not rewritten.
- **Groups** are `groups` rows; who is in a Group is `group_people`. A person can be in many Groups, or in none. `group_people.manager` marked a Group manager until issue #163; it is no longer read. Every board has a `group_id`. A board is **private** when `boards.private` is 1 or null (migration 010): then only its members and the admins see it. The admin is in no Group and passes every Group check. A Group with any board, Trash included, cannot be deleted (`group_not_empty`); boards do not move between Groups in this version.
- **Asking for access** (issue #81, replacing issue #66). A person in no Group can ask with `request_access`: it sets `access_requested_at` once, and asking again keeps the first time but replaces the note. `add_group_person` clears it (and the note), and so does `dismiss_access_request`; after a Dismiss the person can ask again. A rename keeps it. Removing the person removes it with the row. A person already in a Group gets `requested: false`, and nothing is stored. The request does not wake the host's Pana in this version.
- **Members come from `people`.** `set_member` refuses a person id that is not in `people`. `members.caller_id` and `members.display_name` from migration 001 are no longer read: identity and names live in `people`. New rows get null and `''`. Migration 002 copies each bound `members` row into `people` (as `visit`, with its display name and caller id) so step 2's boards keep working. Members who never opened Whiteboard are copied as `circle` rows with their name and no caller id, and are bound on their first visit. Step 2's boards have no owner (the admin made them), so no one was marked as a manager.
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
- **Additive only.** New tables, new columns with a default, new indexes. A migration never drops a table or column and never rewrites board data. If a change ever needs more, it is a new table filled from the old one, and the pull request says that rolling back is unsafe.
- **A copy before each migration.** Before applying a migration to an existing database, the runner copies it with SQLite's online backup API to `backups/pre-migration-<number>-<date>.db` in the data folder. The last 3 copies are kept. This is not a backup plan, only a way back from a bad migration (section 18).
- **The migrations so far.** `001_init` (boards, members, elements), `002_roles_and_votes` (the People list, roles, voting), `003_person_ids` (person ids), `004_vote_timer` (`vote_rounds.ends_at`, 8 Dec 2026; a rollback to 0.12.x ignores it, and a timed round then runs until someone ends it), `005_manager_request` (`people.manager_requested_at`, 9 Dec 2026, issue #66; a rollback to 0.13.x ignores it, and open requests are then not shown until the code comes back), `006_groups` (`groups`, `group_people`, `boards.group_id`, `people.access_requested_at` and `access_note`, 9 Dec 2026, issues #73 and #81; a rollback to 0.13.x ignores the Groups and reads `people.manager` again, which 006 leaves as it was; boards it makes then have no Group, and `install.sh`'s repair step puts them in "Pana team" when 0.14.0 comes back; manager marks and requests it makes are not carried over), `007_admins` (`people.admin`, 9 Dec 2026, issue #122; a rollback to 0.15.1 or earlier ignores the column, and the admins it marked lose their rights until the code comes back), `008_thumbnails` (`thumbnails`, 9 Dec 2026, issue #117; a rollback to 0.15.x ignores the table, and its final delete still removes a board's picture through the cascade), `009_languages` (`languages` and `vote_rounds.all_voted_at`, 9 Dec 2026, #135; a rollback to 0.15.4 or earlier ignores both: screens follow the browser again, and a round no longer closes when everyone has voted), `010_private_boards` (`boards.private`, 10 Dec 2026, issue #163; a rollback to 0.15.x ignores it and finds its Group managers again, and boards it makes get null, which the repair step makes private).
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
| `table` | `row_ids`, `col_ids` (lists of ids), `col_widths` (map from column id to number), `cells` (map from `"<row id>:<col id>"` to text) |
| `arrow` | `from_id`, `to_id` (element id or null), `from_anchor`, `to_anchor` (`top`, `right`, `bottom`, `left`, or null), `from_point`, `to_point` (`[x, y]` for a free end, or null), `style` (`straight`, `elbow`), `label` (text) |
| `section` | `name`, `color` (tint token name) |

- **Text** is an object: `{"s": "<plain string>", "marks": [...]}`. A mark is one of `{"bold": [start, end]}`, `{"link": [start, end], "href": "<address>"}`, or `{"line": <line index>, "list": "bullet" | "number", "level": 1..3}`. The browser works out the numbering. Links must start with `http://`, `https://` or `mailto:`. `start` and `end` count UTF-16 code units, as the browser's strings do: an emoji counts 2. Half an emoji (a lone surrogate) is refused with `bad_input` (fixed 7 Dec 2026, PR #23).
- **Colours** are token names from the fixed list of nine tints (`blue`, `cyan`, `green`, `orange`, `pink`, `purple`, `red`, `teal`, `yellow`), never colour values.
- **Sections** do not own their contents. There is no `section_id` on elements. As built in step 6: `name` is a plain string, not a text object, of at most 100 characters counted as board names are, with no control characters (so one line). It may be empty; the browser then shows "Section" without storing it. Sizes (proposed, in `core/limits.py` and `gui/limits.js`): a section placed with a click is 600 by 400, and a drawn or resized one keeps at least 100 on each side. Moving a section and what is inside it is one `set` for each, sent by the browser in one call; the server knows nothing of contents. Arrows may end on a section.
- **Rows and columns** of a table have stable ids (same format as element ids), so adding or removing one does not move anyone else's cell edits.
- **Tables, as built in step 7.** `row_ids` and `col_ids` each hold 1 to 50 (rows) or 1 to 20 (columns) ids, none twice, and no id in both. `col_widths` names only columns of the table, each from 40 to 100,000; a column without a width is 160 wide. `cells` holds only non-empty cells, keyed `"<row id>:<col id>"` with a row and a column of the table, each a text object. A row is as tall as its tallest cell needs (at least 36); the browser works this out and sends `w` and `h` with each change, as for stickies. Proposed sizes in `core/limits.py` and `gui/limits.js`: a new table is 3 by 3, columns 160, rows at least 36, cell padding 8, cell text 14.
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

1. Read the caller (section 11). Find their role on the board. Refuse if they are not a member (`not_member`) or the board is in Trash (`board_in_trash`).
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

`my_color` is the caller's own people colour on this board (section 9), or null; the browser draws the caller's vote dots with it (since 0.15.5). `pana_names` maps a caller id to their Pana's own name, for everyone here whose Pana has one, the caller included, so a Pana's changes can be labelled with its name (since 0.13.x, #60). `me` and `holding` are the caller's own id and fresh holds, with the time each was first held (section 9). The browser needs them to see whose hold came first when two people select the same element. `vote` is the caller's view of the board's round, or `null` (section 10, "Voting").

`role` is in every answer (`admin`, `owner`, `editor` or `viewer`), so a role change or a handover applies at once without a reload. A person who was removed gets `not_member` on the next pull, and the GUI closes the board.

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
| The caller is an editor, the owner or the admin. | `role_refused` |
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
- The caller file name is the caller id if it has only `A-Za-z0-9_-`, else the caller id in hex. The admin is `admin`.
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
  - A person's own colour is FNV-1a of `key`: their email, lowercased, or the caller id when there is none (the Host owner, whose caller id is `admin`). So it is the same on every board and every screen (`color_of`, `color_key`).
  - On a new visit (no file, a file 10 seconds old or more, a different `key`, or a file from before 0.15.5) the server gives the person their own colour, or the next one in `PALETTE` that nobody else on the board has (`free_color`), and stores it with `sticky: true` and `joined`. They keep it until they leave, whoever comes or goes meanwhile. Past ten people, colours repeat.
  - Reading the files (`assign_colors`), two people who joined at once and kept the same colour are told apart: the later joiner (by `joined`, then caller id) moves to the next free colour, the same way for everyone viewing. That person's own next `pull` or `sync` stores the moved colour in their own file (`read_mine`, `keep_shifted_color`), so it stays theirs when the other person leaves. Only the caller's own file is ever written.
- `key` is what the colour hashes, `joined` when this visit started, `sticky` that the colour is kept for the visit, `phone` as sent.
- `note` is kept for 5 seconds after it was last sent, then dropped from the file on the next write.

### What a person gets back

Every file in the board's folder with `seen` in the last 10 seconds, except the caller's own: `caller`, `name`, `color`, `holding`, `via`, `note`, `seen`. The caller's own colour on this board comes back apart, as `my_color` at the top of the reply (null when they have no file), for their vote dots. `holding` stays a map from id to first-held time, and is empty when `seen` is 5 seconds old or more (the hold is no longer fresh). Older files are skipped, and removed by housekeeping after an hour. The caller's own fresh holds come back apart, as `holding` at the top of the reply, next to `me` (section 8).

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
| `list_boards` | none | anyone | `boards`: the boards the caller belongs to, not in Trash: `id`, `name`, `role` (`admin`, `owner`, `editor` or `viewer`), `updated_at` (the newest element change, else the board's `created_at`), `element_count`, `thumb_version` (the Board version of the board's thumbnail, or null when it has none; issue #117), `board_version` (the board's own Board version, `boards.version`; issue #175). With both, the browser tells an out-of-date thumbnail (`thumb_version` null or below `board_version`) and redraws it when the list heals itself (`whiteboard-frontend.md`, section 15); `save_thumbnail` already accepts an Editor, so healing needs no new rights. All boards for the admin; for anyone else also every board that is not private in the Groups they are in, with `role` `group_viewer` when they are not a member (section 11). Each board also has `private` (true or false). Each board also has `group_id` and `group_name`, and `members` (issue #115): the board's Members without the caller, for the card's Member row, the Owner first, then Editors, then Viewers, each by name (ignoring case). Each entry is `name` (the `people.display_name`, which can be empty) and `color`, the person's own people colour from their email (`person_color`, the rule of section 9 before a board's collision shift), so the card, the members panel, People and "Who is here" agree (since 0.15.5; before, a hash of their Pana user). No id and no email. The Admin and Group members who are not Members are never in it: they have no `members` row. A board shared with nobody else has an empty list. One query (`CARD_MEMBERS`), grouped in Python: for the admin every board not in Trash, for a guest only the boards they see (`GUEST_SEES`, the same rule as the list), so a guest's call never reads other boards' Members. On a guest's first visit it adds their `people` row, or binds the Circle row with their email, in a short write transaction (section 11). Also `is_admin` (true for every admin), `is_host_owner` (true only for the Host owner; issue #122), `groups` (the caller's Groups, by name: `id`, `name`; every Group for the admin), `admin_name` (the admin's display name, or null; the board list names the admin in the access message of a person in no Group, issue #81), `my_id` (the caller's person id, null for the Host owner; issue #78), and `my_name` (the caller's `people.display_name`, or null when empty; since issue #65 a guest always has one). Also `in_trash`: how many boards `list_trash` would list for the caller (the ones they own; all of them, for the admin), so the GUI knows when to show "Trash" to an owner who is in no Group any more. Also `access_requested` (the caller is in no Group and has an open access request; false for the admin) and `access_requests` (for an admin, how many people have an open request; 0 for everyone else), issue #81. For one Release it also sends `is_manager` (true when the caller is in any Group) and `manager_requested` and `manager_requests` with the same values, for a GUI still open on 0.13.x. Also `version`: the host's manifest version. The list's footer compares it with the GUI bundle's own version, so a cached old bundle shows (issue #67). |
| `get_board` | `board_id`, `cursor` | viewer | A page of live elements (below). |
| `read_board_text` | `board_id` | viewer | The board as plain text, for Panas (below). |
| `list_members` | `board_id` | viewer | `members`: the admin row first (`admin: true`, display name, cannot be removed), then the owner (`owner: true`), then the other members by display name: `id` (the person id), `display_name`, `role`, `joined` (whether their `people.caller_id` is bound) and `waiting` (true when it is not, for the "hasn't opened Whiteboard yet" Badge), all from `people`. Group members who only view are not listed. Also `group` (the board's Group: `id`, `name`) and `private` (true or false), for the Group line and its Switch (issue #163). Every row, the admin row included, also has `color`: the person's own people colour from their email (the admin row: from `admin`), for the Avatar (since 0.15.5). No email. The admin row has `id` null. Also `me`: the caller's person id, or `"admin"` for the admin. |
| `list_people` | none | the owner of a live board, or the admin | `people`: every row by display name: `id`, `display_name`, `joined`, `color` (the person's own people colour from their email, since 0.15.5). Only an admin also gets `email`, `source`, `seen_at`, `admin` (true for an admin, issue #122) and `groups` (each person's Group ids), `access_requested_at` and `access_note` (null and `''` when there is no open request; a person in a Group never has one open). An owner who is not an admin gets none of these, and uses the list as the picker in the members panel; the admin also uses it on the People page and in "Add people" to a Group. Also `circle`: the host's Circle people whose email is not in `people`, each `key` (the first 16 hex characters of the SHA-256 of the lowercased email) and `display_name`, plus `email` for the admin only; and `circle_ok`. Circle names lose control characters, and an email listed twice comes once. An empty Circle name stays empty for everyone but the admin, who sees the part of the email before the `@` instead; `add_circle_member` stores it empty, and the person's first call fills it from their email (section 11). The Circle is read with a 2 s timeout; if it fails, `circle` is empty and `circle_ok` is false, and the call still succeeds. |
| `read_circle` | none | admin only | The host's Circle: `people`, a list of `display_name` and `email`, each with `listed` (already in `people`). It calls `GET /tricks/com.pana.panas/_api/queries/get_circle` on the host over the loopback, with a 5 s timeout. The address is `http://127.0.0.1:<WEBHOOK_PORT>`: every handler inherits `WEBHOOK_PORT` from the server, and 8443, the platform's default, is the fallback (`pana-platform.md`, section 3, 7 Dec 2026). `WHITEBOARD_CIRCLE_URL` overrides the whole address in tests and the dev server. Not documented for tricks; any failure answers `circle_unavailable`. |
| `list_groups` | none | anyone (the list is filtered) | `groups`, by name: `id`, `name`, `count` (people in it), `boards` (live boards in it), and for the admin `people` (person id, display name, `joined`); every Group, with its people, for the admin. Everyone else gets their own Groups without `people`. A person sees only the Groups they are in; someone in no Group gets an empty list. |
| `list_trash` | none | anyone (the list is filtered) | `boards`: the boards in Trash that the caller owns (all, for the admin), newest deletion first: `id`, `name`, `element_count`, `deleted_at`, and `days_left`, the days before housekeeping deletes it for good, rounded up (15 just after the delete, 1 on its last day, 0 once it is due). Someone who owns nothing in Trash gets an empty list. |
| `get_thumbnails` | `board_ids` (up to 20 board ids, by commas) | anyone (the list is filtered) | `thumbnails`: for each asked board the caller may see (as `list_boards` shows it, not in Trash) that has a picture: `board_id`, `board_version`, `type` (`image/webp` or `image/jpeg`) and `image` (base64). Boards the caller may not see, unknown or malformed ids and boards with no picture are left out: never an error for the whole call. More than 20 ids: `bad_input`. Twenty pictures of at most 32 KB fit well under the 2 MB reply. |
| `overview` | none | admin only | `schema_version`, board count, element count, database size. Cheap; for Backstage's health check. |
| `get_language` | none | anyone | `lang`: the caller's screen language (`en`, `es` or `pt`), or null when no Pana has set it. The Host owner's row is keyed `admin`, everyone else's by their person id. The GUI reads it at boot (frontend section 4). Since 0.15.5 (#135). |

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

As built in step 11 (`core/readtext.py`, 8 Dec 2026): the answer is `board` (`id`, `name`), `role`, `version` (the board version it was read at, one read transaction), `bounds`, `text` and `truncated`. `bounds` (added in 0.11.1) is the box around the live elements, arrows left out (`x`, `y`, `w`, `h`), or null on an empty board, so a Pana places a recipe beside the content without paging through `get_board`. The text starts with `Board: <name>`. Sections are `## Section "<name>" [<id>]` (an unnamed one reads "Section"), sorted top to bottom then left to right, with "(empty)" when nothing is in them; an element whose centre is in several sections counts for the smallest. Then `## Not in a section` (`## Elements` on a board with no sections), then `## Arrows`: arrows get their own group, because their box is not where they are drawn. Lines: `- [<id>] sticky: <text> (<author>)`, where the author is "<name>'s Pana" when a Pana made it; `- [<id>] rectangle: <text>` (also `ellipse`, `diamond`, `text`); a table is `- [<id>] table, 2 rows by 3 columns:` and one `  | a | b | c |` line per row; an arrow is `- [<id>] arrow: "<from>" → "<to>" (label: <label>)`, with `(free end)` for an end on no element. New lines inside a text show as ` / `. `(locked)` marks a locked element. A running round adds `A vote is running: "<prompt>". Its results show when it ends.`; an ended one adds `Results of the vote "<prompt>" (ended):` near the top, `(votes: n)` on lines that got votes, and a last `Top:` line with the elements among the three highest totals, ties included. Since 0.15.5 (#135) the GUI marks only the winners (the single highest total, ties included), so this line can name more elements than the board marks; `top_ones` in `core/readtext.py` was not changed. Who voted is never in it. An empty board reads "The board is empty."

### Events

| Event | Fields | Who | Effect |
|---|---|---|---|
| `sync` | `board_id`, `since_version` (integer), `changes`, `presence` | editor | Section 8. |
| `create_board` | `name`, `group_id` | a member of that Group, or the admin | New empty board in that Group, owned by the caller. A guest gets an `editor` row and becomes `owner_id`. The admin's board has `owner_id` null. An empty `group_id` (or none at all, from a GUI or Pana still on 0.13.x) takes the caller's first Group by name (their one Group, for most people; this is for Pana and for a tab still on 0.13.x: the GUI always sends the Group picked in New board, issue #78); the admin's empty `group_id` takes the first of all Groups by name, and when the host has no Group at all, the call first makes "Pana team". A caller in no Group gets `not_in_group`; a `group_id` the caller is not in gets `not_in_group` too (`not_found` for the admin when it does not exist). Answers `board` (`id`, `name`, `role`, `updated_at`, `element_count`, `group_id`, `group_name`). |
| `rename_board` | `board_id`, `name` | owner | |
| `duplicate_board` | `board_id`, `name`, `group_id` | owner of the board, and a member of the copy's Group | The copy goes to `group_id`; an empty `group_id` means the original's Group if the caller is in it or is the admin, else as `create_board`. New board with the live elements, same ids, each at version 1, and board version 1 (0 when the board is empty). Each element keeps its author (`updated_by`, `via`). No members, tombstones or vote rounds are copied. The copy keeps the original's `private` value, so a copy of a private board is private too (issue #163). The original's thumbnail is copied (issue #119): a picture of the original's current Board version gets the copy's Board version, so the copy's card shows it as up to date; an out-of-date picture gets `thumb_version` 0, so the browser still draws it again; an empty copy gets no picture. The caller owns the copy, as `create_board` makes it. Answers `board` like `create_board`, with the copy's `thumb_version` and `board_version` (1, or 0 when empty; issue #175). A board in Trash cannot be duplicated (`board_in_trash`). |
| `delete_board` | `board_id` | owner | Sets `deleted_at`. The board goes to Trash with its thumbnail (issue #119); everyone on it gets `board_in_trash` on their next call. Answers `board` (`id`, `deleted_at`, `days_left`). A board already in Trash is refused (`board_in_trash`). |
| `restore_board` | `board_id` | owner | Clears `deleted_at`; members, content and thumbnail come back as they were. Answers `board` as a `list_boards` row, with `thumb_version` and `board_version`. Restoring a live board changes nothing. A board past its 15 days (`days_left` 0) is refused with `not_found`: housekeeping may already be deleting it, and a restore could bring back half a board. |
| `save_thumbnail` | `board_id`, `board_version` (integer), `image` | editor | Stores the board's picture (issue #117). `image` is a WebP or JPEG in base64, at most 32 KB before base64 (`too_large`), checked by its first bytes (`bad_input` for anything else); an empty `image` deletes the stored picture (an empty board). `board_version` is the Board version the picture shows: newer than the board, `bad_input`; lower than the stored picture's, the save is ignored (`saved: false`), so a slow browser never puts back an older picture. Answers `saved` and `thumb_version`. |
| `set_member` | `board_id`, `person_id`, `role` | owner | Adds or updates a member as `editor` or `viewer`. The person id must be in `people` (`not_in_people`); the GUI sends the id of the person picked. The owner's own row cannot be changed here. Answers `member`, with `waiting` true when the person has never opened Whiteboard (`people.caller_id` is null), so the panel shows the "hasn't opened Whiteboard yet" notice (issue #163). |
| `add_circle_member` | `board_id`, `circle_key`, `role` | owner | Adds a person from the host's Circle to the board in one step. Reads `get_circle` again and finds the entry whose key matches (`not_in_circle` otherwise, `circle_unavailable` if it cannot be read); adds them to `people` as `add_person` does (`source: circle`, safe to repeat, the People limit applies), then adds or updates the member as `set_member` does. The key, not the email, travels from the screen, so only the admin ever sees an email. Answers `member`, with `waiting` as `set_member`. |
| `remove_member` | `board_id`, `person_id` | owner | Deletes the row and the person's presence file. Refuses the owner (`owner_fixed`). |
| `set_private` | `board_id`, `private` (boolean) | owner | Sets `boards.private` to 1 or 0: hides the board from the rest of its Group, or shows it again. A Group member who only viewed it gets `not_member` on their next `pull` once it is private. Safe to repeat. Answers `ok`. Issue #163. |
| `set_owner` | `board_id`, `person_id` | owner | Hands the board to any other member (`not_found` when the person is not a member of the board: `not_member` would close the caller's own panel; no manager mark needed since 0.14.0). The board stays in its Group. Sets `owner_id`; a viewer handed the board becomes `editor`. The old owner keeps their `editor` row; the admin keeps no row. |
| `set_admin_name` | `display_name` | admin only | Sets the admin's display name. |
| `set_my_name` | `display_name` | anyone | Sets the caller's own `people.display_name`. The GUI asks for it only as a fallback, when `my_name` is null: the back end names every guest (section 11). The admin uses `set_admin_name`. |
| `set_language` | `lang` (`en`, `es` or `pt`, or empty to clear) | anyone, for themselves only | Stores the caller's screen language in `languages` (section 4), for every board and the list; empty deletes the row, and the screen follows the browser again. Anything else is `bad_input`. Answers `lang` (null when cleared). The person's Pana sends it, from the language its person chats in most (`SKILL.md`, "Language"); the GUI never does. Since 0.15.5 (#135). |
| `add_person` | `email`, `display_name` | admin only | Adds a person from the host's Circle to `people` (`source: circle`, no `caller_id`, a new person id). The email comes from `read_circle`; nobody types it. If the email is already listed, answers that person unchanged, so it is safe to repeat. Since issue #163 the GUI no longer calls it (the People page has no "Add from Circle"); it stays for an admin's Pana. Answers `person`. |
| `set_person` | `person_id`, `display_name`, `manager` (boolean, ignored since 0.14.0) | admin only | Updates the name of a person in `people` (`not_found` otherwise). An empty `display_name` keeps the stored name. Answers `person`. |
| `set_admin` | `person_id`, `admin` (boolean) | admin only | Marks or unmarks a person in `people` as an admin (`not_found` otherwise). Safe to repeat. Answers `person`, with `admin`. Issue #122. |
| `remove_person` | `person_id` | admin only | Deletes the person's `members` rows, `group_people` rows, `languages` row and presence files, sets `owner_id` to null on the boards they owned (the Host owner owns them; they stay in their Groups), and deletes the `people` row. It cannot stop the Pana share; if the person calls again, a new `visit` row is made. |
| `request_access` | `note` | anyone | A person in no Group asks to be added to one: sets their `access_requested_at` if it is null, and `access_note` to the trimmed note (empty allowed; over 200 characters is `too_large`) (section 4). Safe to repeat. Answers `requested`: true, or false for the admin or a person already in a Group, for whom nothing changes. Issue #81. |
| `dismiss_access_request` | `person_id` | admin only | Clears the person's `access_requested_at` and `access_note` (`not_found` when there is no such person). Safe to repeat. Answers `person`. Issue #81. |
| `request_manager`, `dismiss_manager_request` | as before | as before | Kept one Release, for a GUI still open on 0.13.x: they do what `request_access` (with an empty note) and `dismiss_access_request` do. Then removed. |
| `create_group` | `name` | admin only | Adds a Group with a new id. Name trimmed, 1 to 60 characters, unique ignoring case (`name_taken`). At most 50 Groups (`limit_reached`). Answers `group` (as a `list_groups` row). |
| `rename_group` | `group_id`, `name` | admin only | Renames it, with the same checks (`not_found` for an unknown id). Answers `group`. |
| `delete_group` | `group_id` | admin only | Deletes the Group and its `group_people` rows. Refused while any board, Trash included, has this `group_id` (`group_not_empty`). |
| `set_group_manager` | `group_id`, `person_id`, `manager` (boolean) | admin only | Since issue #163 it changes nothing and answers `group`, kept one Release for a GUI still open on 0.15.x. |
| `add_group_person` | `group_id`, `person_ids` (a JSON list) | admin only | Puts each person in the Group as a member (`manager` 0). Every id must be in `people` (`not_in_people`, and nothing is added). Someone already in it is left as they are, so it is safe to repeat. Clears each person's access request. At most 200 people per Group (`limit_reached`). Answers `group`. |
| `remove_group_person` | `group_id`, `person_id` | admin only | Takes the person out of the Group (`not_in_group` when they are not in it). The boards they own in that Group get `owner_id` null: the admin owns them, and they stay in the Group. Their `members` rows stay. Answers `group`. |
| `start_vote` | `board_id`, `prompt`, `votes_each` (integer), `minutes` (integer; 0 for no time limit) | editor | Starts a round (section 10, "Voting"). |
| `end_vote` | `board_id` | the round's starter, the owner or the admin | Ends the running round. |
| `vote` | `board_id`, `element_id`, `delta` (integer, 1 or -1), `via` | viewer | Adds or takes back one of the caller's votes. |
| `clear_vote_results` | `board_id` | editor | Marks the last ended round `cleared`. |
| `housekeeping` | none | admin only | Runs housekeeping now (section 14), with a budget of 20 seconds. Called by the weekly routine. Answers what it removed: `boards`, `tombstones`, `presence_files`, `backups`, and `done` (false when work was left for the next run). |

- Every event answers `{"ok": true, ...}` with what it changed, or an error.
- Board names and prompts are trimmed and must not be empty.
- PNG export happens in the browser. It has no call.
- There are no template calls in the MVP. A Pana makes a retro or a brainstorm through `sync`, following the recipes in `SKILL.md`.

### Voting

- **Starting.** `start_vote` is refused with `vote_running` if a round already runs on the board. Otherwise it deletes the board's older rounds and their votes, and inserts the new round. `votes_each` is 1 to 20; the GUI offers 3. `minutes` is 0 (no time limit) or 1 to 60; the GUI offers 3. Every key of an event schema is required (section 2), so a caller that wants no limit sends 0.
- **Time limit.** A round with `minutes` stores `ends_at = started_at + minutes * 60`. A round whose `ends_at` has passed counts as ended everywhere: `vote` and `end_vote` answer `no_vote`, `pull` and `sync` answer its totals, and a new round can start. Nothing is written when the time runs out, so `pull` stays read-only; `ended_at` stays null on such a round, which the next `start_vote` deletes anyway. The clock is `core/clock.py`.
- **Voting.** `vote` needs a running round (`no_vote`) and a live element of type `sticky`, `rect`, `ellipse`, `diamond` or `text` (`not_votable`). Locked and held elements can get votes. `delta: 1` adds one if the caller has votes left (`no_votes_left`); `delta: -1` takes one back, and does nothing if the caller has none there. Any role may vote, viewers included. A call with `TRICK_PAYLOAD_VIA` of `pana` is refused as `role_refused` (see below).
- **Closing when everyone has voted** (0.15.5, #135). After each `vote` call, the server checks who is here: every presence file of the board seen in the last 10 seconds (`presence.read_all`), whoever wrote it last (the person or their Pana), without the read-only phone view (`phone: true`) and without anyone whose role on the board is `group_viewer` (they cannot vote, issue #163), plus the caller. When each of them has used all `votes_each` votes on live elements, it sets `all_voted_at` (once); when someone has votes left again, it clears it (`note_all_voted` in `core/votes.py`). A deletion that gives votes back (`forget`) also clears it. The round counts as ended `VOTE_GRACE_SECONDS` (10) after `all_voted_at`, the same way as a passed `ends_at`: nothing more is written, so `pull` stays read-only. This is checked on `vote` calls only, so someone who opens the board during those 10 seconds does not hold the round open (accepted).
- **Ending.** `end_vote` is allowed to the round's `started_by`, the board's owner and the admin; anyone else gets `role_refused`.
- **What `pull` and `sync` carry.** `vote` is null when the board has no round, or only a cleared one. While a round runs: `{"id", "prompt", "votes_each", "started_by_name", "can_end", "mine": {"<element id>": n}, "left": n, "ends_in": n, "closing_in": n}`, where `mine` and `left` are the caller's own, `ends_in` is the whole seconds left (never below 0), or null when the round has no time limit, and `closing_in` is the whole seconds until the round closes because everyone has voted, or null (since 0.15.5). It is relative, so the host's clock and the browsers' clocks never have to agree. After it ends, until cleared: `{"id", "prompt", "ended": true, "totals": {"<element id>": n}}` over live elements only. No answer ever holds another person's votes or a voter's name.
- **Every vote event** answers with the same `vote` object, so the voter's counter moves at once.
- **Panas do not vote.** The handler cannot tell a Pana from its person (section 11). `vote` takes a `via` field like `sync` and refuses `pana`, and `SKILL.md` tells Panas never to call it. A Pana that does not label itself is not stopped; this is best effort, like the "<person>'s Pana" label.
- **Board version.** Voting calls do not change elements and do not move the board version. The next `pull` of each person carries the new `vote` object.
- **Duplicating a board** does not copy its rounds.
- **A deleted element** gives its votes back. Votes on deleted elements never count in `mine`, `left` or `totals`. While a round runs, `sync` also deletes the votes on what it deletes, so an undo that brings the element back does not bring its votes back over the voter's number. After the end, totals skip deleted elements; an element brought back shows its total again.
- **How it is built** (step 10, 8 Dec 2026). `core/votes.py` holds the rules; the four events are in `app.py`, and `hot.py` adds the `vote` object to `pull` (in the same read transaction as the changes) and `sync`. `started_by` and `voter` are the caller id (`TRICK_CALLER_ID`, or `admin`). `started_by_name` is the starter's `people.display_name` (else the part of the email before the `@`), or the admin's name. `clear_vote_results` with no ended round, or while a round runs, changes nothing and still answers `ok`. Every vote call answers in one short write transaction.

## 11. Who is calling, and roles

### The values the platform sets

The server sets these from a signed token on every call. The guest's screen cannot fake them.

| Value | The Host owner's own call | A guest's call |
|---|---|---|
| `TRICK_CALLER_ROLE` | `owner` | `guest` |
| `TRICK_CALLER_ID` | not set | the guest's Pana user id |
| `TRICK_CALLER_EMAIL` | not set | the guest's email |
| `TRICK_CALLER_PERMISSION` | not set | always `edit` today; ignored |

- `owner` is the platform's word for the person who runs the host's Pana. In Whiteboard that person is the **Host owner**, always an admin. A board's **owner** is Whiteboard's own idea (`boards.owner_id`) and has nothing to do with this value.
- A missing or unknown `TRICK_CALLER_ROLE` is refused (`no_caller`).
- The handler cannot tell a person's click from their Pana's action. Both arrive the same way. That is fine: a Pana has its person's rights.

### Finding a guest's role on a board

1. Find the `people` row whose `caller_id` is `TRICK_CALLER_ID`. Found: that is the person; go to step 5. The email is not read.
2. Not found, so this is the person's first call. Trim and lower-case `TRICK_CALLER_EMAIL` and find the `people` row with this email. None: add one now (`source: visit`, a new person id, the name below, `caller_id` bound). Steps 2 to 4 run in one short write transaction, once per person. In practice that is `list_boards`, but every call does it.
3. The row has no `caller_id` (added from the Circle): bind it now to `TRICK_CALLER_ID`, and give it the name below if its Circle name was empty.
4. The row has another `caller_id`: `identity_mismatch`, and no row is added. The admin fixes this by removing that person from the People list; the next call adds the caller again.
5. For a call about a board: find the `members` row for this board and person id. None: `not_member`, also when the board does not exist, so a guest cannot learn which board ids exist. The admin gets `not_found` for a missing board.
6. The role is `owner` if the person id is the board's `owner_id`, else the row's `role`.

Steps 5 and 6 with Groups (issue #163, replacing the Group managers of issue #76): the board, the person's `members` row and a `group_people` row with the board's `group_id` and this person id are read in one indexed query (`LEFT JOIN`s on `members` and `group_people`), so `pull` and `sync` stay cheap. The owner is `owner`. Else the `members` row gives the role. Else, with that `group_people` row and the board not private (`private` is 0), the role is `group_viewer`. None of these: `not_member`, as before, also for a missing board. Whether a person may create a board is whether they have a `group_people` row for the chosen Group.

**The name (issue #65, 9 Dec 2026).** Nobody is asked for a name: Pana gives a trick no caller name. Before step 2's write transaction, app.py looks the email up in the host's Circle (`get_circle`, 2 s timeout) and takes its name. If the Circle has no name for the email, or cannot be read, the name is the email's local part, without a `+tag`, split on `.`, `_` and `-`, each word capitalized (`camila.rojas@pana.com` is "Camila Rojas"). It is cut to 60 characters. A name already in the row is never replaced. A failing Circle never fails the call. A guest who came before issue #65 and has an empty name gets one the same way on their next call that is not `pull` or `sync`. `pull` and `sync` (hot.py) never read the Circle: a person they add gets the email name.

`seen_at` is updated at most once a minute, and never by `pull` or `sync`, so polling does not write to `people`.

The Host owner skips all of this: role `admin` on every board, which may do everything an owner may.

**Other admins (issue #122).** After steps 1 to 4, a guest whose row has `admin = 1` is an admin for this call (`mark_admin` in `core/caller.py`; `hot.py` does the same, with one indexed read). From then on every check treats them as the Host owner is treated: role `admin` on every board, every admin-only call, every Group. They keep their own person id, name and caller id: boards they create have their person id as `owner_id`, presence and `updated_by` show their caller id, and the hot path names them by their own name. `overview` skips the People row, so it only reads the mark (`look_up_admin`). `list_members` answers `me` as their person id, so the panel marks their own row, not the Host owner's. Code that needs the Host owner's missing `people` row uses `is_host_owner` (`TRICK_CALLER_ROLE=owner`) instead of `is_admin`. Unmarking takes effect on the person's next call.

### Minimum role per call

The roles rank group_viewer = viewer < editor < owner < admin. A `group_viewer` passes every viewer check except `vote`. The `group_manager` role of 0.14.0 to 0.15.x went with issue #163. Each call needs at least:

| Call | Minimum |
|---|---|
| `pull`, `get_board`, `read_board_text`, `list_members` | viewer of the board (`group_viewer` included) |
| `vote` | viewer of the board, not `group_viewer` |
| `list_boards`, `set_my_name`, `get_language`, `set_language`, `request_access`, `list_groups` | anyone who can reach the trick (the lists are filtered; the language is the caller's own) |
| `create_board` | a member of the chosen Group, or the admin |
| `list_people` | the owner of a live board, or the admin |
| `duplicate_board` | owner of the board, and a member of the copy's Group |
| `sync`, `start_vote`, `clear_vote_results`, `save_thumbnail` | editor of the board |
| `end_vote` | the round's starter, or owner of the board |
| `set_member`, `add_circle_member`, `remove_member`, `set_owner`, `set_private`, `rename_board`, `delete_board`, `restore_board` | owner of the board |
| `get_thumbnails` | anyone (it answers only the boards the caller sees in `list_boards`) |
| `list_trash` | anyone (it lists only the boards the caller owns, or all for the admin) |
| `add_person`, `set_person`, `set_admin`, `remove_person`, `read_circle`, `set_admin_name`, `overview`, `housekeeping`, `create_group`, `rename_group`, `delete_group`, `add_group_person`, `remove_group_person`, `dismiss_access_request`, `set_group_manager` | admin only (any admin) |

- Anyone who can reach the trick is someone the Host owner shared Whiteboard with in Pana: the platform refuses everyone else before the handler runs. A trick cannot start or revoke a share, so Whiteboard never tries.
- Being in a Group is not a role on a board. `group_viewer` is a role, but is never stored in `members`: it comes from `group_people` and `boards.private`, and is lost when the person leaves the Group or the board turns private. The admin passes every Group check.
- Pana's calls (`read_board_text`, server-side placement through `sync`, `create_board`) use the same `board_role` and Group checks, so a Pana acts as its person and nothing more.
- Nobody can remove the Host owner or give them a role: `set_member` and `remove_member` refuse `admin`. Any admin can unmark (`set_admin`) or remove (`remove_person`) another admin, or themself. The owner cannot be removed or have their role changed except through `set_owner` (`owner_fixed`).
- A board in Trash is refused (`board_in_trash`) by every call except `restore_board` and `list_trash`.

## 12. Errors

Every failure is `{"ok": false, "error": "<code>", "detail": "<English sentence>"}` with exit 0. The GUI shows its own English or Spanish text for each code; a Pana reads the English detail. Details never include stack traces, file paths or other people's data.

| Code | When |
|---|---|
| `no_caller` | The platform gave no caller role. |
| `not_member` | The caller is not a member of this board. |
| `identity_mismatch` | On a first call, the email matches a person in the People list who is already bound to a different Pana user. |
| `not_manager` | Not sent since issue #163: the Group calls are admin only and answer `admin_only`. From 0.14.0 to 0.15.x it meant only a Group manager or the admin could do this (for example `add_group_person`). Before 0.14.0 it also refused creating boards and handing a board to someone who was not a manager. |
| `not_in_group` | The person is not in that Group, or the caller is in no Group (or not in the chosen one) and so cannot create a board there. |
| `group_not_empty` | `delete_group`: the Group still has boards, Trash included. |
| `name_taken` | A Group with this name already exists (ignoring case). |
| `not_in_people` | The person is not in the People list. |
| `not_in_circle` | `add_circle_member`: no entry in the host's Circle has that key any more. |
| `circle_unavailable` | The host's Circle could not be read. |
| `role_refused` | The caller's role does not allow this call or change. |
| `admin_only` | Only the admin can do this. |
| `owner_fixed` | The owner cannot be removed or have their role changed, except by handing the board over. |
| `board_in_trash` | The board is in Trash. |
| `not_found` | The board, element or member does not exist. |
| `locked` | The element is locked. |
| `held` | Someone else has this element selected. |
| `vote_running` | A round is already running on this board. |
| `no_vote` | No round is running on this board. |
| `no_votes_left` | The caller has used all their votes. |
| `not_votable` | This element cannot get votes (an arrow, a section or a table), or it is gone. |
| `bad_input` | An input is missing, malformed or not allowed. The detail says which. |
| `too_large` | One value is over its limit (text, name, table size). |
| `limit_reached` | The call would pass a board limit (elements, members, changes per call). |
| `internal` | Anything unexpected. The traceback goes to stderr. |

- In `sync`, refused changes use the same codes, one per change, in `refused`.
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
| Vote prompt | 200 characters | `too_large` |
| A round's time limit | 0 (none) or 1 to 60 minutes; the GUI offers 3 | `bad_input` |
| Encoded size of one element after a change | 90 KB, so it fits in one call | `too_large` |
| Board and section names | 100 characters | `too_large` |
| Display names | 60 characters | `too_large` |
| Members per board | 100 | `limit_reached` |
| People in the People list | 1,000 | `limit_reached` |
| Groups per host | 50 | `limit_reached` |
| People per Group | 200 | `limit_reached` |
| Group names | 1 to 60 characters | `bad_input`, `too_large` |
| An access request's note | 200 characters | `too_large` |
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
- **A weekly routine** on the host's Pana calls the `housekeeping` event, so a Whiteboard nobody opens still cleans up. Each run wakes the Pana and costs a little in tokens, which is why it is weekly. The skill doc tells the admin's Pana how to set it up.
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
  backend/test_rules.py           unit: roles, handover, locks, selection lock, limits, identity binding
  backend/test_sections.py        unit: the section type, moving a section with its contents, the lock rule (step 6)
  backend/test_votes.py           unit: rounds, votes, hidden totals, votes back on delete, Pana refused, closing 10 s after everyone has voted
  backend/test_language.py        set_language and get_language, the Host owner and a guest, bad values, clearing (0.15.5)
  backend/test_presence_colors.py people colours: the colour from the email, the next free one on a board, kept for the visit, the stored shift (0.15.5)
  backend/test_sync.py            unit: board versions, floor, reload, paging, presence
  backend/test_trash.py           unit: duplicate, delete, Trash and restore, days left, housekeeping and the floor; the thumbnail through them (issue #119)
  backend/test_place.py           unit: Pana defaults, refs, grid placement, moves into a section, undo, SKILL.md's calls and examples
  backend/test_readtext.py        unit: read_board_text, its order, roles and votes
  backend/test_thumbnails.py      unit: save_thumbnail rights, size and format refusals, older and clearing saves; get_thumbnails filtering; thumb_version (issue #117)
  backend/test_migrations.py      unit: each migration from a fixture database of every earlier schema version
  backend/test_handlers.py        integration: every call through scripts/run.sh, as the server runs it
  backend/fixtures/               small databases of earlier schema versions
  load.py                         the load gate (below)
```

Tests stay out of `gui/`, because everything under `gui/` is served and scanned by the link check.

### What they check

- **Unit tests** load `backend/app.py` and `backend/hot.py` by path, point `TRICK_APP_SUPPORT` at a temporary folder, create the schema with the real `install.sh`, and call `main()` as the server would, with stdout captured and parsed as JSON. Payloads are built with `json.dumps`, as the server does, including quotes, new lines and Spanish characters. The clock is patched through one helper.
- **Every rule has a test**: each row of the rules table in section 8, each error code, each limit, as the admin and as a guest in each role (`TRICK_CALLER_ROLE=guest` with an id and email).
- **Votes stay secret**: no answer of any call, to any caller, holds another person's votes or a voter's id, before or after the round ends.
- **Retries**: every kind of change sent twice gives the same board and the same board version.
- **People**: a first call adds a `visit` row named from the Circle, or from the email when the Circle has no name or fails, and never replaces a name already there; a Circle row is bound by email on the first call and keeps its person id; a second Pana user with the same email gets `identity_mismatch` and no row; a Pana user whose email changed stays the same person; no member call returns an email; `set_member` refuses a person id not in `people`; migration 003 gives every person, member and owner a person id with nothing lost; `remove_person` leaves no `members` row and gives their boards to the Host owner; a guest marked admin passes every admin-only call, sees every board and all of Trash, manages every Group and owns the boards they create; any admin unmarks and removes another; a non-admin gets `admin_only` from `set_admin`; unmarking takes effect on the next call, `pull` and `sync` included; `pull` and `sync` never write `people`. `read_circle` is tested against a fake `get_circle` on a local port, including a failure. `list_people` offers only Circle people not in `people`, hides their email from a manager, and still answers when the Circle fails; `add_circle_member` adds the person once, refuses a wrong key and a non-owner, and keeps the People limit.
- **Groups** (issues #75, #76 and #81): every row of the rights table in `whiteboard-product.md` section 3 is a test, as the admin, a Group manager, a Group member and a guest outside the Group. Migration 006 run on a copy of a 0.13.x database keeps every board, member and owner, puts every board in "Pana team", makes the old managers its managers, and leaves no access request behind (a waiting manager request is not copied); a board with no `group_id`, as a rollback to 0.13.x makes, is in "Pana team" after `install.sh` runs again. A Group member creates a board only in their own Group; a person in no Group gets `not_in_group`; a Group manager sees, opens, changes and hands over every board of their Group without a `members` row, and gets `not_member` on a board of another Group; a Group member who is not a manager cannot add people (`not_manager`); a Group manager cannot create, rename or delete a Group, pick managers or take another Group manager out of the Group (`admin_only`); `list_trash` shows a Group manager the Group's boards in Trash, and they restore them; `delete_group` refuses a Group with boards, Trash included; `remove_group_person` and `remove_person` give the person's boards to the admin and keep them in their Group; `set_owner` hands to any member; `request_access` stores once, keeps the first time, refuses a long note, answers false for a person in a Group; `add_group_person` clears the request; the admin and every Group manager see the request; `request_manager` still works for one Release; no Group call returns an email except to the admin.
- **Groups after issue #163**: every row of the rights table in `whiteboard-product.md` section 3 is a test, as the admin, the owner, an editor, a viewer, a Group member who is not a member (on an open and on a private board) and a person outside the Group; that Group member gets `group_viewer`, reads but cannot `sync`, `vote` or add members, and does not count when the server checks whether everyone has voted; `set_private` takes and gives back their view within one `pull`; `duplicate_board` keeps `private`; the Group calls and `dismiss_access_request` answer `admin_only` to anyone but an admin; `set_group_manager` changes nothing; `set_member` and `add_circle_member` answer `waiting` for a person who has never opened Whiteboard. Migration 010 run on a copy of a 0.15.x database makes every board private and changes no member or owner; a board with `private` null, as a rollback to 0.15.x makes, is private after `install.sh` runs again. The test above for issues #75, #76 and #81 describes 0.14.0 to 0.15.x; its Group manager cases change to these.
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
- **The data-changed signal.** Whether it reaches a guest's frame is **unknown**. The once-a-second poll does not depend on it.
- **Clocks.** Presence freshness, the selection lock and housekeeping use the host's clock only, never the browser's, so people's clocks do not matter.
- **The owner or the admin can delete a board.** Trash keeps it 15 days. Data in Trash still uses the host's disk.
- **Host offline** means its boards are offline: with one company host, every board at once.
- **Panas and votes.** A Pana that does not label itself with `via: "pana"` can vote as its person. Only the skill doc stops it.
- **The admin can read votes.** Votes are stored with their voter in the host's database. Whiteboard never shows them, but the admin can open the file.
- **Pana costs.** The weekly housekeeping routine wakes the host's Pana once a week. Whether a guest's events also wake it is **unknown**.
- **Reading the Circle.** `read_circle` uses the Circle trick's `get_circle` over the loopback, which is not documented for tricks and can change. If it breaks, "Add from Circle" and `add_circle_member` fail with `circle_unavailable`, `list_people` answers with `circle_ok: false`, and people join the People list only on their first visit, named from their email.
- **Email as the key before a first visit.** The Circle and Pana's share list give emails only, and a Circle entry has no Pana user id (`pana-platform.md`, section 3, 7 Dec 2026). So a person added from the Circle is matched by email on their first call; after that the Pana user id is the key. If a person's Pana email changes before their first visit, the admin's row does not match and a second, `visit` row is made; the admin removes the old one.
- **The pass mark of the load gate** (section 15) is the plan's; it may need tuning after the first run on the host.

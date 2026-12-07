# Pizarra: backend design for the MVP

Status: draft for Juan, 5 Dec 2026. No code yet. Written from a question session with Juan the same day.

This file says how Pizarra's back end is built: the handlers, the database, sync and presence, every call, the rules each call checks, errors, housekeeping, limits and tests. It stands on its own, so a builder can work from it without the other documents open. Where it repeats `pizarra-tech.md`, the two must say the same thing.

- What Pizarra does: `pizarra-product.md`. If this file disagrees with it about behaviour, the product document wins.
- How the whole trick is built (front end, design system, gates, Backstage): `pizarra-tech.md`.
- How the front end is built (drawing, editing, the sync loop, undo): `pizarra-frontend.md`.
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
9. Presence and the text lock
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
| 3 | Database | One SQLite file, `pizarra.db`, in WAL mode. |
| 4 | Presence | One small JSON file per person per board. No shared presence file. |
| 5 | Conflicts | A change carries only the fields it changes. Last write wins **per field** of an element. |
| 6 | Table rows and columns | Changed by list operations on the server (insert, delete, move), so two people adding rows both keep theirs. |
| 7 | Deleted elements | Kept as tombstones for 24 hours, then removed. A client that is further behind is told to reload. |
| 8 | Housekeeping | Done inside normal calls, at most once an hour, plus a weekly Pana routine as a safety net. |
| 9 | Backup | Not in the MVP. Moved to Phase 2. A copy is still taken before each migration. |
| 10 | Limits | Hard limits enforced by the server (section 13). |
| 11 | Retries | Every operation is safe to repeat. No batch ids. |
| 12 | Errors | A stable code plus an English detail. The interface shows its own text for each code. |
| 13 | Tests | The pana-system-design testing guide, plus a load script and a GitHub Actions workflow. |
| 14 | Migrations | Numbered SQL files, tracked with `PRAGMA user_version`, additive only, checked by every handler. |
| 15 | Built-in templates | JSON files shipped with the code, not rows in the database. |
| 16 | Loading a big board | Pages by element id with an `as_of` board version, then one catch-up `pull`. |
| 17 | Panas | Same `sync` as the browser, but the server fills in what a Pana leaves out, and places new elements in a grid. One extra read call, `read_board_text`. |

## 2. Platform limits that shape the back end

From `pana-platform.md`, section 2.

- **One process per call.** The server runs `bash <handler>` in the trick folder for every query and event. There is no long-running process, no WebSocket and no push. Live features poll.
- **Inputs in environment variables.** Event fields arrive as `TRICK_PAYLOAD_<KEY>`, each one JSON-encoded (a string keeps its quotes). Query parameters arrive as `TRICK_PARAM_<KEY>`, always raw strings. No stdin, no arguments.
- **About 100 KB per input field.** Each event field and query parameter is its own environment variable, and Linux refuses to start a program when one variable is over 128 KiB. The handler never runs; Pana answers with an error. So Pizarra keeps every field under about 100 KB once encoded. The whole environment is capped at about 2 MB; over that the server answers 413. Replies go out on stdout and have no such cap. (Found 7 Dec 2026 from keypaste, which hit it; step 1 measures it on the host.)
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
      place.py               grid placement for Pana creates
      presence.py            presence files and the text lock
      errors.py              error codes
      limits.py              every limit and default size, in one place
    migrations/001_init.sql  002_... (numbered)
    templates/               built-in templates, <name>.<lang>.json
  gui/ ...                   see pizarra-tech.md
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
- Imports only `os`, `sys`, `json`, `sqlite3`, `time` and Pizarra's own `core` modules. No `re`, `datetime`, `hashlib`, `logging` or `pathlib`, because each one adds start-up time.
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

- Event fields: `json.loads(os.environ["TRICK_PAYLOAD_<KEY>"])`. For a field that holds JSON as a string (`changes`, `presence`, `element_ids`), this gives the string, which is then parsed a second time.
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

CREATE TABLE host (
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
```

- The host is a member of every board but is not stored as a row in `members`. A call with `TRICK_CALLER_ROLE=owner` is the host: an editor on every board, never removable. The host's caller id is the fixed value `host`. The host's display name is the one row in `host`.
- `boards.version` goes up by one for each `sync` call that changes something. Every element that call changed gets that number in `elements.version`.
- `boards.floor_version` is the highest version whose tombstones have been removed (section 8, "Tombstones and reload").
- `boards.element_count` counts live elements. It is kept in step inside the same transaction as each change, so the limit check does not count rows on every call.
- Built-in templates are not in the database. They are files in `backend/templates/` (section 10).

### Ids

- **Element ids** are made by the browser or a Pana: 16 to 32 characters of `A-Za-z0-9_-`, random. The server checks the format. When a Pana leaves the id out, the server makes one the same way.
- **Board and template ids** are made by the server: 16 random characters of `A-Za-z0-9`, from `os.urandom`.
- Element ids are unique within a board. Duplicating a board or making one from a template keeps the element ids, so arrows keep pointing at the right shapes.

## 5. Migrations

- Schema changes are numbered files: `backend/migrations/001_init.sql`, `002_<name>.sql`, and so on. `PRAGMA user_version` holds the number of the last one applied.
- `install.sh` applies the missing ones in order, each in its own transaction, and sets `journal_mode = WAL` once. Backstage reruns `install.sh` on every update, so running it twice changes nothing. It must finish well inside 30 seconds.
- **Every handler checks too.** When it opens the database it reads `user_version` (cheap):
  - Equal to what the code knows: carry on.
  - Lower (the code was updated but `install.sh` has not run yet): run the missing migrations under `BEGIN IMMEDIATE`, then carry on. If two handlers try at once, the second one waits on the lock, sees the new schema version and does nothing.
  - Higher (the code was rolled back): carry on. Migrations are additive, so the older code can still read the data.
- **Additive only.** New tables, new columns with a default, new indexes. A migration never drops a table or column and never rewrites board data. If a change ever needs more, it is a new table filled from the old one, and the pull request says that rolling back is unsafe.
- **A copy before each migration.** Before applying a migration to an existing database, the runner copies it with SQLite's online backup API to `backups/pre-migration-<number>-<date>.db` in the data folder. The last 3 copies are kept. This is not a backup plan, only a way back from a bad migration (section 18).
- `uninstall.sh` leaves the data folder alone unless asked. The builder scaffold's `uninstall.sh` deletes it; Pizarra's does not.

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

- **Text** is an object: `{"s": "<plain string>", "marks": [...]}`. A mark is one of `{"bold": [start, end]}`, `{"link": [start, end], "href": "<address>"}`, or `{"line": <line index>, "list": "bullet" | "number", "level": 1..3}`. The browser works out the numbering. Links must start with `http://`, `https://` or `mailto:`.
- **Colours** are token names from the fixed list of nine tints (`blue`, `cyan`, `green`, `orange`, `pink`, `purple`, `red`, `teal`, `yellow`), never colour values.
- **Sections** do not own their contents. There is no `section_id` on elements.
- **Rows and columns** of a table have stable ids (same format as element ids), so adding or removing one does not move anyone else's cell edits.

### Checks on every element

The server checks the merged result of every create and set, not only the fields sent:

- Every required field for the type is present and has the right type.
- Numbers are finite. Sizes are greater than 0 and at most 100,000. Positions are within ±10,000,000.
- Text and names are within the limits of section 13.
- Token names are from the list.
- A arrow's `from_id` and `to_id`, when set, name an element on the same board. Each end has either an element or a free point.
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
- If an element with that id already exists and is live: if it is identical, nothing happens (a retry); if not, it is refused as `bad_input` ("id already used").
- If an element with that id exists as a tombstone, the create brings it back with the new fields. This is how undo of a delete works, for the browser and for a Pana.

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

### Grid placement

A create without `x` and `y` is placed by the server, in the same transaction:

- A create may carry `"in_section": "<section id, ref or name>"`. A name must match exactly one live section on the board, or the change is refused as `bad_input`.
- **Inside a section:** the placed elements are laid out in a grid, left to right and top to bottom, below the section's name, with the gap from `core/limits.py`. Columns: the square root of the count, rounded up. If the grid does not fit, the section grows to the right and down to fit it, and the section's new size is part of the same change.
- **Without a section:** the grid starts to the right of the board's existing content, level with its top, with a wide gap. On an empty board it starts at 0, 0.
- Creates that carry their own `x` and `y` are left where they are.
- Placed elements of one call share one grid, in the order they were sent.

### `set`

- Merges `fields` into the stored element. Each field replaces the stored value. This is "last write wins per field".
- `text` and `label` are each one field: the whole text object is replaced.
- `cells` is merged **per cell**: each key in it replaces that cell; a cell set to `null` is cleared. So two people typing in different cells never overwrite each other.
- `type`, `id`, `author`, `author_name`, `author_via` cannot be set.
- A `set` on a missing element or a tombstone is refused as `not_found`.
- If the merged element is the same as the stored one, nothing is written and the board version does not move (a retry).

### `table`

Changes the order lists of a table on the server, so two people adding rows at the same time both keep theirs.

| `action` | Effect |
|---|---|
| `insert_row`, `insert_col` | Puts `target` (a new id) right after `after` (an existing id, or null for the start). If `target` is already in the list, nothing happens (a retry). If `after` is not in the list (someone deleted it), it goes at the end. |
| `delete_row`, `delete_col` | Removes `target` and its cells (and its width, for a column). If it is already gone, nothing happens. |
| `move_row`, `move_col` | Moves `target` to right after `after`. If `target` is gone, nothing happens. |

A table may not end with zero rows or zero columns, nor pass the size limit (section 13).

### `delete`

- Turns the element into a tombstone: `deleted = 1`, a new board version. The `data` is kept until the tombstone is removed, so a pull can still say what was deleted.
- Deleting a tombstone again does nothing (a retry).
- **Arrows left behind.** When an element is deleted, any live arrow still attached to it turns that end into a free point at the anchor's last position, in the same transaction. The browser sends these arrow changes itself in the same call, so its undo covers them; the server does it for whatever the call left attached, which covers Panas.

### Everything is safe to repeat

Every kind of change gives the same result if it arrives twice: a create of an identical element, a set to the same values, a table insert of an id already there, a delete of a tombstone. A call that changes nothing does not move the board version. So a browser that never got its answer simply sends the same changes again.

## 8. Sync and pull, step by step

### Why two calls

- `pull(board_id, since_version, presence)` is a **query**. An open board calls it about once a second when it has nothing to send.
- `sync(board_id, since_version, changes, presence)` is an **event**. A board calls it only when it has changes, as soon as they are queued (batched over a few tens of milliseconds).

After a successful event, the platform tells every open copy of the trick that data changed. If the once-a-second poll were an event, every open board would set this off every second. With the split, the signal means real changes only, and the GUI uses it as a hint to pull at once. `pull` still writes presence files, but not the database.

### `pull`

1. Read the caller (section 11). Find their role on the board. Refuse if they are not a member (`not_member`) or the board is in Trash (`board_in_trash`).
2. Parse `since_version` (integer, 0 or more) and `presence` (section 9).
3. Write the caller's presence file.
4. Read `boards.version` and `floor_version`.
   - If `since_version` equals `version`: answer at once with no changes.
   - If `since_version` is below `floor_version`, or is 0: answer `reload: true` (next part).
5. Read the elements with `version > since_version`, tombstones included, in version order.
6. If the reply would pass about 1.5 MB encoded, answer `reload: true` instead.
7. Read everyone's presence files (section 9).
8. Answer.

```json
{"ok": true, "version": 412, "role": "editor",
 "changes": [ {"id": "...", "type": "sticky", "deleted": false, "version": 410, "updated_by": "...", "via": "", ...fields}, ... ],
 "presence": [ ... ],
 "reload": false}
```

`role` is in every answer, so a role change applies at once without a reload. A person who was removed gets `not_member` on the next pull, and the GUI closes the board.

### `sync`

1. Read the caller and role, as in `pull`. A viewer's `sync` is refused as a whole (`role_refused`); viewers send presence through `pull` only.
2. Parse and check `changes`: valid JSON, a list, at most 2,000 changes. A malformed list is refused as a whole (`bad_input`).
3. Write the caller's presence file. Read everyone's presence files (for the text lock).
4. `BEGIN IMMEDIATE`. Read the board row again inside the transaction.
5. For each change, in order:
   - Resolve refs to ids.
   - Check it against the rules below. If it breaks one, add `{id or ref, code}` to `refused` and go on to the next change. Changes are accepted or refused one by one; one bad change does not stop the rest.
   - Apply it in memory, check the merged element (section 6), and write it with version `version + 1`.
6. Fix arrows left attached to deleted elements (section 7).
7. Check the board limits (section 13) against the result. If the call would pass one, roll back and refuse the whole call (`limit_reached`).
8. If anything changed, set `boards.version = version + 1` and update `element_count`. Commit.
9. Read the elements changed since `since_version` (this includes the caller's own accepted changes, with their new version) and answer like `pull`, plus `refused` and `ids`.

```json
{"ok": true, "version": 413, "role": "editor", "changes": [...], "presence": [...], "reload": false,
 "refused": [ {"id": "b2...", "code": "locked"} ],
 "ids": { "idea1": "Xk3...", "idea2": "p9Q..." }}
```

### Rules checked on each change

| Rule | Refused with |
|---|---|
| The caller is an editor (or the host). | `role_refused` |
| The element is not locked, unless the change is a `set` whose only field is `locked: false`. Applies to `set`, `delete` and `table`. | `locked` |
| A arrow being created or reattached does not attach to a locked element. | `locked` |
| The change does not touch the text of an element (or the cell of a table) that someone else is editing, with a fresh text lock (section 9). | `text_locked` |
| The element exists and is live (`set`, `table`). | `not_found` |
| The merged element passes the checks of section 6, and the text limits of section 13. | `bad_input` or `too_large` |

- `via: "pana"` is stored and shown. It never changes what a caller may do: rights come only from the caller's role.
- The browser undoes a refused change on screen and shows why, from the code.

### Tombstones and reload

- A tombstone is kept for 24 hours after its delete. Housekeeping then removes it and raises the board's `floor_version` to the highest version it removed.
- A `pull` or `sync` whose `since_version` is below `floor_version` might have missed a delete, so it gets `reload: true` and no changes. The same answer is used for `since_version` 0 and for any reply that would pass about 1.5 MB.
- On `reload: true`, the browser loads the board again through `get_board` pages and keeps its unsent changes on top.
- Undo of a delete still works after the tombstone is gone: the browser and the Pana keep the full element and send it back as a `create`.

### Board versions and the "no change" answer

- One `sync` call that changes something moves the board version by exactly one, whatever the number of changes. All changes of one call land under one version, so everyone sees a Pana's batch appear at once.
- A `pull` with nothing new reads two integers and the presence folder, and answers. That is the common case and must stay cheap.

## 9. Presence and the text lock

### Files

- One file per person per board: `presence/<board_id>/<caller file name>.json` in the data folder.
- The caller file name is the caller id if it has only `A-Za-z0-9_-`, else the caller id in hex. The host is `host`.
- Each file is written only by its own person's calls, with a temporary file and a rename, so a reader never sees half a file and two people never write the same file.
- No lock is needed and the database is never touched for presence.

### What a person sends

`presence` is a JSON string, sent by every `pull` and `sync`. In an event it is still required by the schema; an empty string means "no change to my presence, but I am here".

```json
{"editing": "<element id>" | "<table id>/<row id>:<col id>" | null,
 "via": "pana" | "",
 "note": "added 20 items" | ""}
```

The server adds the rest when it writes the file:

```json
{"caller": "<caller id>", "name": "<display name>", "color": "<tint token>",
 "editing": ..., "editing_since": 1733400000.5, "via": "", "note": "", "seen": 1733400003.2}
```

- `name` comes from `members.display_name` or the `host` row, never from the caller.
- `color` is picked from the nine tints by a stable hash of the caller id, so a person keeps the same colour.
- `note` is kept for 5 seconds after it was last sent, then dropped from the file on the next write.

### What a person gets back

Every file in the board's folder with `seen` in the last 10 seconds, except the caller's own. Older files are skipped, and removed by housekeeping after an hour.

### The text lock

- A person holds the text lock on an element (or one table cell) while their presence says `editing` it and their `seen` is less than 5 seconds old. The browser renews it with every pull while the person types.
- Another person's change to that text is refused as `text_locked`: a `set` of `text`, `label` or `name` on that element, a `set` of that cell, or a `delete` of the element. Moving or resizing is still allowed; the lock covers the text only.
- If a change sets text and position together on a locked element, the whole change is refused. The browser never sends them together; a Pana should not either.
- If two people start editing the same text within the same second, both files say `editing`. The earlier `editing_since` holds the text lock. The other person's GUI sees this on its next pull and stops editing.

## 10. Every call

Inputs that are lists or objects travel as one `string` field holding JSON. Query parameters are declared `string` and converted in the handler. Every event field is required by the schema; an "empty" input is sent as an empty string.

### Queries

| Query | Params | Who | Returns |
|---|---|---|---|
| `pull` | `board_id`, `since_version`, `presence` | viewer | Section 8. |
| `list_boards` | none | anyone | `boards`: the boards the caller belongs to, not in Trash: `id`, `name`, `role`, `updated_at` (the newest element change, else the board's `created_at`), `element_count`. All boards for the host. A guest's row bound to another caller id is left out, and nothing is bound here: binding happens on the first call to the board itself. Also `is_host`, and `host_name` (the host's display name, or null). |
| `get_board` | `board_id`, `cursor` | viewer | A page of live elements (below). |
| `read_board_text` | `board_id` | viewer | The board as plain text, for Panas (below). |
| `list_members` | `board_id` | editor | `members`: the host row first (`host: true`, display name, `editor`, cannot be removed), then members by display name: `email`, `display_name`, `role`, `joined` (whether `caller_id` is bound). Also `me`: the caller's email, or `"host"` for the host. |
| `list_trash` | none | editor | Boards in Trash that the caller is an editor of (all, for the host), with `days_left`. |
| `list_templates` | none | member of any board | Built-in templates (both languages, each with `lang`) and saved templates: `id`, `name`, `builtin`, `element_count`. Refused to a caller who is a member of no board. |
| `get_template` | `template_id` | member of any board | The template's elements, positioned with the top-left of their bounding box at 0, 0. |
| `overview` | none | host only | `schema_version`, board count, element count, database size. Cheap; for Backstage's health check. |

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
- Each line carries the element's id in brackets, so the Pana can act on it.
- If the text would pass about 1.5 MB, it is cut and `truncated: true` is set.

### Events

| Event | Fields | Who | Effect |
|---|---|---|---|
| `sync` | `board_id`, `since_version` (integer), `changes`, `presence` | editor | Section 8. |
| `create_board` | `name` | host only | New empty board. Answers `board` (`id`, `name`, `role`, `updated_at`, `element_count`). |
| `create_board_from_template` | `name`, `template_id`, `lang` | host only | New board with the template's elements, keeping their ids. Built-in templates use `lang` (`en` or `es`). |
| `rename_board` | `board_id`, `name` | editor | |
| `duplicate_board` | `board_id`, `name` | editor | New board with the live elements, same ids, board version 1. No members are copied. A guest who duplicates becomes an editor of the copy, with their display name from the source board. |
| `delete_board` | `board_id` | editor | Sets `deleted_at`. The board goes to Trash. |
| `restore_board` | `board_id` | editor | Clears `deleted_at`. |
| `set_member` | `board_id`, `email`, `display_name`, `role` | editor | Adds or updates a member. Changing the email of a row is a remove plus an add. Re-adding a removed person starts with no `caller_id`. |
| `remove_member` | `board_id`, `email` | editor | Deletes the row and the person's presence file. |
| `set_host_name` | `display_name` | host only | Sets the host's display name. |
| `save_template` | `board_id`, `name`, `element_ids` | editor of `board_id` | Copies the named live elements from the board (an empty list means the whole board), moves them so their bounding box starts at 0, 0, and saves them. Arrows pointing outside the copy become free ends. |
| `delete_template` | `board_id`, `template_id` | editor of `board_id` | Deletes a saved template. Built-in templates cannot be deleted. |
| `housekeeping` | none | host only | Runs housekeeping now (section 14). Called by the weekly routine. |

- Every event answers `{"ok": true, ...}` with what it changed, or an error.
- Board and template names are trimmed and must not be empty.
- "Insert a template onto a board" is `get_template` followed by creates through `sync`, with new ids made by the browser or the Pana, and arrows rewired to them.
- PNG export happens in the browser. It has no call.

### Built-in templates

- Files in `backend/templates/`: `blank.en.json`, `blank.es.json`, `brainstorm.en.json`, `brainstorm.es.json`, `retro.en.json`, `retro.es.json`.
- Each is `{"id": "builtin:<name>", "name": "...", "elements": [...]}` in the element format of section 6, with ids already set.
- They ship with the code. A new release of Pizarra updates them with no migration, and nobody can delete them.
- A test loads every file and checks every element.

## 11. Who is calling, and roles

### The values the platform sets

The server sets these from a signed token on every call. The guest's screen cannot fake them.

| Value | Host's own call | A guest's call |
|---|---|---|
| `TRICK_CALLER_ROLE` | `owner` | `guest` |
| `TRICK_CALLER_ID` | not set | the guest's Pana user id |
| `TRICK_CALLER_EMAIL` | not set | the guest's email |
| `TRICK_CALLER_PERMISSION` | not set | always `edit` today; ignored |

- A missing or unknown `TRICK_CALLER_ROLE` is refused (`no_caller`).
- The handler cannot tell a person's click from their Pana's action. Both arrive the same way. That is fine: a Pana has its person's rights.

### Finding a guest's role on a board

1. Trim and lower-case `TRICK_CALLER_EMAIL`. Find the `members` row for this board and email. None: `not_member`, also when the board does not exist, so a guest cannot learn which board ids exist. The host gets `not_found` for a missing board.
2. If the row has no `caller_id`, bind it now to `TRICK_CALLER_ID` (in a short write transaction). This happens once, on the person's first call to that board.
3. If the row has a `caller_id` and it differs from `TRICK_CALLER_ID`: `identity_mismatch`. An editor fixes this by removing the person and adding them again.
4. The role is the row's `role`.

The host skips all of this: role `editor` on every board.

### Minimum role per call

| Call | Minimum |
|---|---|
| `pull`, `get_board`, `read_board_text` | viewer of the board |
| `list_boards` | anyone (the list is filtered) |
| `list_templates`, `get_template` | member of any board |
| `sync`, `list_members`, `set_member`, `remove_member`, `rename_board`, `duplicate_board`, `delete_board`, `restore_board`, `list_trash`, `save_template`, `delete_template` | editor of the board |
| `create_board`, `create_board_from_template`, `set_host_name`, `overview`, `housekeeping` | host only |

- Nobody can remove the host or give the host a role: `set_member` and `remove_member` refuse the host.
- A board in Trash is refused (`board_in_trash`) by every call except `restore_board` and `list_trash`.

## 12. Errors

Every failure is `{"ok": false, "error": "<code>", "detail": "<English sentence>"}` with exit 0. The GUI shows its own English or Spanish text for each code; a Pana reads the English detail. Details never include stack traces, file paths or other people's data.

| Code | When |
|---|---|
| `no_caller` | The platform gave no caller role. |
| `not_member` | The caller is not a member of this board. |
| `identity_mismatch` | The email matches a member, but a different Pana user is bound to it. |
| `role_refused` | The caller's role does not allow this call or change. |
| `host_only` | Only the host can do this. |
| `board_in_trash` | The board is in Trash. |
| `not_found` | The board, element, member or template does not exist. |
| `locked` | The element is locked. |
| `text_locked` | Someone else is typing in this text. |
| `bad_input` | An input is missing, malformed or not allowed. The detail says which. |
| `too_large` | One value is over its limit (text, name, table size). |
| `limit_reached` | The call would pass a board limit (elements, members, changes per call). |
| `internal` | Anything unexpected. The traceback goes to stderr. |

- In `sync`, refused changes use the same codes, one per change, in `refused`.
- HTTP errors from the platform (400, 410, 413, 500, 504) never reach this format; the GUI handles them separately, as `pizarra-tech.md` says.

## 13. Limits

All in `core/limits.py`, so they can be raised later in one place.

| Limit | Value | Refused with |
|---|---|---|
| Live elements per board | 5,000 | `limit_reached` |
| Text per element (each `text`, `label`, each table cell) | 10,000 characters | `too_large` |
| Table size | 50 rows × 20 columns | `too_large` |
| Changes per `sync` call | 2,000 | `limit_reached` |
| Encoded size of one input field (`changes`, `presence`, `element_ids`, each as the server receives it) | 100 KB | `too_large` |
| Encoded size of one element after a change | 90 KB, so it fits in one call | `too_large` |
| Board, section and template names | 100 characters | `too_large` |
| Display names | 60 characters | `too_large` |
| Members per board | 100 | `limit_reached` |
| Reply size (`pull`, `sync`, a `get_board` page, `read_board_text`) | about 1.5 MB | `reload: true`, next page, or `truncated: true` |

The product targets are 500 elements to open in under 2 seconds and 1,000 to stay smooth. 5,000 is a ceiling, not a target.

## 14. Housekeeping

### What it does

1. Removes boards whose `deleted_at` is more than 15 days old: elements, members, the board row and its presence folder.
2. Removes tombstones more than 24 hours old and raises each board's `floor_version` (section 8).
3. Removes presence files not written for an hour, and presence folders of boards that no longer exist.
4. Keeps the last 3 pre-migration copies and removes older ones.

### When it runs

- **Inside normal calls.** Any call handled by `app.py` reads `meta.last_housekeeping`. If it is more than an hour old, the call claims the run by setting it to now in a short `BEGIN IMMEDIATE` transaction (only one caller wins), answers its own request first in memory, then cleans with a budget of about 2 seconds, then prints its answer. Work left over waits for the next run. `pull` and `sync` never do housekeeping.
- **A weekly routine** on the host's Pana calls the `housekeeping` event, so a Pizarra nobody opens still cleans up. Each run wakes the Pana and costs a little in tokens, which is why it is weekly. The skill doc tells the host's Pana how to set it up.
- Removing a big board is done in chunks of rows, so one run never holds the write lock for long.

## 15. Tests

The approach follows the testing guide in `github.com/juanelojga/pana-system-design` (`docs/testing.md`, 5 Dec 2026) and its worked example, `examples/com.example.notes`. Only what is on the host: Python `unittest`, Node `node --test`, `agent-browser`. Nothing that needs `pip` or `npm install`.

### Layout

```
tests/
  run.sh                          unit + integration; "e2e" for browser tests
  backend/test_changes.py         unit: create, set, cells, table ops, delete, retries
  backend/test_rules.py           unit: roles, locks, text lock, limits, identity binding
  backend/test_sync.py            unit: board versions, floor, reload, paging, presence
  backend/test_place.py           unit: Pana defaults, refs, grid placement
  backend/test_templates.py       unit: every built-in template file is valid
  backend/test_migrations.py      unit: each migration from a fixture database of every earlier schema version
  backend/test_handlers.py        integration: every call through scripts/run.sh, as the server runs it
  backend/fixtures/               small databases of earlier schema versions
  load.py                         the load gate (below)
```

Tests stay out of `gui/`, because everything under `gui/` is served and scanned by the link check.

### What they check

- **Unit tests** load `backend/app.py` and `backend/hot.py` by path, point `TRICK_APP_SUPPORT` at a temporary folder, create the schema with the real `install.sh`, and call `main()` as the server would, with stdout captured and parsed as JSON. Payloads are built with `json.dumps`, as the server does, including quotes, new lines and Spanish characters. The clock is patched through one helper.
- **Every rule has a test**: each row of the rules table in section 8, each error code, each limit, as host and as a guest (`TRICK_CALLER_ROLE=guest` with an id and email).
- **Retries**: every kind of change sent twice gives the same board and the same board version.
- **Two people at once**: interleaved changes to different fields, different cells, and table row inserts at the same spot all survive.
- **Integration tests** run each handler with `bash scripts/run.sh` and `TRICK_*` variables, with a 30-second timeout, and check exit 0 and one JSON document on stdout. `install.sh` runs twice. The manifest is checked the way the validator and installer check it: `id`, `name`, `version`; `id` equals the folder name; handlers and scripts are executable; schema types are allowed; every query parameter is `string`; every call in section 10 is declared.
- **Defaults in step**: the default sizes in `core/limits.py` match the GUI's copy.
- **Health**: `overview` answers 200 on a fresh install, for Backstage's check.

### The load gate

`tests/load.py` fakes about 20 people on one board against a side-by-side `<trick id>.beta` install on the host (its own empty data folder; never the live trick). Each fake person pulls once a second with presence; a few of them send `sync` calls with small changes; one sends a Pana-sized batch of 200 creates every minute, split into calls under 100 KB. It runs for 5 minutes and reports the median and 95th percentile time of `pull` and `sync`, errors, and the host's CPU use.

Proposed pass mark, to confirm on the first run: 95th percentile under 250 ms for `pull` and under 500 ms for `sync`, no errors, and the trick's handlers using under half of the host's CPU. If it fails, section 16 applies.

### Running them

```bash
bash tests/run.sh
```

- It runs locally and in GitHub Actions for every pull request, and Pana runs it on the host against `.beta` for the steps that need a host check (`pizarra-plan.md`, section 3). Each build step's "Done when" includes it passing.
- **GitHub Actions** in the trick's repo runs the same command on every pull request, with Python 3.12 and Node 22 to match the host, so Juan sees a failure before merging. Backstage does not read GitHub checks; this is for Juan, not for Backstage.
- The load gate runs by hand, on the host, in the first test steps and after any change to `hot.py` or `core/`.

## 16. If the lean Python start is too slow

If the load gate fails with the lean Python start, `pull` and `sync` move to a static Go binary, `bin/pizarra-sync`, built for `x86_64` Linux with `CGO_ENABLED=0` and a pure-Go SQLite driver.

- **Same contract.** It reads the same environment variables, opens the same `pizarra.db` with the same settings, reads and writes the same presence files, applies the same rules, and prints the same JSON. Sections 6 to 9, 11 and 12 are its specification.
- **Same tests.** The integration tests call `scripts/run.sh`, so they run unchanged against the binary. They are the proof that the two behave the same.
- **Only `run.sh` changes**: `pull|sync) exec "$DIR/bin/pizarra-sync" "$NAME" ;;`.
- **Built outside the host**, by a GitHub Actions job in the trick's repo or on Juan's computer, and committed with the executable bit. Pana cannot rebuild it. Each build step that changes it says how it was built.
- Everything else stays in Python.

## 17. Phase 2 hooks

Kept in mind so the MVP does not block them. None of this is built in the MVP.

- **Backup.** A daily snapshot with SQLite's online backup API during housekeeping, and a host-only download of the database. Moved out of the MVP on 5 Dec 2026.
- **New element types and fields** (freehand, stamps, images, rotation, groups, pages) need no schema change: `data` is JSON and changes are per field. Each new type adds its checks to `core/model.py` and a row to section 6.
- **Section membership, hide and reveal** add a `section_id` field and a `hidden` flag. Hidden contents are left out of `pull` for people who may not see them, so `pull` gets a per-caller filter.
- **Cursors and following** add fields to the presence file. The per-person file keeps this cheap.
- **Comments** need their own tables and a write path that viewers may use, separate from `sync`.
- **Version history** copies a board's live elements on a schedule into a new table.
- **One list of own and shared boards** extends `list_boards` with calls through Pana's local share route, with a short timeout per host. Needs a test first.

## 18. Risks and open points

- **No backup in the MVP.** Board data lives only in the host's data folder. Backstage backs it up before each release switch, and Pizarra copies the database before each migration, but nothing protects against a lost host or a bad delete from Trash after 15 days. Backup is planned for Phase 2.
- **The load gate.** If neither the lean Python start nor the binary passes, polling slows for everyone.
- **The data-changed signal.** Whether it reaches a guest's frame is **unknown**. The once-a-second poll does not depend on it.
- **Clocks.** Presence freshness, the text lock and housekeeping use the host's clock only, never the browser's, so people's clocks do not matter.
- **Any editor can delete a board.** Trash keeps it 15 days. Data in Trash still uses the host's disk.
- **Host offline** means its boards are offline.
- **Pana costs.** The weekly housekeeping routine wakes the host's Pana once a week. Whether a guest's events also wake it is **unknown**.
- **The pass mark of the load gate** (section 15) is proposed, not agreed. Confirm it on the first run.

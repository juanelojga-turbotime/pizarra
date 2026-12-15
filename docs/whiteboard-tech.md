# Whiteboard: technical design for the MVP

Status: draft for Juan, 4 Dec 2026. No code yet. Updated the same evening for the smaller MVP agreed after the planning meeting with Ramírez's side. Updated 5 Dec 2026 with the trick platform facts from the pana-system-design repo (manifest, handlers, SDK, host, frame), and again the same day to match the backend design. Updated 7 Dec 2026 to match the frontend design, and again the same day for the FigJam design review: the selection lock, the admin and owner roles, voting, and no templates in the MVP. Updated 10 Dec 2026 for 0.15.5 (#135): people colours, each person's saved language and Portuguese, and voting rounds that close by themselves. People, access and roles redesigned the same day, replacing the issue #163 design that was written in earlier that day and never built (sections 4, 6 and 7): Host, Admins and Collaborators, Groups that give access to the boards that pick them, no Group managers, no access requests, no handover.

This file says how the MVP is built. What the MVP does is in `whiteboard-product.md`, section 6. If the two disagree about behaviour, the product document wins. The order of the build steps is in `whiteboard-plan.md`. There are no build prompts: Claude Code writes the code directly (decided 7 Dec 2026).

The back end is designed in full in `whiteboard-backend.md`: handlers, database, the change format, every call, errors, limits, housekeeping and tests. The front end is designed in full in `whiteboard-frontend.md`: modules, drawing, editing, the sync loop, undo, screens, strings and tests. This file keeps the overview; the three must agree.

It covers the MVP only. Section 11 lists what Phase 2 will add, so the MVP does not block it. Section 12 says how the code is developed and versioned with Backstage and GitHub.

Platform facts come from `pana-platform.md`. Anything marked **unknown** there is marked the same here.

## 1. Build rules

Every build step follows these.

- Start from the Pana trick starter. Plain HTML, vanilla JS modules, the trick SDK. No framework and no build step.
- Import the SDK inline in `gui/index.html` from `{{CP_BASE_URL}}/sdk/trick.v3.js`. Never copy the SDK into the trick. `app.js` exports `start(trick)`.
- The board is drawn with Canvas 2D. Draw only what is on screen.
- Every control outside the canvas is a Pana design system component, used with its documented markup. No local restyling. See section 3.
- Every colour, space, radius, font size, shadow and motion value comes from a `--pana-*` token. No raw hex values, on the canvas or off it.
- Icons are Hugeicons only.
- Light and dark themes both work. Every state of every control is designed.
- The Pana app owns the frame. The trick shows no title heading, no back button, no close button and no chat box. The way back to the board list inside the trick is "All boards" in the board menu (issue #45, 8 Dec 2026).
- All interface strings live in the `en` and `es` string files. Nothing is hard-coded.
- Back end: Python standard library with SQLite (no packages: the host has no `pip`). `pull` and `sync` use a lean Python start; a static binary replaces them only if the load gate fails (section 5). The platform always runs a handler with `bash`, so every query and event points to one bash wrapper that starts the right program.
- Every handler prints JSON and exits 0. A failure is `{"ok": false, "error": "<code>", "detail": "..."}`, never a non-zero exit, so the screen can show it. The screen shows its own English or Spanish text for each code; the codes are in `whiteboard-backend.md`, section 12. Details go to stderr, which only the server log sees.
- No third-party scripts in the GUI, and no CDN. The trick's frame has no sandbox and no CSP, so any script there could read the person's token. Text from the board is drawn or set as text, never as HTML.
- Every call reads who is calling from the platform (section 6) and refuses what that person's role does not allow.
- Every input field stays under about 100 KB encoded, because each one travels in its own environment variable (`whiteboard-backend.md`, section 2). Every reply stays under about 1.5 MB. Every handler finishes well inside 30 seconds.
- The browser applies the person's own change at once and sends it in the background. It never waits for the server to draw it.
- Each finished change is saved as a new release through Backstage: it opens a branch and a pull request on the private GitHub repo, and Juan merges it. Section 12 has the full loop.
- Excalidraw and FigJam are behaviour references only. Never copy their code, assets or styles.

## 2. Parts of the trick

A trick is a folder:

| Part | What Whiteboard puts there |
|---|---|
| Manifest | `id`, `name` "Whiteboard", `version`, `icon` (`hugeicons:<name>`), every query and event from section 7 with its field types, and `links` declaring the `board` URL parameter. The platform's check fails if the GUI reads a parameter that is not declared. |
| Skill doc | How a Pana uses Whiteboard from chat, its own or a Collaborator's. See section 9. |
| Install and uninstall scripts | Install creates the data folder and the SQLite database, runs migrations and sets the scripts as executable. Backstage runs it again on every update, so running it twice must change nothing. Uninstall leaves the data folder alone unless asked; the platform's sample uninstall deletes it, Whiteboard's does not. |
| `gui/` | The screens: static HTML, JS modules, CSS, the string files, and `gui/design/` with the design system files. |
| Handlers | One bash wrapper, `scripts/run.sh`, named as the handler of every query and event. It starts `backend/app.py` (one Python dispatcher with a function per call) or, for `pull` and `sync`, `backend/hot.py` with a lean Python start. |
| Data folder | `whiteboard.db` (SQLite, WAL mode) and `presence/<board_id>/<caller>.json`, one file per person. Not versioned by Backstage. |

The GUI runs in an iframe in Pana's panel and talks to the handlers through the trick SDK. `Trick({ id })` gives `query(name, params)`, `sendEvent(name, payload)` and `notify(msg)`, nothing else. A query is a GET with its parameters in the URL; an event is a POST with a JSON body. A failed request throws; a handler's `{"ok": false}` does not, so `api.js` checks both. Details are in `pana-platform.md`, section 2, "Build details".

### GUI modules

The full file list and the rules for each module are in `whiteboard-frontend.md`, section 3. In short:

- `app.js`: boot, language (the person's saved one, section 8), theme, routing between the board list and a board. Reads `?board=<id>` on boot, treats it as untrusted, and looks the id up. Opening a board is a `history.pushState`, so Pana shows its Back button; going back in code uses `navigation.back()`, never `history.back()`.
- `api.js`: one wrapper per query and event. Turns both a thrown error and `{"ok": false}` into one error. Handles "refused", "host offline" (504 or no answer) and "share ended" (410; the SDK tells Pana, which closes the trick).
- `store.js`: the board's elements in memory, by id, with their board versions. Holds my unsent changes and applies them on top of what the server sends.
- `sync.js`: the polling loop (`pull`), sending changes (`sync`), and the retry of unsent changes.
- `canvas/`: renderer, camera (pan and zoom), hit testing, one file per element type.
- `tools/`: one file per tool (select, hand, sticky, text, shape, arrow, section, table).
- `history.js`: undo and redo of my own changes.
- `ui/`: toolbar, options popover, context menu, members, trash, voting, export, board list, and the People dialog with its Groups step (the Host only, since step 17).
- `phone.js`: the read-only phone view.
- `png.js`: PNG export, and the board card thumbnail drawn with the same scene code.
- `thumbs.js`: the board card thumbnails in the list: the cache by board id and `thumb_version`, loading in batches of 20, and "Refresh thumbnail" (issue #117).
- `thumbdraw.js`: draws and encodes a thumbnail at once. A browser that changed a board sends one when the person leaves it or after 15 seconds idle (2 minutes before spec #171), if the Board version moved past the stored picture's; never a Viewer, a phone, or for Pana's changes from chat (issue #118). Since spec #171 the board list also heals up to 3 out-of-date Thumbnails when someone who can edit opens it on a computer, drawn at 480×270, or 320×180 for a busy board (issues #173 and #175).
- `colors.js`: the ten people colours (section 5), the same list as the back end's.
- `strings/en.js`, `strings/es.js`, `strings/pt.js`.

## 3. Design system

- The design system is the Design System trick, id `com.turbo.paco-template`. Its `DESIGN.md` is the rule book and each component's README is its spec.
- A trick carries only the components it uses, in `gui/design/` (`pana.css`, `pana.js`, `fonts/`, `source.json`), the files `studio design` writes. Never edit `gui/design/` by hand.
- `studio` is not available outside Pana, so `dev/vendor_design.py` builds the same files from one tagged release of `ultr4nerd/pana-design-system` (v0.1.0 today): tokens, fonts, reset and base, then each component used and the ones it imports, into `pana.css`; `pana-base.js` and the components' scripts into `pana.js`; the fonts; and `source.json` with the tag, commit, component list and a hash of every file. A test checks the files against `source.json`. They are real files, because Backstage does not follow git submodules.
- A step that needs another component adds it to the list in `dev/vendor_design.py` and runs it again.
- Components the MVP needs: Button, ButtonGroup, IconButton, ToggleButton, ToggleButtonGroup, SegmentedControl, Dropdown, ContextMenu, Switch, TextInput, NumberInput, Selector, RadioList, Avatar, AvatarGroup, Badge, Card, List, Icon, AlertDialog, Dialog, BottomSheet, Popover, Tooltip, InfoTip, Toast, Banner, EmptyState, Skeleton, Spinner.
- Which component goes where is in `whiteboard-product.md`, section 5.
- Dialog on wide screens, BottomSheet on narrow ones. AlertDialog for destructive confirmations. ContextMenu always has a matching Dropdown.

### The canvas is the one custom part

The design system has no canvas component, so the board is built new, from tokens.

- On boot, and whenever the theme changes, read the needed `--pana-*` tokens with `getComputedStyle` into a plain object. The renderer uses only that object.
- The sticky, shape and section palette is a fixed list of `--pana-tint-*` token names, not colour values. Elements store the token name, so a board looks right in both themes.
- Shadows come from the Elevation tokens, hover and press motion from the Motion tokens, the dot grid from the border tokens.
- Canvas text uses the design system's font families and sizes from the Type tokens.

## 4. Data model

SQLite in the data folder. Created on install, with numbered migrations.

```
meta(key, value)
host(display_name)                      -- the Host's display name
boards(id, name, created_at, version, floor_version, element_count, deleted_at, owner_email, owner_id, group_id,
       group_role)
    group_id: null for No group; group_role: always editor since migration 011 (column from migration 010)
people(email, caller_id, display_name, manager, source, added_at, seen_at, id, manager_requested_at,
       access_requested_at, access_note, admin)
    source: visit | circle
groups(id, name, created_at)
group_people(group_id, person_id, manager)   -- manager no longer read from 0.16.0
members(board_id, email, caller_id, display_name, role, person_id)
    role: editor | viewer
elements(board_id, id, type, data, z, version, updated_by, via, updated_at, deleted)
templates(id, name, data, created_by, created_at)      -- from 001, unused in the MVP
vote_rounds(id, board_id, prompt, votes_each, started_by, started_at, ended_at, cleared, ends_at, all_voted_at, end_reason)
votes(round_id, voter, element_id, count)
thumbnails(board_id, image, type, board_version, saved_at)   -- one picture per board (issue #117)
languages(person_id, lang, set_at)      -- each person's screen language (migration 009, #135)
    lang: en | es | pt; person_id is people.id, or 'admin' for the Host
```

- `boards.version` is a counter. Each `sync` call that changes something takes the next number, shared by all its changes.
- There are no templates in the MVP. The `templates` table from migration 001 stays, unused, because migrations never drop tables.
- The exact tables, settings and migrations are in `whiteboard-backend.md`, sections 4 and 5.
- `boards.deleted_at` is set when a board goes to Trash. A board in Trash is refused by every call except `restore_board` and `list_trash`. Boards whose `deleted_at` is older than 15 days are deleted for good, rows and all, by housekeeping: inside a normal call at most once an hour, or by the weekly routine (`whiteboard-backend.md`, section 14). Once a board is past its 15 days, `restore_board` refuses it, so a board being deleted cannot come back half deleted.
- **`people` is People** (migration 002). Each row is one person Whiteboard knows on the Host's Pana, with a Whiteboard **person id** (`id`, migration 003). A person is their Pana user: `caller_id` (`TRICK_CALLER_ID`) is filled on their first call, and from then on the person is found by it alone. The email is only a hidden key for that first call: a Circle entry and a Pana share carry an email and no Pana user id (`pana-platform.md`, section 3), so a row picked from the Circle is matched by email once, then bound. A Collaborator's first call adds their row if there is none (`source: visit`). Picking someone from the Host's Circle, for a board or a Group, adds a row (`source: circle`). Decided by Juan, 7 Dec 2026 (issue #14). `admin` is 1 for a person the Host marked as Admin, else 0 (migration 007). `people.manager`, `manager_requested_at`, `access_requested_at` and `access_note` are no longer read from 0.16.0; they stay because migrations only add.
- **Groups** (migration 006, redefined by migration 010 in 0.16.0). `groups` holds each Group: id, a name unique ignoring case, created_at. `group_people` holds who is in which Group, one row per person and Group; its `manager` column is no longer read. `boards.group_id` is the Group a board belongs to, or null for "No group"; `boards.group_role` (migration 010) is the Role the board gives its Group; since migration 011 (11 Dec 2026) it is always `editor`, and the column and its CHECK stay only so a rollback to 0.16.x still reads it. The link is live: being in the Group is checked on every call. Migration 010 sets `group_id` to null on every existing board (the one migration that changes data instead of only adding), so nobody gains access they did not have (in 0.15.x a Group gave no access by itself), and leaves Groups and their people as they are. The repair step in `install.sh` that put boards with a null `group_id` into "Pana team" is removed in the same Release. A Group can be deleted at any time; its boards get `group_id` null.
- `members` points at people by `person_id`, and a person must be in `people` before they can be added to a board. Every call between the screen and the handlers names a person by person id, or by an opaque Circle key; only `add_person` carries an email. Owners pick people by name; nobody types an email, and only the Host's People dialog shows one. `members.email` and `boards.owner_email` are kept in step with the person ids so the release before can still read the data; `members.caller_id` and `members.display_name` are no longer used. The columns stay because migrations only add.
- **The Host** is on every board but is not stored as a row in `people` or `members`. Any call with `TRICK_CALLER_ROLE=owner` is the Host (the platform's `owner` is the person who hosts Whiteboard, not a board's Owner). The Host cannot be removed. Their calls carry no id or email, so their display name is kept in the one-row `host` table, typed once, and their caller id in presence and `updated_by` is the fixed value `admin`.
- **Admins** are people rows with `admin = 1`. On every call they can do everything an Owner can on every board; nothing more. They keep their own person id, name and caller id; boards they create are theirs (`owner_id` is their person id).
- **A board's Owner** is `boards.owner_id`, the person id of the person who created it; null means the Host. It changes only in `remove_person`, which sets it to null. `members.role` keeps its two values, `editor` and `viewer`; the Owner's own `members` row, if there is one, is ignored.
- **Thumbnails** (migration 008, issue #117). One small picture per board (WebP or JPEG, at most 32 KB), drawn in a browser and stored with the Board version it shows. Trash keeps it; the final delete removes it (`ON DELETE CASCADE`). A rollback to 0.15.x ignores the table.
- **Languages** (migration 009, #135, 9 Dec 2026). One row per person who has a saved screen language. A person's Pana sets it with `set_language`; with no row, the screen follows the browser. `remove_person` deletes the row. A rollback to 0.15.4 or earlier ignores the table.
- **Votes** are stored with their voter, so votes left can be counted, but no call returns who voted for what. A board keeps its running round and its last 50 ended rounds as past votes (#216, 15 Dec 2026; before, only the last round); at most one ended round is on the board (not `cleared`), and `show_vote_results` picks which. `end_reason` says how a round ended (`person`, `time`, `all_voted`; migration 013). A round ends by itself at `ends_at` (its time limit), or 10 seconds after `all_voted_at`, when everyone on the board had used all their votes (migration 009, 0.15.5); nothing is written when it ends that way.
- `elements.version` is the board version at which the element last changed.
- `elements.deleted` is a flag, not a row delete, so a deletion can travel through `sync`. These tombstones are removed after 24 hours; `boards.floor_version` then rises, and a client further behind is told to reload.
- `elements.z` is a fractional index, so two people inserting between the same neighbours do not collide.
- `elements.updated_by` is the caller id; `via` is `pana` when the change came from a Pana that said so, else empty.
- `people.display_name` is the Circle name. When a Collaborator's row is made or bound without a name, the first call fills it from the host's Circle by email, else from the email's local part, title-cased ("camila.rojas" is "Camila Rojas"), at most 60 characters; a name already there is never replaced, and a failing Circle never fails the call (issue #65, 9 Dec 2026). Pana gives no names on a call (confirmed), so it is the only name.
- Presence is not in SQLite. Each person has their own file, `presence/<board_id>/<caller>.json`, written only by that person's calls with a temp file and a rename. So two calls at the same moment never overwrite each other's presence.

### Element data

Common fields: `id`, `type`, `x`, `y`, `w`, `h`, `z`, `locked`, `author`, `author_via`.

| Type | Extra fields |
|---|---|
| `sticky` | `color` (token name), `wide` (boolean), `text`, `show_author` |
| `rect`, `ellipse`, `diamond` | `fill` (token name or `none`), `text` |
| `text` | `text`, `size` (small, medium, large), `fixed_width` |
| `table` | `row_ids`, `col_ids` (ordered lists of stable ids), `col_widths` (by column id), `cells` (a map from `"<row id>:<col id>"` to text) |
| `arrow` | `from_id`, `to_id`, `from_anchor`, `to_anchor` (a side, or null for the side facing the other end), `from_point`, `to_point` (for a free end), `style` (straight, elbow), `label` (a text). Its `x`, `y`, `w`, `h` are only the box around it when last written; it is drawn from its ends. |
| `section` | `name`, `color` |

- `text` is a string plus a list of marks: bold ranges, bullet lines, numbered lines, and links with their address. Each bullet or numbered line also has a `level` from 1 to 3. The browser works out the counting (1, a, i) from the level; it is not stored.
- There is no `section_id`. A section does not own its contents. When a section is dragged, the browser finds the elements whose centre is inside the frame at that moment and sends their new positions in the same `sync` call.
- Rows and columns have stable ids, so a retried insert or delete of a row lands once.

## 5. Sync and presence

### One handler, two calls

The same handler serves two calls:

- `pull(board_id, since_version, presence)` is a query. An open board calls it about once a second when it has nothing to send.
- `sync(board_id, since_version, changes, presence)` is an event. A board calls it only when it has changes to send.

Why two: after every successful event, the platform tells every open copy of the trick that data changed (`mano-trick-data-changed`). If the once-a-second poll were an event, each open board would set off that signal every second. With the split, the signal means real changes only, and an open board uses it as a hint to `pull` at once instead of waiting for the next tick. Whether the signal reaches a Collaborator's frame is **unknown**, so the 1-second poll stays. `pull` still writes presence, so it is a query that writes a little. The platform does not forbid this, and it means presence alone never sets off the signal.

Both do the same steps (`pull` skips step 2):

1. Read the caller from the platform (section 6) and find their role on the board. Refuse if they are not a member or the board is in Trash.
2. Write the caller's presence file, and read everyone's presence files seen in the last 10 seconds. This comes before the changes, so the selection lock sees who holds what.
3. Apply `changes` in one transaction. Refuse a change the role does not allow. Stamp accepted changes with the next board version.
4. Return the elements changed since `since_version`, the board version, the caller's role, everyone else's presence, the caller's own id and holds (`me`, `holding`), the board's vote round if any, and which of the caller's changes were refused. If the caller is too far behind, or the reply would be too big, return `reload: true` instead. The order of these checks is in `whiteboard-backend.md`, section 8.

If nothing changed and the caller sends no changes, return "no change" straight away, using only the board version.

### Rules inside sync

- **The selection lock comes first.** Presence carries `holding`: the ids of what the person has selected. A change from anyone else to a held element is refused as `held` while the hold is fresh, 5 seconds after its last renewal. Selecting anything in a table holds the whole table. If two people hold the same element, the earlier one keeps it, and on a tie the lower caller id. Replies carry each hold's first time, so every browser comes to the same answer. A Pana's `sync` holds the elements it changed for those 5 seconds, so others see "<person>'s Pana" on them.
- **Last write wins per field, as a backstop.** A change carries only the fields it changes, and the server merges them into the stored element. It decides only the rare case the selection lock does not catch.
- **Tables.** Cells are merged per cell; rows and columns are added, deleted and moved by list operations on the server. Both stay because they are safe to repeat, though only one person works on a table at a time.
- **Safe to repeat.** Every change gives the same result if it arrives twice, so a retry needs no batch id.
- **Panas may leave fields out.** A Pana's create may leave out id, z, size and position; the server fills them in and places new elements in a grid, inside a named section or beside the content. A `set` can move an existing element into a section's grid the same way. The change format is in `whiteboard-backend.md`, section 7.
- **Viewers** send presence through `pull` only. Any element change from a viewer is refused.
- **Locks.** A change to an element whose `locked` is true is refused, unless the change only sets `locked` to false. Editors, the Owner, Admins and the Host may lock and unlock. A locked element can still be selected, and still get votes.
- **The `via` field.** A change may carry `via: "pana"`. It is stored and shown, never trusted for rights: rights always come from the caller's role.
- **Refused changes** come back by id, so the browser can undo them on screen and show why.

### Field types

The manifest has only `string`, `integer`, `number` and `boolean` fields, with no list or object type. So `changes` and `presence` each travel as one `string` field that holds JSON, and the handler parses and checks them itself. Query parameters always arrive as strings, so `pull` declares `board_id`, `since_version` and `presence` as `string` and the handler converts them. The JSON inside a string is escaped, which makes it larger, so the 100 KB limit per field is checked on the encoded size.

### Polling

| Situation | Interval |
|---|---|
| Normal | 1 second, and at once when Pana says the trick's data changed |
| Tab hidden | 3 to 5 seconds |
| Host not reachable | Back off to 5 seconds, show the Banner, keep unsent changes in memory and send them when the host answers |

### Presence file contents

One file per person, written only by that person's calls: caller id, display name, colour, `holding` (each held id with when it was first held), last seen, and since 0.15.5 what the colour hashes, when the visit started and whether the person is on the phone view. The colour is one of ten people colours, not the nine content tints. It comes from the person's email, so it is the same on every board and screen; on one board a person whose colour is taken gets the next free one and keeps it for the visit (`whiteboard-backend.md`, section 9). Past ten people, colours repeat. When the change came from a Pana: `via: "pana"` and a short note such as "added 20 items", kept for a few seconds. No cursor positions in the MVP.

### Your own changes first

- A new or changed element is drawn at once from `store.js` and queued for the next `sync`. A `sync` goes out as soon as changes are queued (batched over a few tens of milliseconds), not on the next poll tick.
- If `sync` fails, the change stays drawn with a small "Not saved, retrying" mark and is retried with back-off. It is never dropped without a message.
- When the server's copy of an element arrives, it replaces the local one unless a newer local change for it is still queued.

### The fast handler

`pull` is called about once a second by every open board. Python costs 30 to 50 ms just to start. With 20 people that is up to one CPU second every second, half of the 2 vCPU host, before any work. So `pull` and `sync` must start as fast as possible.

What the host offers (checked on staging, 5 Dec 2026): `bash`, `python3` 3.12, Node 22, `jq` and the `sqlite3` command. There is no compiler: no `cargo`, `go` or `gcc`. Every handler starts through `bash` anyway.

- **Plan (decided 5 Dec 2026): a lean Python start.** `pull` and `sync` run in `backend/hot.py`, started with `python3 -I -S`, importing only `os`, `sys`, `json`, `sqlite3`, `time` and Whiteboard's own small modules. This keeps everything buildable by Pana.
- **Fallback: a static Go binary** for `x86_64` Linux (`CGO_ENABLED=0`, with a pure-Go SQLite driver), saved as `bin/whiteboard-sync`, only if the lean start fails the load gate (section 10). It follows the same contract and passes the same integration tests. It cannot be built on the host: it is built by a GitHub Actions job in the trick's repo or on Juan's computer, and committed.
- Details: `whiteboard-backend.md`, sections 3 and 16.

### Undo

Kept in the browser, per person: for each of that person's own actions, the elements it touched as they were before and after. The inverse is worked out from those when undo runs. Undo sends the inverse through `sync` like any other change. Undo puts a field back only if it still holds the value this person set; a field someone else changed since is skipped, with a Toast (`whiteboard-frontend.md`, section 12). A Pana's changes do not pass through the browser, so they are not in it. A Pana undoes its own last change from chat: it keeps the ids and the earlier values of what it changed in that conversation and sends the inverse through `sync` (skill doc).

### New items glow

Elements whose `via` is `pana` and that arrive in a batch get a soft glow that fades over about 2 seconds, drawn with the Motion tokens. Nothing is stored for it.

## 6. Who is calling, and roles

The people and access model was redesigned on 10 Dec 2026 (`whiteboard-product.md`, section 3; step 17 in the plan, 0.16.0). It has two levels: the whole trick (Host, Admins, Collaborators) and each board (Owner, Editor, Viewer). Group managers, access requests and handing a board over are gone.

### Who is calling

The platform sets these values on every call, from a signed token checked by the server (`pana-platform.md`, "Who is calling"):

| Value | The Host's own call | A Collaborator's call |
|---|---|---|
| `TRICK_CALLER_ROLE` | `owner` | `guest` |
| `TRICK_CALLER_ID` | not set | the Collaborator's Pana user id |
| `TRICK_CALLER_EMAIL` | not set | the Collaborator's email |
| `TRICK_CALLER_PERMISSION` | not set | always `edit` today |

- The platform's `owner` is Whiteboard's **Host**: the person who hosts Whiteboard on their Pana. The Host is on every board with every right, and cannot be removed or given a role. A board's **Owner** is a different thing, kept by Whiteboard (section 4).
- A Collaborator is found in `people` by `caller_id`. Only on their first call, when no row has their `caller_id` yet, does the email count: it binds a row someone picked from the Circle, or a new row is added. If that email's row is already bound to another Pana user, the call is refused (`identity_mismatch`). A Collaborator whose `people.admin` is 1 is an **Admin** on that call (`mark_admin` in `core/caller.py`, on every call, the hot path included); unmarking takes effect on their next call. `TRICK_CALLER_PERMISSION` is ignored, because Pana shares are always "edit".
- The handler cannot tell a person's click from their Pana's action. Both arrive the same way. This is fine: a Pana has its person's rights. The one place it matters is voting: Panas do not vote, which is enforced only when the Pana labels itself with `via: "pana"`, and by the skill doc.
- If `TRICK_CALLER_ROLE` is missing, the call is refused.

### A caller's Role on a board

Worked out on every call, first match wins:

1. The Host: `host`.
2. An Admin: `admin`.
3. The person whose id is `boards.owner_id`: `owner` (null `owner_id` means the Host owns the board).
4. A `members` row for the person: its `role`, `editor` or `viewer`. A person's own row decides over the board's Group, up or down.
5. The person is in the board's Group (`group_people` for `boards.group_id`): `boards.group_role`, which is always `editor` (11 Dec 2026, Juan decided).
6. Otherwise no access: `not_member`, also when the board does not exist, so a Collaborator cannot learn which board ids exist. The Host and Admins get `not_found` for a missing board.

Roles rank viewer < editor < owner < admin = host. An `owner` check passes for the Owner, Admins and the Host.

### Roles per call

The full rights table is in `whiteboard-product.md`, section 3.

| Call | Who |
|---|---|
| `pull`, `get_board`, `read_board_text`, `list_members`, `vote`, `list_votes`, `update_timer` | viewer |
| `list_boards`, `list_people`, `list_groups`, `create_board`, `set_my_name`, `get_language`, `set_language`, `get_thumbnails`, `list_trash` | anyone who can reach the trick (`get_thumbnails` and `list_trash` answer only boards the caller may see or restore; the language is the caller's own) |
| `sync` element changes, `start_vote`, `clear_vote_results`, `show_vote_results`, `save_thumbnail` | editor |
| `end_vote` | the round's starter; owner only while the starter is not on the board (#210) |
| `set_member`, `add_circle_member`, `remove_member`, `set_board_group`, `rename_board`, `duplicate_board`, `delete_board`, `restore_board` | owner |
| `add_person`, `set_person`, `set_admin`, `remove_person`, `read_circle`, `set_admin_name`, `create_group`, `rename_group`, `delete_group`, `add_group_person`, `remove_group_person`, `overview`, `housekeeping` | the Host only |
| `set_owner`, `set_group_manager`, `request_access`, `dismiss_access_request`, `request_manager`, `dismiss_manager_request` | removed in 0.16.0; an old tab gets `unknown_call` and reloads |

- Anyone who can reach the trick is someone the Host shared Whiteboard with in Pana; the platform refuses everyone else. Whiteboard cannot share itself: a trick cannot start or revoke a share (`pana-platform.md`, section 3).
- Every Collaborator creates boards and becomes their Owner. Ownership never moves, except that `remove_person` makes the Host the Owner of the person's boards (`owner_id` becomes null).
- `list_boards` returns the boards the caller owns, the boards with a `members` row for them, and the boards of the Groups they are in; every board for the Host and Admins.
- A board's Group: any Collaborator can put a board they own in any Group (`create_board`, `set_board_group`). `remove_group_person` takes away only the access that came through the Group. `delete_group` sets `group_id` to null on its boards, Trash included.
- Host-only calls refuse everyone else with `host_only` (it replaces `admin_only`).
- Nobody can remove the Host or give them a role. Only the Host marks and unmarks Admins. The Owner cannot be removed from their board and always has edit.
- PNG export happens in the browser. The button is shown to everyone who can edit. Because a viewer can already see the board, this is a rule of the interface, not a security boundary.

## 7. Queries and events

| Call | Inputs | Returns |
|---|---|---|
| `pull` (query) | board_id, since_version, presence | changes, version, role, presence, me, holding, my_color, pana_names, vote, reload |
| `sync` (event) | board_id, since_version, changes, presence | as `pull`, plus refused and ids |
| `list_boards` | none | boards the caller may see (section 6), with role, `via` (how the caller reaches it: `owner`, `row`, `group`, or `all` for the Host and Admins through their mark), the board's Group (id, name, Role, or null), its Members for the card (issue #115), `element_count`, `thumb_version`, the Board version of its thumbnail or null (issue #117), and `board_version`, the board's own (spec #171, so the list can tell an out-of-date Thumbnail); how many of the caller's boards are in Trash; `is_host` and `is_admin` (true for the Host too); every Group (id, name), for the filter and the New board picker; `admin_name`, the Host's name |
| `get_board` | board_id, cursor | a page of elements, plus the caller's role; repeated until done so each reply stays under about 1.5 MB |
| `create_board` | name, group_id | board, with its Group or null; the caller owns it; an empty `group_id` is "No group"; any Group may be picked |
| `rename_board` | board_id, name | ok |
| `duplicate_board` | board_id, name | new board; content only; the caller owns it; "No group" (a `group_id` input from an old tab is ignored) |
| `delete_board` | board_id | the board, with days left; it goes to Trash |
| `save_thumbnail` | board_id, board_version, image | saved, thumb_version; stores the board's picture (base64 WebP or JPEG, at most 32 KB), or clears it when `image` is empty; a save older than the stored picture is ignored; editor (issue #117) |
| `get_thumbnails` (query) | board_ids (up to 20, by commas) | the pictures of the boards the caller may see (board id, Board version, type, base64 image); the others are left out, never an error for the whole call (issue #117) |
| `restore_board` | board_id | the board, back in the list |
| `list_trash` | none | boards in Trash that the caller owns (all, for the Host and Admins), with days left |
| `set_member` | board_id, person_id, role | ok; adds or changes a person's own row, `editor` or `viewer`; the person must be in `people`; refuses the Owner and the Host |
| `add_circle_member` | board_id, circle_key, role | ok; adds the Circle person to `people` if needed (`source: circle`), then gives them a row on the board |
| `remove_member` | board_id, person_id | ok; removes the person's own row; refuses the Owner; Group access, if any, stays |
| `set_board_group` | board_id, group_id, group_role | ok; sets the board's Group (empty for "No group"); any Group. The Group always gets `editor`: `group_role` empty or `editor`, `viewer` is `bad_input` |
| `list_members` | board_id | the Host first, then the Owner, then each person with their own row (person id, name, role, joined; no email), then the board's Group (id, name, Role) with its people (person id, name), marked `own_row` when they also have a row |
| `read_board_text` (query) | board_id | the board as plain text grouped by section, for Panas, with vote totals once a round has ended |
| `update_timer` | board_id, action, revision, minutes | shared board timer and whether the action applied |
| `start_vote` | board_id, prompt (may be empty), votes_each, minutes | the round |
| `vote` | board_id, element_id, delta, via | the caller's votes and votes left |
| `end_vote` | board_id | the totals |
| `clear_vote_results` | board_id | ok |
| `list_votes` (query) | board_id | the board's past votes, newest first, with totals only |
| `show_vote_results` | board_id, round_id | the round's results back on the board |
| `set_admin_name` | display_name | ok; the Host's own name; the Host only |
| `set_my_name` | display_name | ok; a Collaborator's own name in `people`. The GUI no longer asks for it: the back end names every Collaborator (issue #65) |
| `set_language` | lang (`en`, `es`, `pt`, or empty to clear) | lang; the caller's own screen language, sent by their Pana (0.15.5, #135) |
| `list_people` (query) | none | People: person id, name, joined; for the Host also email, each person's Groups, whether they are an Admin and how many boards they own, Trash included (`owned`, for the "Remove from Whiteboard" question; issue #185, proposed); plus `circle` (the Host's Circle people not in People: an opaque key and a name, the email for the Host only) and `circle_ok`; anyone |
| `add_person` | email, display_name | the person; adds someone from the Circle (the email comes from `read_circle`); safe to repeat; the Host only |
| `set_person` | person_id, display_name | the person; updates the name (an empty name keeps the stored one); the Host only |
| `set_admin` | person_id, admin | the person; marks or unmarks an Admin; the Host only |
| `list_groups` (query) | none | every Group: id, name, people count, boards count (Trash included, for the delete warning) and its people (person id, name), for the Group menu and the preview of changes to Group access; anyone |
| `create_group` | name | the Group; the Host only |
| `rename_group` | group_id, name | the Group; the Host only |
| `delete_group` | group_id | ok, and how many boards lost the Group; their `group_id` becomes null, Trash included; the Host only |
| `add_group_person` | group_id, person_ids, circle_keys | ok; puts people from People, or from the Host's Circle (added to `people` first), in the Group; safe to repeat; the Host only |
| `remove_group_person` | group_id, person_id | ok; takes the person out of the Group; their own boards and rows stay; the Host only |
| `remove_person` | person_id | ok; takes the person off every board and out of every Group, and the Host becomes the Owner of their boards; the Host only |
| `read_circle` (query) | none | the Host's Circle (name, email), marking who is already in `people`; the Host only |
| `overview` (query) | none | schema version and counts, for Backstage's health check; the Host only |
| `get_language` (query) | none | lang, or null when none is saved (0.15.5, #135) |
| `housekeeping` | none | what it removed; the Host only, called by a weekly routine |

- In Share (#199), the client groups `list_members` by person id. The Owner comes first. Skip the separate Host row. Direct rows precede Group members and take precedence over them. Search covers all rows. Direct access starts open, Group access closed, with five people per preview. Group rows omit the individual Role control. Using Add for a Group member creates a direct row with `set_member`. Removing it with `remove_member` restores any inherited access. The panel compares Group membership before confirming `set_board_group` inline. The server still decides access on every call.
- Every call except `pull` and the read-only queries is an event; `list_boards`, `get_board`, `read_board_text`, `list_members`, `list_people`, `read_circle`, `list_trash` and `overview` are queries, and so are `list_groups`, `get_thumbnails` and `get_language`. `list_boards` also writes a little: it adds a Collaborator to `people` on their first visit.
- `read_circle` calls the Circle trick's `get_circle` query on the host, over HTTP on the same machine (`pana-platform.md`, section 3). It is not documented for tricks, so a failure answers `circle_unavailable` and People still fills on first visits. `list_people` reads the Circle the same way for everyone's picker, and shows emails only to the Host.
- Lists and objects as inputs (`changes`, `presence`) are one `string` field holding JSON. Query inputs are strings; numbers are parsed in the handler. See section 5, "Field types".
- There are no template calls in the MVP. Pana makes a retro or a brainstorm with ordinary changes through `sync`, from the two recipes in the skill doc.
- While a round runs, the board is read-only for everyone, the Host and Panas included: element changes and board-level calls (rename, Trash, members, Group) are refused with `vote_running`, except element changes in the first 5 seconds, so nobody loses what they were typing (#169). Only votes change.
- While a round runs, `pull` and `sync` carry only the caller's own votes and votes left, the seconds left (`ends_in`) and, once everyone has voted, the seconds until it closes (`closing_in`); after it ends, only totals. Details: `whiteboard-backend.md`, section 10, "Voting".
- A Pana uses the same calls. To add many elements it sends them in one `sync` call, split into several calls so each `changes` field stays under about 100 KB.

## 8. Screens and devices

- **Phone or computer.** Pana gives no flag. Use `pointer: coarse` and `hover: none`, whatever the panel width (Juan, 8 Dec 2026, step 12). Touch without a mouse gets the read-only phone view. A mouse or trackpad gets the full editor, even in the half-width panel.
- **Phone view.** Board list, a board, pan, pinch zoom, Fit, links. No tools. A Banner says "Best on a computer". It still polls, so it shows live changes.
- **Language.** English, Spanish and Portuguese. Since 0.15.5 (#135) each person has their own saved language: their Pana sets it with `set_language`, from the language its person chats in most, and the GUI reads it with `get_language` at boot, keeping the last answer in the browser so later visits do not wait. With none saved, the first browser language Whiteboard has (`navigator.languages`), else English. This goes past the design system's rule (browser language only, no stored language; `pana-platform.md`, section 2): a trick still cannot read Pana's own language setting, so the person's Pana tells Whiteboard instead. There is no picker in Whiteboard. Details: `whiteboard-frontend.md`, sections 4 and 18.
- **Hidden frame.** Closing the trick hides its frame but keeps it running. Polling slows while `document.hidden` (section 5).
- **Window sizes.** The editor works in Pana's half-screen panel, in Pana's "Expand" view and at full browser width. Pana's panel can also be dragged to about three quarters. The toolbar and popovers stay usable at the narrowest.
- **Shortcuts.** Listen on the trick's document, and give a key to the board when the board area, the page itself or a button of the board's own chrome has the focus, never a text field, the editor, a dialog or a menu (issue #36; `whiteboard-frontend.md`, section 10, "Keys"). The SDK takes Cmd or Ctrl plus K for Pana's command palette, so Whiteboard never binds it. **Unknown** which other keys Pana takes first. Every shortcut also has a button. Shift plus 1 is fit; "?" opens the shortcuts panel. Tab indents a list line while typing, except in a table cell, where it moves to the next cell.
- **Clipboard.** Copy and paste inside Whiteboard use an in-memory clipboard. Reading the system clipboard with `navigator.clipboard` is not allowed in the trick's frame (`clipboard-read` is not in its `allow` list), so pasting from outside uses the `paste` event, which still needs a test. Writing to the clipboard is allowed.
- **Copy between boards.** The in-memory clipboard lives in `app.js`, not in the board, so it survives going back to the board list and opening another board in the same tab. A paste always gets new ids, and arrows between pasted elements are rewired to the new ids. Each host's Whiteboard is its own frame, so the clipboard does not cross hosts (Phase 2).
- **Helps for new users.** The empty-board hint shows while the board has no elements. The shortcuts panel is built from the same table that binds the keys, so the two never disagree. Which first-use tips a person has seen (each counts as seen when it shows, spec #178) is kept in the browser's local storage, which works in a trick's frame (confirmed). It is per device, which is fine for tips. Nothing else lives in browser storage.

## 9. PNG export and the skill doc

### PNG

- Drawn in the browser on an offscreen canvas with the same renderer, at 1× or 2×, then downloaded. Browser downloads are confirmed to work.
- Scope: whole board, selection, or one section, plus a margin.
- Browsers limit how big one canvas can be. If the picture would be larger, scale it down to fit and say so in a Toast.

### Skill doc

- Explains the queries and events, the element format, the roles (admin, owner, editor, viewer) and the host.
- Tells every Pana to:
  - add `via: "pana"` to its changes and presence;
  - send what it adds in as few `sync` calls as possible, so it lands all at once;
  - list what it would delete and wait for its person's yes before deleting anything;
  - skip locked elements and elements someone has selected, and say so;
  - never vote; it may start or end a round if its person's role allows, and read the results after a round ends;
  - not change a board while a round runs on it: on `vote_running`, tell its person a vote is running and offer to do it once the vote ends;
  - answer its person with a short summary and a card that opens the board with `?board=<id>`;
  - remember, for the rest of the conversation, the ids and earlier values of what it changed, so "undo that" can put them back in one step without asking again.
- Two board recipes, retro and brainstorm, in English and Spanish: the sections, their colours and the starting stickies. These replace templates in the MVP.
- The Host's Pana gets one more instruction: set up the weekly housekeeping routine.
- Worked examples: list my boards; create a retro board and add members; add these ideas as stickies in a named section; group stickies into themed sections; draw a flow from a description; read a board and summarise it by section; start a vote and, after it ends, put the winners in a section; prepare a weekly board from last week's, from a routine.
- Collaborators' Panas read the Host's skill doc live through the share, so one skill doc serves everyone.

## 10. Gates and risks

- **First build step: the caller check.** A tiny first release that shows the `TRICK_CALLER_*` values, opened by the host and by one guest who also has Whiteboard installed. Pana confirmed the values from its server code; this checks them live and over several days. The guest is a teammate who gets read access to this repo. Step 1 of `whiteboard-plan.md`.
- **Check: the payload cap.** Step 1 measures the largest event field that gets through. The design assumes about 100 KB per field (`whiteboard-backend.md`, section 2).
- **Gate: load.** `pull` and `sync` with about 20 simulated people on the 2 vCPU host, tested in the first test steps of the build against a side-by-side `.beta` install, with the lean Python start (section 5). The script (`tests/load.py`) and the pass mark are in `whiteboard-backend.md`, section 15; the speed script (`tests/e2e/speed.mjs`) is in `whiteboard-frontend.md`, section 22. Also check what the data-changed signal costs when 20 people send changes. If it fails, polling slows for everyone.
- **Check: language, paste and keys.** In the first build step, find out how a trick reads Pana's language setting, whether the `paste` event arrives, and which shortcut keys reach the frame.
- **Gate: smoothness.** The targets in `whiteboard-product.md`, section 6.10, measured on the real host in the first test steps.
- **Risk: the Owner, an Admin or the Host can delete a board.** Trash keeps it 15 days. Data in Trash still counts against the trick's storage.
- **Risk: host offline** means its boards are offline: with one company host, every board at once.
- **Risk: the Host can read votes.** Votes are stored with their voter on the Host's Pana. Whiteboard never shows who voted for what, but the Host can open the database.
- **Risk: the fast program.** If the binary is chosen, Pana cannot rebuild it on the host. A change to it needs a build outside the host and a commit.
- **Risk: Pana reads the screen.** Pana gets a text snapshot of every trick screen. Board content drawn on the canvas is likely not in it, so a Pana reads a board through `get_board`, as the skill doc says. Not tested.
- **Risk: data is not versioned.** Board data needs its own backup. Backup moved to Phase 2 (decided 5 Dec 2026). In the MVP, only Backstage's copy before each release switch and Whiteboard's copy before each migration protect it.
- **Risk: reading the Circle.** `read_circle` uses the Circle trick's `get_circle` query over the loopback, which is not documented for tricks and can change. If it breaks, the pickers in "Who has access" and Groups offer only People, and people join People only on their first visit.
- **Risk: Pana costs.** A busy board with Panas working may wake the host's Pana; whether that costs the host tokens is **unknown**.
- **Asks to the platform team:** a push channel for tricks; view-only shares; a marker on calls that says a Pana made them; public guest links, later.

## 11. What Phase 2 will add

Kept in mind now so the MVP does not block it. None of this is built in the MVP.

| Phase 2 feature | What it will need |
|---|---|
| Cursors, presenting, follow, laser | Cursor and viewport points in presence, interpolation, a `presenter` field, faster polling while following. |
| Timer, stamps, more voting | The shared timer (#200) uses `board_timers` and travels with every pull and sync. It runs independently of votes. Also planned are a `stamp` element type and voting with stamps; perhaps a facilitator role. Past rounds moved into the MVP (#216, 15 Dec 2026). Since #215 the board timer and a vote's clock share one time picker and one clock pill in the GUI; their data stay apart (`board_timers`, `vote_rounds.ends_at`). |
| Templates | The `templates` table kept from migration 001, built-in template files and the template calls. |
| Hide and reveal sections | A `hidden` flag on sections and stored section membership, so hidden contents are left out of the response. |
| Sections that remember contents, nested sections | A `section_id` on elements. |
| Pen and highlighter | A `freehand` element type with `points`. |
| PDF export | A small vendored PDF library in the browser. |
| Comments | New tables for threads and replies; viewers get a write path that is not an element change. |
| Pages | A `page_id` on elements and a pages table. |
| Grouping elements (FigJam's "Group and ungroup") | A `bundle_id` on elements. Not `group_id`: that name is taken by a board's Group (section 4). |
| More for tables, mind maps | More table fields; a new element type with its own layout rules. |
| Images | File storage in the data folder. Collaborators cannot reach the Host's chat media (`/api/media/`), and handlers return only JSON, so images go out from a handler as encoded data in pieces under 2 MB, or another way the platform offers. Needs a test. |
| Version history | Periodic copies of a board's elements. |
| Rotate | A `rotation` field. |
| More shapes | More values of `type`, or one `shape` type with a `kind`. |
| Mentions | A way to notify a person. A handler can wake its own Pana (`/_api/notify`), which costs tokens; reaching another person's Pana is unknown. |
| Full phone view | Editing tools in `phone.js`. |
| One list of own and shared boards | `list_boards` also loops over the person's accepted Whiteboard shares through Pana's local share route and merges the results, with a short timeout per host. Opening a shared board still goes to that host's sidebar entry. Needs a test first: the route is undocumented (`pana-platform.md`, section 3). |

The `elements` table and the one-element-per-change rule in `sync` already allow new element types and new fields without a schema change.

## 12. Releases and development: Backstage and GitHub

Whiteboard's code is developed and versioned through Pana's Backstage trick, with a private GitHub repo as its storage. The facts below come from `pana-platform.md`, section 4.

### Where things live

| Thing | Where |
|---|---|
| The trick's code and settings | This repo, `juanelojga-turbotime/pizarra`, in `com.turbo.pizarra/` at the root. Backstage links the trick to this repo with its per-trick repo link (`pana-platform.md`, section 4); keypaste stays on the global repo. |
| The local dev server | `dev/` in this repo. Outside the trick folder, so it never ships. |
| Board data | The trick's data folder on the host's Pana. Never pushed to GitHub. |
| These planning documents | `docs/` in this repo. Backstage packages only the trick folder, so they never reach installs. |

- Both `main` and `release/next` exist. `release/next` is the default branch, and every pull request goes into it, docs included. `main` moves only by fast-forward, at a Production release.

### Channels

| Branch | Channel | Use |
|---|---|---|
| `release/next` | Development | Where every finished build step lands. Juan's Pana tracks this while building. |
| `main` | Production | The stable copy. What teammates install to host their own boards. |
| any other branch | Preview | One change being tried. |

### The loop for each build step

The full loop is in `whiteboard-plan.md`, section 3. In short:

1. Claude Code writes the step on a feature branch off `release/next` and runs the tests locally, against `dev/server.py`.
2. It opens a pull request into `release/next`. GitHub Actions runs the tests.
3. For the steps that need it, Juan installs the branch side by side as `com.turbo.pizarra.beta` and asks Pana to run the tests and flows there.
4. Juan reads the pull request on GitHub and merges it. Backstage has no diff view.
5. A merged commit that touches the trick's folder is a release. It shows in Backstage's history and "What's new". GitHub Actions then raises the patch number of `version` in `manifest.json` in a second commit, "Version X.Y.Z" (`whiteboard-plan.md`, section 3). So Backstage's history shows two entries for each such merge, and the second one is the release that counts.
6. To ship to Production, `release/next` is fast-forwarded into `main`. The first time is after the internal pilot.

### Who gets which release, and when

- **Collaborators** never touch the repo. They use the host's live copy through trick sharing, so they see whatever release the host has installed, at once.
- **Teammates who host their own boards** install Whiteboard from the repo through Backstage and track Production.
- **Autoupdate** is on by default: anything merged into the tracked branch installs within 30 minutes, without asking. During a working session this could change the trick mid-session. Do not merge into the branch a host tracks while that host is running a session, or turn autoupdate off for it.
- **Side by side mode** can keep a Development copy next to the stable one, so a step can be tested without touching live boards.

### Going back

- Pin an earlier commit on the current branch.
- Or restore one of the last 10 local backups (200 MB in total per trick).

### Data across releases

- Switching releases keeps the data folder. Backstage backs it up before each switch but never pushes it.
- So every release must be able to open the data left by the release before it. Schema changes go through numbered migrations that run on install, and a migration must never drop board data.
- Rolling back the code does not roll back the data. A migration that cannot be read by the older code makes a rollback unsafe; say so in the pull request.
- Board data needs its own backup, separate from Backstage.

### Limits

- Backstage calls also time out at 30 seconds, so a very large trick folder can fail to push. Keep vendored libraries small.
- Nothing secret goes into the trick's folder, because the folder is pushed to GitHub.
- Backstage does not follow git submodules, and hand-made zip files are refused. Everything the trick needs, `gui/design/` and `bin/` included, is real files in its folder.
- Each trick has its own repo. Backstage links `com.turbo.pizarra` to this repo; a trick with no link uses the global repo in Backstage's settings. Pushing a linked trick needs `release/next` in its repo.

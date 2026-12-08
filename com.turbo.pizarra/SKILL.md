---
name: Pizarra
description: Pizarra, a shared whiteboard trick meant to replace FigJam for the team. Release 0.8.0 has boards, the People list, managers, owners, editors and viewers, and sticky notes, shapes (rectangle, ellipse, diamond), text boxes with bold, lists and links, arrows between them, named, coloured sections, and tables, any of which can be locked, that everyone on a board sees change live, with a selection lock. Code lives in GitHub repo juanelojga-turbotime/pizarra (branch release/next). Use it when Juan mentions Pizarra, the whiteboard, a board, its members or the People list.
---

# Pizarra

Release 0.3.0 adds **stickies and live sync** to the roles of the MVP. Managers create boards and choose who may use each one. Editors add, write in, colour, resize, move and delete sticky notes; everyone on the board sees each change within about a second, and sees who is here. A sticky someone has selected is theirs until they let go. Release 0.4.0 adds **shapes and text boxes**, and **bold, lists and links** in every text. Release 0.5.0 adds **arrows**: straight or elbow, with a label, that stay on the elements they join while those move. Release 0.7.0 adds **sections**, named and coloured frames behind part of the board that carry what is inside them when they move, and **lock and unlock** for every element. Release 0.8.0 adds **tables**: rows and columns of text cells. The probe of 0.1.1 is still there, at `?probe=1`.

## People and roles

- The **admin** is the person whose Pana runs Pizarra (Juan). The admin sees every board and can do everything on it.
- The **People list** holds everyone who may use Pizarra on this Pana. Each person has a Pizarra person id (`id`), and calls name people by it. A guest joins the list on their first visit; the admin can also add people from their Circle. Only the admin changes it.
- A **manager** is a person in the People list with the manager mark. Only managers and the admin create boards.
- Each board has one **owner**: the manager who created it (an admin board has none). The owner renames the board, adds and removes members, and can hand the board to another manager. The old owner stays as an editor.
- An **editor** changes the board's content; a **viewer** can only look.
- A person is their Pana user. On a guest's first call, their email (trimmed, lower case) finds the row the admin added from the Circle, and their Pana user id is tied to it; after that only the Pana user id counts, so a changed email keeps the same person. If that email's row is already tied to another Pana user, the call gets `identity_mismatch`; the admin fixes it by removing that person from the People list.

## Calls

Every call answers one JSON object. A failure is `{"ok": false, "error": "<code>", "detail": "<English sentence>"}`. Read the detail; do not retry a refused call unchanged. Query parameters are strings.

### Queries

- `list_boards` (no inputs, anyone): `boards`, each with `id`, `name`, `role` (`admin`, `owner`, `editor` or `viewer`), `updated_at` (Unix seconds), `element_count`; newest first. All boards for the admin, only their own boards for a guest. Also `is_admin`, `is_manager`, `admin_name`, `my_name` (null until the guest has given a name) and `in_trash` (how many of the caller's boards are in Trash).
- `get_board` (`board_id`, `cursor`; viewer): one page of the board's elements. Send an empty `cursor` first, then the `next_cursor` of each answer until it is null. Answers `board` (`id`, `name`), `role`, `as_of` (the board version these pages are from), `elements`, `next_cursor`.
- `pull` (`board_id`, `since_version`, `presence`; viewer): what changed since a board version. Answers `version`, `role`, `changes` (whole elements changed since then, each with `version` and `deleted`), `presence` (the others who are here), `me`, `holding`, `vote` (see "Voting" below) and `reload`. When `reload` is true, read the board again with `get_board`. Send `since_version` `"0"` and an empty `presence` to read everything on a small board.
- `list_members` (`board_id`; viewer): `members`, the admin row first (`admin: true`), then the owner (`owner: true`), then the rest by name. Each has `id` (the person id; null for the admin row), `display_name`, `role`, `manager`, `joined`. No email. Also `me`: the caller's person id, or `"admin"`.
- `list_people` (no inputs; managers, and owners of a live board): `people`, each with `id`, `display_name`, `joined`. The admin also gets `email`, `manager`, `source` (`visit` or `circle`) and `seen_at`.
- `read_circle` (no inputs; admin only): the admin's Circle from the Panas trick, as `people` with `display_name`, `email`, and `listed` (already in the People list). Fails with `circle_unavailable` when the Circle cannot be read.
- `list_trash` (no inputs, anyone): `boards` in Trash that the caller owns (all of them, for the admin), each with `id`, `name`, `element_count`, `deleted_at` and `days_left`. A board in Trash is deleted for good after 15 days.
- `overview` (no inputs; admin only): a cheap health check for Backstage: `trick`, `version`, `schema_version`, `boards`, `elements`, `db_bytes`.
- `probe` (no inputs, anyone): what the platform gives this call. For checking the platform only.

### Events

- `create_board` (`name`; manager or admin): a new empty board. Answers `board`.
- `rename_board` (`board_id`, `name`; owner).
- `duplicate_board` (`board_id`, `name`; the owner, who must also be a manager): a new board with the same content, owned by the caller, with no other members. Answers `board`.
- `delete_board` (`board_id`; owner): moves the board to Trash. Nobody can open it there. Answers `board` with `days_left`.
- `restore_board` (`board_id`; owner): takes the board out of Trash, with its members and content. Answers `board`.
- `housekeeping` (no inputs; admin only): removes boards in Trash for more than 15 days, old deleted elements and old presence now. Pizarra also does this by itself at most once an hour.
- `set_member` (`board_id`, `person_id`, `role`; owner): adds a person from the People list to the board, or changes their role. `role` is `editor` or `viewer`. Answers `member`.
- `remove_member` (`board_id`, `person_id`; owner). The owner cannot be removed.
- `set_owner` (`board_id`, `person_id`; owner): hands the board to another member who is a manager.
- `set_my_name` (`display_name`; any guest): the name others see for the caller.
- `set_admin_name` (`display_name`; admin only): the name others see for the admin.
- `add_person` (`email`, `display_name`; admin only): adds a person from the admin's Circle to the People list, with the email `read_circle` gave. Adding someone already listed answers them unchanged. Answers `person`.
- `set_person` (`person_id`, `display_name`, `manager`; admin only): changes a listed person's name and manager mark. `manager` is a boolean. An empty `display_name` keeps their stored name. Answers `person`.
- `remove_person` (`person_id`; admin only): takes the person off every board and out of the People list. Boards they owned go back to the admin.
- `probe_echo` (`text`; anyone): answers the length of `text` and stores nothing.
- `start_vote` (`board_id`, `prompt`, `votes_each` as an integer from 1 to 20, usually 3; editor): starts a voting round on the board. Answers `vote`.
- `end_vote` (`board_id`; the person who started the round, the board's owner or the admin): ends the running round, so everyone sees the totals. Answers `vote`.
- `clear_vote_results` (`board_id`; editor): removes the results of the last ended round from the board. Answers `vote`.
- `vote` (`board_id`, `element_id`, `delta`, `via`): people vote with it from the board. **Never call it.** A vote is a person's opinion; a call with `via` `"pana"` is refused.
- `sync` (`board_id`, `since_version` as an integer, `changes`, `presence`; editor): changes to the board's elements. `changes` is a JSON list in a string, `presence` a JSON object in a string (empty string for none). Answers as `pull`, plus `refused` (each refused change's `id` and `code`) and `ids`. A call that changes something moves the board version by one. Changes are accepted or refused one by one.

## Changing a board

A change is one of:

- `{"op": "create", "el": {...}}`: a whole new element. Every field is needed. Every element has `id` (20 characters of `A-Za-z0-9_-`, new and random), `type`, `x`, `y` (top-left, board units), `w`, `h` (above 0), `z` (drawing order, see below) and `locked` (false); every one but an arrow, a section and a table has `text`. Then, by type:
  - `"sticky"`: `color` (one of `blue`, `cyan`, `green`, `orange`, `pink`, `purple`, `red`, `teal`, `yellow`), `wide` (boolean), `show_author` (boolean). `w` is 200, or 400 when `wide`; `h` is 200 or more.
  - `"rect"`, `"ellipse"`, `"diamond"`: `fill` (one of the nine colours, or `"none"` for an outline only). 200 by 200 is the usual size. The text is centred.
  - `"text"` (a text box for titles and instructions): `size` (`"small"`, `"medium"`, `"large"`), `fixed_width` (true wraps the text at `w`; false lets the box grow sideways). A medium line is about 34 high.
  - `"arrow"`: `from_id`, `from_anchor`, `from_point`, `to_id`, `to_anchor`, `to_point`, `style` (`"straight"` or `"elbow"`) and `label` (a text, `{"s": "", "marks": []}` for none). The arrowhead is at the `to` end. Each end is either attached, with `*_id` the id of a live element that is not an arrow and `*_point` null, or free, with `*_id` and `*_anchor` null and `*_point` `[x, y]`. An attached end's `*_anchor` is `"top"`, `"right"`, `"bottom"` or `"left"` (the middle of that side), or null to use the side facing the other end, which suits most flows. The two ends cannot be on the same element, and a new end cannot go on a locked element. `x`, `y`, `w`, `h` are only the box around the arrow (`w` and `h` at least 1); the arrow is drawn from its ends. Create the elements first, then the arrows, in the same call or a later one.
  - `"section"`: `name` (a plain string, not a text object, one line, at most 100 characters; `""` for none) and `color` (one of the nine colours). 600 by 400 is the usual size, at least 100 a side. It is drawn behind everything else, with its name above its top-left corner. A section does not own anything: an element is inside it when its centre is inside its frame. To move a section with what is inside it, send a `set` of `x` and `y` for the section and for each element inside, in one call.
  - `"table"`: `row_ids` and `col_ids` (lists of new ids, same form as element ids, at least 1 and at most 50 rows and 20 columns), `col_widths` (`{}`, or `{"<col id>": 240}` for a column wider than 160; at least 40) and `cells` (`{"<row id>:<col id>": <text>}`, only cells with text). `w` is the sum of the column widths; `h` is 36 per row (more when a cell has several lines). The whole table must stay under 90 KB.
  The server adds the author.
- **Text** is `{"s": "the text", "marks": [...]}`. `s` holds new lines as `\n`. A mark is `{"bold": [start, end]}`, `{"link": [start, end], "href": "https://..."}` (only `http://`, `https://` and `mailto:` addresses), or `{"line": 2, "list": "bullet" | "number", "level": 1}` for a list line (level 1 to 3; numbers count 1, a, i by level and are never written in `s`). `start` and `end` count characters of `s`. Example: `{"s": "Goals\nShip it\nTest it", "marks": [{"bold": [0, 5]}, {"line": 1, "list": "number", "level": 1}, {"line": 2, "list": "number", "level": 1}]}`.
- `{"op": "set", "id": "...", "fields": {...}}`: only the fields that change. `type` and `id` cannot change. The last write wins per field.
- `{"op": "delete", "id": "..."}`. An arrow attached to a deleted element keeps that end free, where it was. A `create` with the id of a deleted element brings it back, with its first author; send the whole element as it was. This is how people undo a delete in their browser.
- A table's `cells` in a `set` merge per cell: `{"op": "set", "id": "<table>", "fields": {"cells": {"<row id>:<col id>": {"s": "Done", "marks": []}}}}` changes that one cell; `null` clears it. Rows and columns change with `{"op": "table", "id": "<table>", "action": "insert_row", "target": "<new id>", "after": "<row id or null for the first>"}`; the actions are `insert_row`, `insert_col`, `delete_row`, `delete_col`, `move_row`, `move_col`. Send the table's new `h` (or `w`) in a `set` after it.

Add `"via": "pana"` to every change you make, and send `presence` as `{"holding": [], "via": "pana", "note": "added 12 stickies"}`, so the people on the board see that your person's Pana did it. Every change is safe to send twice. `z` keys sort as plain strings from back to front: `"a0"` is the first, and `"a1"`, `"a2"`, ... `"a9"`, `"aA"`, ... `"az"`, `"b00"`, `"b01"`, ... come after it. To put an element in front of everything, use a key above the highest `z` on the board.

**Split big batches.** One `sync` carries at most 2,000 changes, and its `changes` field must stay under about 100 KB; one element must stay under 90 KB. Send more in several calls, each with the `version` the last one answered as its `since_version`. A board holds at most 5,000 live elements.

**The selection lock.** An element someone has selected is theirs while their board is open. A `set` or `delete` of it is refused as `held`. Do not retry it at once: tell Juan who has it, or try again later. A locked element (`locked: true`) refuses every change but `{"locked": false}` alone, with `locked`; anyone who can edit may lock or unlock. Do not unlock an element unless Juan asks: someone locked it on purpose.

## Voting

A board has at most one voting round. Everyone on the board, viewers included, gets `votes_each` votes and places them on stickies, shapes and text boxes. `vote` in `pull` and `sync` is:

- null when there is no round, or its results were cleared;
- while a round runs: `{"id", "prompt", "votes_each", "started_by_name", "can_end", "mine", "left"}`. `mine` and `left` are the caller's own votes; nobody's answer holds other people's votes or any totals;
- after it ended: `{"id", "prompt", "ended": true, "totals": {"<element id>": n}}`, over live elements only.

No answer ever says who voted for what. You may start or end a round when Juan asks and his role allows, and read the results once a round has ended, for example to put the elements with the most votes in a section. Starting a new round removes the old results. Voting does not change the board version.

Names are trimmed and must not be empty: a board name has at most 100 characters, a display name at most 60, a vote prompt at most 200. A board has at most 100 members; the People list at most 1,000 people.

## Error codes

- `no_caller`: the call has no caller, or a guest call has no id or email.
- `not_member`: the guest is not on this board (also when it does not exist).
- `identity_mismatch`: on a first call, the caller's email matches a person already tied to another Pana user.
- `not_manager`: only managers can do this (create a board, or receive one).
- `not_in_people`: the person id is not in the People list. Ask the admin to add the person first.
- `circle_unavailable`: the Circle could not be read.
- `role_refused`: the caller's role on the board is too low for this call.
- `admin_only`: only the admin can do this.
- `owner_fixed`: the owner's role cannot be changed or removed; hand the board over first.
- `board_in_trash`: the board is in Trash.
- `not_found`: the board, member, person or element does not exist.
- `locked`: the element is locked.
- `held`: someone else has this element selected right now.
- `vote_running`: a round is already running on this board.
- `no_vote`: no round is running on this board.
- `no_votes_left`, `not_votable`: answers to a person's vote (no votes left; an arrow, section or table, or a deleted element).
- `bad_input`, `too_large`, `limit_reached`: the input is wrong, too long, or over a limit.
- `internal`: something failed in Pizarra. Tell Juan.

## Rules for any Pana using Pizarra

- Keep every input field under about 100 KB. Each field travels in its own environment variable, and Linux refuses one over 128 KiB.
- Ask Juan before anything outward-facing. Adding or removing a member or a person, a manager mark or a new owner changes who can see or run a board, so do it only when Juan asks, naming the person and the role. Find the person's id with `list_people`.
- Deleting a board moves it to Trash and closes it for everyone on it. Do it only when Juan asks, naming the board; it can be restored for 15 days.
- Start or end a voting round only when Juan asks. Never vote.
- Reading calls (`list_boards`, `list_trash`, `get_board`, `pull`, `list_members`, `list_people`, `overview`) are safe when Juan asks how Pizarra or a board is doing.
- Change a board's content only when Juan asks, and tell him what you changed. Read the board first (`get_board`) so new stickies do not cover old ones.

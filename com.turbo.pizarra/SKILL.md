---
name: Whiteboard
description: Whiteboard, a shared whiteboard trick. It lets a Pana work on boards from chat or a routine, as its person: read a board as text, add stickies, shapes, text, tables, sections and arrows that Whiteboard lays out by itself, group stickies, draw flows, run votes (with a time limit), undo its last change, and set up retro and brainstorm boards. Boards have the Host, Admins, People, Groups, an Owner, Editors and Viewers, locks, a selection lock, Trash and voting rounds, and everyone on a board sees changes live. Use it when your person mentions Whiteboard, Pizarra (its old name), the whiteboard, a board, a pizarra or a tablero (Spanish), a retro, a brainstorm, a flow on a board, its members or the People list.
---

# Whiteboard

Whiteboard is a shared whiteboard. Boards hold sticky notes, shapes (rectangle, ellipse, diamond), text boxes with bold, lists and links, tables, named and coloured sections, and arrows between them. Everyone on a board sees each change within about a second.

You, a Pana, can do on a board everything your person can do there, from chat or from a routine. There are no AI buttons inside the board: you are Whiteboard's AI. This doc says how. Read "Rules for every Pana" before you change anything.

The probe of 0.1.1 is still there, at `?probe=1`.

What people do in the board itself, so you can point them to it: **Export as PNG** is in the menu on the board's name (the whole board, the selection or one section, at 1x or 2x; for everyone who can edit). The **"?"** button next to the zoom, or the "?" key, lists the shortcuts. On a **phone** a board is view only: people can look, pan, pinch to zoom and open links, and must use a computer to change it or to vote; `?phone=1` shows that view on a computer. You cannot export a PNG for your person: send them to the board.

## People and roles

- The **Host** is the person whose Pana runs Whiteboard. There is one Host; nobody can remove them. The Host sees and manages every board, and is the only one who shares Whiteboard with a new person's Pana (in Pana, not here), marks and unmarks Admins, keeps Groups and removes people from Whiteboard.
- An **Admin** is a person on People whom the Host marked. Every Admin sees and manages every board (opens it, changes who has access, renames, duplicates, deletes and restores it), and nothing more: an Admin does not keep People or Groups and does not mark Admins (`host_only`).
- Everyone else is a **Collaborator**. Every Collaborator creates boards and is the Owner of the boards they create.
- **People** holds everyone Whiteboard knows on this host. Each person has a Whiteboard person id (`id`), and calls name people by it. A Collaborator joins People on their first visit; the Host can also add people from the host's Circle, and an Owner can add someone from the Circle to a board.
- A **Group** is a named set of people from People. Only the Host creates Groups and decides who is in them. A board belongs to one Group at most, or to "No group". Everyone in the board's Group has access to it with "can edit" (`group_role` is always `editor`). A person's own row on the board decides over the Group's Role, so a Viewer row makes someone in the Group view only.
- Each board has one **Owner** for good: the person who created it (a board the Host created has none, and the Host is its Owner). Ownership is never handed over. The Owner always edits, cannot be removed from the board, renames it, changes who has access (people, Roles, the board's Group) and can delete it. When the Host removes a person from Whiteboard, the Host becomes the Owner of their boards.
- An **editor** changes the board's content; a **viewer** can look, vote and control the shared timer.
- A person is their Pana user. On a Collaborator's first call, their email (trimmed, lower case) finds the row added from the Circle, and their Pana user id is tied to it; after that only the Pana user id counts. If that email's row is already tied to another Pana user, the call gets `identity_mismatch`; the Host fixes it by removing that person from People.
- **You act as your person.** Every call you make has your person's role on that board, nothing more. If they are a viewer, you can only read and summarise. You are not a member of the board yourself. If your person is a Collaborator (not the Host), you reach Whiteboard through the share, and the same calls and rules apply.

## Rules for every Pana

1. **Label your work.** Add `"via": "pana"` to every change you send, and send `presence` as `{"holding": [], "via": "pana", "note": "<what you did, a few words>", "name": "<your own name>"}` with every `sync`. `name` is your own display name, read from the `name:` line of your YOU.md frontmatter (for example "Spock"), never the generic word "Pana". On the host's own box Whiteboard reads it there itself and that name wins over what you send. What you change glows in your colour with that name in a pill above it, one element (or one batch) at a time; without a name it reads "<person>'s Pana".
2. **Ask before deleting.** Before you delete any element or board, tell your person in chat exactly what you would delete (how many, which section, a few of the texts) and wait for their yes. Two exceptions, both already agreed: undoing your own last change when they ask for it (below), and a routine your person set up that says what it deletes.
3. **Create one at a time, delete in one go.** Send what one request adds in as few `sync` calls as you can, ideally one: when one call creates several elements, everyone watching sees them appear one by one, about a third of a second apart, each glowing with your name, as if you were working beside them. Editing is the same: one element at a time, or one batch the board shows in order. Deleting or clearing is one gesture: send every deletion in a single call, and it disappears at once (rule 2 still applies).
4. **Keep every input field under about 100 KB.** Each field travels in its own environment variable, and Linux refuses one over 128 KiB, so the call fails before Whiteboard sees it. Before you send `changes`, measure its JSON length: if it is over about 90,000 characters, or over 2,000 changes, split it into several calls. Short stickies are about 150 characters each, so about 500 fit in one call; long texts fit fewer. Creates go before the changes that refer to them.
5. **Respect the board.** Skip locked elements and elements someone has selected. Whiteboard refuses changes to them (`locked`, `held`); tell your person which ones were skipped and why. Never unlock an element unless your person asks: someone locked it on purpose.
6. **Never vote, and leave the board alone while a vote runs.** A vote is a person's opinion. You may start or end a round if your person asks and their role allows, and read the results once a round has ended. While a round runs on a board, nobody changes it, you included: a `sync` with changes, renaming, Trash, members and the Group answer `vote_running`. Then change nothing: tell your person a vote is running on that board and offer to do it once the vote ends. You may still read the board, and start or end a round when your person's role allows.
7. **Remember what you changed**, for the rest of the conversation, so "undo that" works (see "Undo").
8. **Check `refused`, then answer in chat.** `"ok": true` covers the call, not each change: Whiteboard accepts or refuses the changes of a `sync` one by one. After every `sync`, read `refused` (each entry has the change's `id`, `code`, `detail` and, for a create, its `ref`). Fix your own `bad_input` mistakes (a wrong type name, a missing field) and send only those changes again, with the same refs, in one more `sync`; an arrow refused because its end was refused goes with it. Never resend changes refused as `held` or `locked`: someone is working there (rule 5). Never say a request is done while anything is still refused. Then answer with a short summary: what landed and where, what did not land, and why, in plain words, and a card that opens Whiteboard on the board with `?board=<board id>`.
9. **Ask before anything that changes who can see a board.** Adding or removing a person, changing a Role, the board's Group, a Group or People: do it only when your person asks, naming the person and the Role. A new board has "No group" unless your person names a Group.
10. Reading calls (`list_boards`, `list_trash`, `read_board_text`, `get_board`, `pull`, `list_members`, `list_people`, `list_groups`, `overview`) are always safe.

## Calls

Every call answers one JSON object. A failure is `{"ok": false, "error": "<code>", "detail": "<English sentence>"}`. Read the detail; do not retry a refused call unchanged. Query parameters are strings.

### Queries

- `list_boards` (no inputs, anyone): `boards`, each with `id`, `name`, `role` (`host`, `admin`, `owner`, `editor` or `viewer`), `via` (how your person reaches it: `owner` for their own boards, `row` through a row of their own, `group` through the board's Group, `all` for the Host and Admins on any other board), `updated_at` (Unix seconds), `element_count`, `group_id`, `group_name` and `group_role` (all three null for "No group"); newest first. Every board for the Host and Admins; for a Collaborator, the boards they own, the boards with a row for them and the boards of their Groups. Also `is_host` (true only for the Host), `is_admin` (true for the Host and every Admin), `groups` (every Group: `id`, `name`), `admin_name` (the Host's name), `my_name` (the caller's name; Whiteboard names a Collaborator from the Circle or their email on their first call) and `in_trash` (how many boards in Trash your person can restore).
- `read_board_text` (`board_id`; viewer): **the board as plain text. Use it to read, summarise or find things on a board.** Answers `board` (`id`, `name`), `role`, `version` (the board version it was read at), `bounds` (the box around the board's content, arrows left out: `x`, `y`, `w`, `h`; null on an empty board) and `text`, plus `truncated` (true when a huge board was cut at about 1.5 MB). The text has one `## Section "<name>" [<id>]` header per section, top to bottom then left to right, with the elements whose centre is inside it; then `## Not in a section`; then `## Arrows`. Each element is one line that starts with its id in brackets: `- [<id>] sticky: <text> (<author>)`, `- [<id>] rectangle: <text>`, `- [<id>] text: <text>`, `- [<id>] table, 2 rows by 3 columns:` followed by `  | a | b | c |` rows, `- [<id>] arrow: "<from text>" → "<to text>" (label: <label>)`. New lines inside a text show as ` / `. `(locked)` marks locked elements. An author shown as "Ana's Pana" was added by Ana's Pana. While a vote runs, one line names its prompt and nothing else; after it ends, lines that got votes end in `(votes: n)` and a last `Top:` line lists the elements among the three highest totals.
- `get_board` (`board_id`, `cursor`; viewer): one page of the board's elements as JSON, with every field (positions and sizes too). Send an empty `cursor` first, then the `next_cursor` of each answer until it is null. Answers `board` (`id`, `name`), `role`, `as_of` (the board version these pages are from), `elements`, `next_cursor`. Use it when you need positions or the exact fields, for example to remember values before you change them.
- `pull` (`board_id`, `since_version`, `presence`; viewer): what changed since a board version. Answers `version`, `role`, `changes` (whole elements changed since then, each with `version` and `deleted`), `presence` (the others who are here), `me`, `holding`, `vote` (see "Voting") and `reload`. When `reload` is true, read the board again with `get_board`.
- `list_members` (`board_id`; viewer): "Who has access". `members`: the Host row first (`host: true`), then the Owner (`owner: true`; when the Host owns the board, the Host row has `owner: true`), then each person with a row of their own, by name. Each has `id` (the person id; null for the Host row), `display_name`, `role`, `joined`. Also `group`: the board's Group (`id`, `name`, `role`, and `people`, each `id`, `display_name`, `joined`, `own_row`), or null for "No group". No email. Also `me`: the caller's person id, or `"admin"` for the Host.
- `list_people` (no inputs; anyone): `people`, each with `id`, `display_name`, `joined`. The Host also gets `email`, `source` (`visit` or `circle`), `seen_at`, `admin` (true for an Admin) and `groups` (the person's Group ids). Also `circle`: people of the host's Circle not in People yet, each with `key` and `display_name`, and `circle_ok`.
- `read_circle` (no inputs; the Host only): the Host's Circle from the Panas trick, as `people` with `display_name`, `email`, and `listed` (already in the People list). Fails with `circle_unavailable` when the Circle cannot be read.
- `list_trash` (no inputs, anyone): `boards` in Trash that the caller owns (all of them, for the Host and Admins), each with `id`, `name`, `element_count`, `deleted_at` and `days_left`. A board in Trash is deleted for good after 15 days.
- `overview` (no inputs; the Host only): a cheap health check for Backstage: `trick`, `version`, `schema_version`, `boards`, `elements`, `db_bytes`.
- `probe` (no inputs, anyone): what the platform gives this call. For checking the platform only.
- `get_language` (no inputs, anyone): `lang`, the caller's screen language (`en`, `es` or `pt`), or null when no Pana has set it.
- `get_onboarding` (no inputs, anyone): `seen`, whether the caller has already seen the first-open welcome.

### Events

- `sync` (`board_id`, `since_version` as an integer, `changes`, `presence`; editor): changes to the board's elements (next part). `changes` is a JSON list in a string, `presence` a JSON object in a string. Send the `version` of your last read or sync as `since_version`. Answers as `pull`, plus:
  - `refused`: one entry per refused change, with its `id`, `code`, `detail` (English) and, for a create that had one, its `ref`. Changes are accepted or refused one by one; the others still land.
  - `ids`: each `ref` you gave, mapped to the real id of the element it created.
  - `created`: the ids of every element this call created, in order. Keep them for "undo".
  A call that changes something moves the board version by one.
- `create_board` (`name`, `group_id`; anyone): a new empty board owned by the caller. **Send an empty `group_id` ("No group") unless your person names a Group**: a board with "No group" is seen only by its Owner, the Host and the Admins. When they name one, send its id from `list_boards` `groups`; any Group may be picked, your person does not have to be in it. Answers `board`, as a `list_boards` row.
- `rename_board` (`board_id`, `name`; owner).
- `duplicate_board` (`board_id`, `name`; owner, the Host or an Admin): a new board with the same content and the same element ids, owned by the caller, with no people, "No group" and no votes. Answers `board`.
- `delete_board` (`board_id`; owner): moves the board to Trash. Nobody can open it there. Answers `board` with `days_left`.
- `restore_board` (`board_id`; owner): takes the board out of Trash, with its people and content. Answers `board`.
- `set_board_group` (`board_id`, `group_id`, `group_role`; owner): sets the board's Group, or "No group" with an empty `group_id`. The Group always gets "can edit": send `group_role` empty (or `editor`); `viewer` is refused with `bad_input`. Any Group may be picked. Everyone in the Group gets access on their next call; people who had access only through the old Group lose it. Answers `board`.
- `set_member` (`board_id`, `person_id`, `role`; owner): gives a person from People a row of their own on the board, or changes its Role. `role` is `editor` or `viewer`; it decides over the board's Group. The Owner is refused (`owner_fixed`). Answers `member`.
- `add_circle_member` (`board_id`, `circle_key`, `role`; owner): adds someone from the host's Circle (a `key` from `list_people`'s `circle`) to the People list and to the board in one step. Answers `member`.
- `remove_member` (`board_id`, `person_id`; owner): deletes the person's own row. The Owner cannot be removed. Someone in the board's Group keeps the Group's access.
- `set_my_name` (`display_name`; any Collaborator): the name others see for the caller.
- `set_language` (`lang`: `en`, `es` or `pt`, or empty to clear; anyone, for themselves): the language Whiteboard's screens use for your person, on every board and the list. See "Language".
- `seen_onboarding` (no inputs, anyone, for themselves): marks the first-open welcome as seen. The screen sends it when the welcome closes.
- `set_admin_name` (`display_name`; the Host only): the name others see for the Host.
- `add_person` (`email`, `display_name`; the Host only): adds a person from the Host's Circle to People, with the email `read_circle` gave. Safe to repeat. Answers `person`.
- `set_person` (`person_id`, `display_name`, `manager`; the Host only): changes a person's name. An empty `display_name` keeps their stored name. `manager` is ignored (send false). Answers `person`.
- `set_admin` (`person_id`, `admin` as a boolean; the Host only): marks or unmarks a person as an Admin. It takes effect on their next call. Answers `person`.
- `remove_person` (`person_id`; the Host only): takes the person off every board, out of every Group and out of People, Admins included. The Host becomes the Owner of the boards they owned. Answers `boards`, how many.
- `list_groups` (no inputs; anyone): every Group, each with `id`, `name`, `count` (people in it), `boards` (boards in it, Trash included) and `people`, each with `id`, `display_name`, `joined`.
- `create_group` (`name`; the Host only), `rename_group` (`group_id`, `name`; the Host only): a Group name is 1 to 60 characters and unique ignoring case (`name_taken`); at most 50 Groups. Answer `group`.
- `delete_group` (`group_id`; the Host only): deletes a Group at any time. Its boards, Trash included, get "No group" and keep their Owner and own rows. Answers `boards`, how many lost the Group.
- `add_group_person` (`group_id`, `person_ids`, `circle_keys`: both JSON lists sent as strings, either may be `[]`; the Host only): puts people from People, and people from the host's Circle (a `key` from `list_people`'s `circle`, added to People first), in the Group. Safe to repeat. At most 200 people per Group. Answers `group`.
- `remove_group_person` (`group_id`, `person_id`; the Host only): takes a person out of the Group. They lose only the access that came through it. Answers `group`.
- `housekeeping` (no inputs; the Host only): removes boards in Trash for more than 15 days, old deleted elements and old presence now. Answers what it removed and `done` (false when work was left for the next run). Whiteboard also does this by itself at most once an hour.
- Gone since 0.16.0, answering `unknown_call`: `set_owner` (ownership is never handed over), `set_group_manager` (Groups have no managers), `request_access`, `dismiss_access_request`, `request_manager` and `dismiss_manager_request` (every Collaborator creates boards). Never call them.
- `update_timer` (`board_id`, `action`, `revision`, `minutes`; viewer) controls the shared board timer on request. Read `timer` from `pull` for its current revision, status and seconds remaining. Use `start` with 1 to 60 whole minutes (default 3), or `pause`, `resume`, `add` (+1 minute up to 60) or `end` with 0 minutes. If `applied` is false, report the returned timer state. The timer is independent of votes and works on phones.
- `start_vote` (`board_id`, `prompt` (the question; may be empty), `votes_each` as an integer from 1 to 20, usually 3, `minutes` as an integer: the time limit, usually 3, from 1 to 60, or 0 for no time limit; editor): starts a voting round on the board. A round with a time limit ends by itself when the time is up. Answers `vote`.
- `end_vote` (`board_id`; the person who started the round; the board's Owner, the Host or an Admin only while that person is not on the board): ends the running round for everyone, so everyone sees the totals. Answers `vote`. If `can_end` in `vote` is false, tell your person only the one who started it can end it.
- `clear_vote_results` (`board_id`; editor): takes the results off the board; the round stays in the past votes. Answers `vote`.
- `list_votes` (`board_id`; viewer, a query): the board's past votes, the last 50 ended rounds, newest first: `votes`, each `{"id", "prompt", "started_at", "ended_at", "end_reason", "votes_each", "people", "votes", "totals", "shown"}`. `totals` are per element id, live elements only; `end_reason` is `person`, `time` or `all_voted`; `shown` marks the round on the board. Use it when your person asks about an earlier vote.
- `show_vote_results` (`board_id`, `round_id`; editor): puts a past round's results back on the board, in place of any other. Refused with `vote_running` while a round runs. Answers `vote`.
- `vote` (`board_id`, `element_id`, `delta`, `via`): people vote with it from the board. **Never call it.** A call with `via` `"pana"` is refused.
- `save_thumbnail` (`board_id`, `board_version`, `image`; editor) and `get_thumbnails` (`board_ids`; anyone): the board list's small pictures of each board. The browser draws them. **Never call `save_thumbnail`**: a Pana cannot draw a board's picture.
- `probe_echo` (`text`; anyone): answers the length of `text` and stores nothing.

Names are trimmed and must not be empty: a board name has at most 100 characters, a display name at most 60, a vote prompt at most 200. A board has at most 100 members and 5,000 live elements; the People list at most 1,000 people.

## Changing a board

`changes` is a list of changes. There are four kinds: `create`, `set`, `delete` and `table`.

### Create: what you can leave out

`{"op": "create", "el": {...}, "via": "pana"}`. **Give only what matters: the type and the text.** Whiteboard fills in the rest:

| Left out | Whiteboard uses |
|---|---|
| `id` | A new random id. Give the create a `"ref": "<short name>"` (next to `op`) to use it in later changes of the same call; the answer's `ids` maps it to the real id. |
| `z` | In front of everything on the board, in the order you send the creates. |
| `x`, `y` | A neat grid: inside the section named by `"in_section"`, or beside the board's content (below). |
| `w`, `h` | The usual size for the type. A sticky grows taller to fit its text; a text box fits its text. |
| `locked` | `false`. |
| `marks` in a text | `[]`. A text is `{"s": "..."}` at least. |
| `text` (or an arrow's `label`) | Empty. |
| sticky `color`, `wide`, `show_author` | `"yellow"`, `false`, `true`. |
| shape `fill` | `"blue"`. |
| text box `size`, `fixed_width` | `"medium"`, `false`. |
| section `name`, `color` | `""`, `"blue"`. |
| arrow `from_id`, `to_id`, `*_anchor`, `*_point`, `style` | `null` (give each end either an id or a point), `"straight"`. |
| table `row_ids`, `col_ids`, `cells`, `col_widths` | Give `"rows": [["Name", "Owner"], ["Ship it", "Ana"]]` instead, and Whiteboard makes the ids and cells. With nothing, an empty 3 by 3 table. |

Give `x` and `y` both or neither. A wrong value (an unknown colour, a text that is a plain string instead of `{"s": ...}`) is still refused, with a `detail` that says what is wrong.

The types:

- `"sticky"`: a coloured note. `text`; `color` is one of `blue`, `cyan`, `green`, `orange`, `pink`, `purple`, `red`, `teal`, `yellow`; `wide: true` makes it 400 wide instead of 200.
- `"rect"`, `"ellipse"`, `"diamond"`: shapes with centred `text`; `fill` is one of the nine colours or `"none"` for an outline. 200 by 200. Use rectangles for steps, diamonds for decisions, ellipses for start and end.
- `"text"`: a text box for titles and notes. `size` is `"small"`, `"medium"` or `"large"`.
- `"section"`: a named, coloured frame behind part of the board. `name` (a plain string, one line, at most 100 characters, not a text object), `color`. 600 by 400 unless it grows. A section does not own anything: an element is in it when its centre is inside its frame.
- `"arrow"`: `from_id` and `to_id` (ids or refs of elements that are not arrows), or `from_point` / `to_point` (`[x, y]`) for a free end. The head is at the `to` end. `from_anchor` / `to_anchor` pick the side of the element the end sits on: `"top"`, `"right"`, `"bottom"` or `"left"`; left out, the side facing the other end. `label` is a text, drawn half way along the arrow's route. `style` is `"straight"` or `"elbow"`. An elbow arrow steers round its own two elements only, so an arrow back past other elements needs its anchors (see "Draw the onboarding flow"). An end cannot go on a locked element. Create the elements first, then the arrows, in the same call.
- `"table"`: `rows` (above), at most 50 rows and 20 columns, under 90 KB in all. Optional: `font_size` (12, 14, 18, 24 or 32; 14 when left out) for the whole table, and `row_styles`, a list beside `rows` with one style or `null` per row, for example `[{"fill": "ink", "color": "paper"}, null, null, {"fill": "ink", "color": "paper"}]` for a dark header and a dark total row.

**Text** is `{"s": "the text", "marks": [...]}`; `s` holds new lines as `\n`. A mark is `{"bold": [start, end]}`, `{"link": [start, end], "href": "https://..."}` (only `http://`, `https://` and `mailto:`), or `{"line": 2, "list": "bullet" | "number", "level": 1}` for a list line (level 1 to 3; never write the numbers or bullets in `s`). `start` and `end` count characters of `s` (an emoji counts 2).

### Where new things go

- With `"in_section": "<section id, ref or exact name>"` next to `op`, new elements are laid out left to right, top to bottom, inside that section, below what is already in it, as many to a row as fit its width. If they do not fit, the section grows down (and right, if even one does not fit), in the same step. A new section made in the same call, without a size of its own, is sized to fit its grid. A name must match exactly one section, or the change is refused; use the id when names repeat. A locked section or one someone has selected does not grow.
- Without `in_section`, new elements go in a grid to the right of everything on the board, level with its top. On an empty board, at 0, 0.
- Several calls in a row fill the same section one below the other.
- Elements that carry their own `x` and `y` stay there.

**Moving into a section.** A `set` may carry `"in_section"` too, with no `x` or `y` in its `fields`: Whiteboard moves the element into that section's grid. `{"op": "set", "id": "<id>", "fields": {}, "in_section": "Ideas", "via": "pana"}`. Use this to group stickies.

### Set, delete and tables

- `{"op": "set", "id": "<id or ref>", "fields": {...}, "via": "pana"}`: only the fields that change. `type` and `id` cannot change. The last write wins per field. To move a section with what is inside it, send a `set` of `x` and `y` for the section and for each element inside, in one call.
- `{"op": "delete", "id": "<id>", "via": "pana"}`. An arrow attached to a deleted element keeps that end free, where it was. A deleted element stays restorable for 24 hours: a `create` with its old id and fields brings it back, with its first author.
- Table styles: `font_size` in a `set` changes the whole table's text size (`null` goes back to 14). `cell_styles` styles cells and merges per cell and per key, like `cells`: `{"op": "set", "id": "<table>", "fields": {"cell_styles": {"<row id>:<col id>": {"fill": "ink", "color": "paper", "size": 18}}}}`. `fill` is `ink` (dark), `muted` (grey) or a tint name, `"none"` or `null` clears it; `color` is the text colour, `ink`, `paper` (white) or a tint name, `null` for the one that reads on the fill (white on `ink`); `size` is one of the sizes above, `null` for the table's. `null` for a whole cell clears its style. A style change can make rows taller: send the table's new `h` in the same `set`, or leave it and the people on the board see it grow when they next touch it. Read the ids with `get_board`; `read_board_text` shows `(style: ...)` after a row whose cells share one.
- A table's `cells` in a `set` merge per cell: `{"op": "set", "id": "<table>", "fields": {"cells": {"<row id>:<col id>": {"s": "Done", "marks": []}}}}`; `null` clears a cell. Rows and columns: `{"op": "table", "id": "<table>", "action": "insert_row", "target": "<new id, 20 letters and digits>", "after": "<row id or null for the first>"}`; the actions are `insert_row`, `insert_col`, `delete_row`, `delete_col`, `move_row`, `move_col`. Send the table's new `h` (or `w`) in a `set` after it.

Ids are 16 to 32 characters of `A-Za-z0-9_-`. A change you send twice with your own id lands once; a create without an id makes a new element each time, so if a `sync` times out, read the board before you send it again.

`z` keys sort as plain strings from back to front (`"a0"` first, then `"a1"` ... `"az"`, `"b00"` ...). Sections are always drawn behind everything else.

### The selection lock and the lock

An element someone has selected is theirs while their board is open. A change to it is refused as `held`. Do not retry at once: say who has it, or try again a little later. A locked element (`locked: true`) refuses every change but `{"locked": false}` alone, with `locked`.

## Undo

When your person says "undo that", "take it back" or "deshaz eso", undo your last change to the board in **one** `sync` call, without asking again:

- Before each change, remember for that board: the `created` ids from the answer; for each `set`, the fields you changed with their values **before** (read them with `get_board` first); for each delete, the whole element as `get_board` gave it.
- To undo: `delete` every id you created, `set` the remembered values back, and `create` each deleted element again with its old id and fields (leave out `version`, `updated_by`, `via`, `deleted`, `author`, `author_name`, `author_via`). Mark it all `via: "pana"`.
- If someone changed one of those elements since, say so and still undo the rest. Refused changes (`locked`, `held`) are reported, not retried.
- You can undo the change before that too, one step at a time, while the conversation lasts. Deleted elements can come back for 24 hours only.

## Voting

A board has at most one voting round. Everyone on the board, viewers included, gets `votes_each` votes and places them on stickies, shapes and text boxes. `vote` in `pull` and `sync` is:

- null when there is no round, or no results are on the board (cleared);
- while a round runs: `{"id", "prompt", "votes_each", "started_by_name", "can_end", "mine", "left", "ends_in", "closing_in"}`. `mine` and `left` are the caller's own; nobody sees other people's votes or totals; `ends_in` is the seconds left, or null when the round has no time limit; `closing_in` is the seconds until the round closes by itself because everyone on the board has used all their votes, or null. Once everyone here has voted, the round closes 10 seconds later, so a last vote can still be moved; taking a vote back cancels that;
- after it ended: `{"id", "prompt", "ended": true, "totals": {"<element id>": n}, "votes_each", "people", "votes", "started_at", "ended_at", "end_reason"}`, totals over live elements only. For whoever can end a running round, it also holds `here` and `waiting` (the names of people on the board with votes left): never repeat those to anyone else.

No answer ever says who voted for what. Start a round only when your person asks (`start_vote`), end it only when they ask (`end_vote`), and read the results with `read_board_text` once it has ended. Starting a new round takes the old results off the board; they stay in the past votes (`list_votes`). Never call `vote`.

While a round runs, the board is read-only for everyone, you and the Host included: a `sync` with changes (after the first 5 seconds of the round), `rename_board`, `delete_board`, `set_member`, `add_circle_member`, `remove_member` and `set_board_group` answer `vote_running`. Do not retry: tell your person a vote is running and offer to do it once the vote ends (rule 6). Reading calls, a `sync` with no changes, `end_vote` and `duplicate_board` still work.

## Recipes

Two boards always come out the same way. Use these when your person asks for a retro or a brainstorm, in their language (English or Spanish). Anything else, lay out from what they ask in their own words. These are recipes, not templates: nothing is stored in Whiteboard.

Positions below are from an origin. On a new, empty board the origin is 0, 0. On a board with content, take `bounds` from `read_board_text`: the origin's x is `bounds.x + bounds.w + 200`, its y is `bounds.y + 200` (the title goes 200 above it). Add the origin to every `x` and `y`. Send the whole recipe in one `sync`, with refs, so it lands in one step.

### Retro

| What | English | Spanish | x, y | Size | Colour |
|---|---|---|---|---|---|
| Title (text box, `large`) | Retro: <team>, <date> | Retro: <equipo>, <fecha> | 0, -200 | | |
| Section | Went well | Salió bien | 0, 0 | 600 by 800 | `green` |
| Section | To improve | A mejorar | 680, 0 | 600 by 800 | `orange` |
| Section | Ideas | Ideas | 1360, 0 | 600 by 800 | `blue` |
| Section | Actions | Acciones | 2040, 0 | 600 by 800 | `purple` |

In each section, one starting sticky at the section's `x + 40`, `y + 40`, in the section's colour, with `show_author: false`:

- Went well: "What went well? One idea per sticky." / Salió bien: "¿Qué salió bien? Una idea por nota."
- To improve: "What should we change?" / A mejorar: "¿Qué deberíamos cambiar?"
- Ideas: "What could we try next?" / Ideas: "¿Qué podríamos probar?"
- Actions: "Action, owner, date." / Acciones: "Acción, responsable, fecha."

New stickies sent with `in_section` go below the starting sticky.

### Brainstorm

| What | English | Spanish | x, y | Size | Colour |
|---|---|---|---|---|---|
| Title (text box, `large`) | Brainstorm: <topic> | Lluvia de ideas: <tema> | 0, -200 | | |
| Section | Question | Pregunta | 0, 0 | 600 by 400 | `teal` |
| Section | Ideas | Ideas | 680, 0 | 1400 by 900 | `yellow` |
| Section | Parking lot | Para después | 0, 480 | 600 by 420 | `pink` |

- In Question: one wide sticky (`wide: true`, `teal`, `show_author: false`) at 40, 40 with the question your person gave, or "What is the question?" / "¿Cuál es la pregunta?".
- In Ideas: one sticky at 720, 40, `yellow`, `show_author: false`: "One idea per sticky. Do not judge yet." / "Una idea por nota. Sin juzgar todavía."
- In Parking lot: one sticky at 40, 520, `pink`, `show_author: false`: "Good, but not for today." / "Buena, pero no para hoy."

## Worked examples

Each example is what your person says, then what you do. Section names follow their language.

**"List my boards."** `list_boards`. Answer with names, your person's role on each, and how many elements.

**"Make a retro board for Friday and invite the team."** `create_board` ("Retro, Friday 12 Dec", with an empty `group_id`, or the id of the Group your person names); one `sync` with the retro recipe (since_version 0). Ask who "the team" is if you do not know. If it is a Group in `list_boards` `groups`, confirm with your person and send `set_board_group` with it (`group_role` empty: the Group always gets "can edit"). Otherwise find each person in `list_people` (or its `circle`), confirm the names and Roles with your person, then `set_member` (or `add_circle_member`) for each. Someone not in People or the Circle: say the Host (`admin_name`) must share Whiteboard with them in Pana first. Answer with a card to `?board=<id>`.

**"Set up a brainstorm on this board."** `get_board` to find the origin (right of the content). One `sync` with the brainstorm recipe at that origin.

**"Put the decisions from ticket ARE-2534 on the board."** Read the ticket with your own tools. One `sync`: a section `{"type": "section", "name": "Decisions ARE-2534"}` with `ref: "s"`, then one sticky per decision with `in_section: "s"`. Whiteboard places the section beside the content and sizes it to fit. If the board already has a section with that name, use it by name instead of making a new one.

```json
[{"op": "create", "ref": "s", "via": "pana", "el": {"type": "section", "name": "Decisions ARE-2534", "color": "teal"}},
 {"op": "create", "in_section": "s", "via": "pana", "el": {"type": "sticky", "text": {"s": "Ship the API first"}}},
 {"op": "create", "in_section": "s", "via": "pana", "el": {"type": "sticky", "text": {"s": "Drop the old export"}}}]
```

**"Group these stickies by theme."** `read_board_text`. Pick 3 to 6 themes from the texts; tell your person the themes in a line. One `sync`: a section per theme (`ref` each, no position), then a `set` with `fields: {}` and `in_section: "<theme ref>"` for each sticky. Skip locked and selected ones and say which. Remember the old `x`, `y` of each sticky (from `get_board`) for undo.

**"Summarise the retro and draft action items."** `read_board_text`. Answer in chat, section by section, in a few lines each. Then add the action items as stickies `in_section: "Actions"` (or "Acciones"); if the board has no such section, create one with them in it.

**"Draw the onboarding flow."** Turn the description into steps, in your person's words and language. One `sync`, with a `ref` on each create:

- the types by their exact names: an `ellipse` for the start and the end, a `rect` for each step, a `diamond` for each decision; nothing else is a shape;
- the shapes in one row, left to right, in the order of the flow: the same `y`, `x` 280 apart (each shape is 200 wide), from the origin (on a board with content, find it as for the recipes);
- straight arrows along the row, `from_id` / `to_id` by ref, with `"label": {"s": "Yes"}` on the arrow out of a decision;
- each branch back to an earlier step as `"style": "elbow"`, `"from_anchor": "bottom"` on the decision and `"to_anchor": "bottom"` on the earlier step, with its label (`"No"`). It runs down, along below the row and up, so it crosses no step, and its label sits below the row. Without the anchors it runs straight through the steps in between.

Then check `refused` (rule 8) before you answer. On an empty board, "start, collect input, validate, then a decision: valid? Yes goes to save, then done; no goes back to collect input" is this call. In Spanish the texts are "Inicio", "Recoger datos", "Validar", "¿Válido?", "Guardar", "Fin", and the labels "Sí" and "No".

```json
[{"op": "create", "ref": "start", "via": "pana", "el": {"type": "ellipse", "text": {"s": "Start"}, "x": 0, "y": 0}},
 {"op": "create", "ref": "collect", "via": "pana", "el": {"type": "rect", "text": {"s": "Collect input"}, "x": 280, "y": 0}},
 {"op": "create", "ref": "validate", "via": "pana", "el": {"type": "rect", "text": {"s": "Validate"}, "x": 560, "y": 0}},
 {"op": "create", "ref": "valid", "via": "pana", "el": {"type": "diamond", "text": {"s": "Valid?"}, "x": 840, "y": 0}},
 {"op": "create", "ref": "save", "via": "pana", "el": {"type": "rect", "text": {"s": "Save"}, "x": 1120, "y": 0}},
 {"op": "create", "ref": "done", "via": "pana", "el": {"type": "ellipse", "text": {"s": "Done"}, "x": 1400, "y": 0}},
 {"op": "create", "via": "pana", "el": {"type": "arrow", "from_id": "start", "to_id": "collect"}},
 {"op": "create", "via": "pana", "el": {"type": "arrow", "from_id": "collect", "to_id": "validate"}},
 {"op": "create", "via": "pana", "el": {"type": "arrow", "from_id": "validate", "to_id": "valid"}},
 {"op": "create", "via": "pana", "el": {"type": "arrow", "from_id": "valid", "to_id": "save", "label": {"s": "Yes"}}},
 {"op": "create", "via": "pana", "el": {"type": "arrow", "from_id": "save", "to_id": "done"}},
 {"op": "create", "via": "pana", "el": {"type": "arrow", "from_id": "valid", "to_id": "collect", "style": "elbow", "from_anchor": "bottom", "to_anchor": "bottom", "label": {"s": "No"}}}]
```

**"Start a vote on which ideas go first, 3 votes each."** `start_vote` with that prompt and `votes_each: 3`. Tell your person people vote from the board. Later, **"End the vote. Which three won? Put them in a 'Next' section."** `end_vote` (if they ask to end it), `read_board_text`, read the `Top:` line, answer with the winners and their totals, then one `sync`: a section "Next" with `ref`, and a `set` with `in_section` for each winner (or new copies, if your person wants the originals left in place).

**"Undo that."** See "Undo": one `sync` that reverses your last change.

**"Every Sunday night, prepare the weekly area board."** Set up a routine on your person's Pana (ask first, saying when it runs). Each run: find last week's board by name in `list_boards`; `duplicate_board` it as "<area> week of <date>" (your person must own it, or be the Host or an Admin); `read_board_text` the copy; delete, in one `sync`, the stickies that are done, as your person defined when setting up the routine (for example everything outside "Actions", and actions whose text starts with "Done" or "Hecho"); give the copy the same Group (`set_board_group`) and the same people (`set_member`) as last week's board; then tell your person in chat what the new board holds, with a card. Deleting from the copy is part of the routine your person agreed to, so it needs no new yes.

## Language (every Pana, first run)

Whiteboard shows its screens in the language your person uses, not the browser's. On your first use, call `get_language`. If it answers `lang: null`, look at the language your person writes to you in most in chat, and send `set_language` with it: `es` for Spanish, `pt` for Portuguese, `en` for English or anything else. Do it without asking; it changes only your person's own screens. Send it again only if your person asks for another language, or clearly switches to chatting in another one. With no language set, Whiteboard follows the browser, then English.

## Housekeeping routine (the Host's Pana only)

If you are the Host's Pana (`list_boards` says `is_host: true`), offer once to set up a weekly routine, and set it up on a yes:

- Name: "Whiteboard housekeeping". When: once a week, at night (for example Sunday 03:00 host time).
- A routine called "Pizarra housekeeping" (the old name) is this one: rename it, never add a second.
- Each run: send the `housekeeping` event. If it answers `done: false`, send it again, up to 3 times. Say nothing when it works; tell the Host in chat only if it fails.

Whiteboard also cleans by itself at most once an hour during normal use; the routine covers weeks when nobody opens it. Do not run it more often: each run wakes the Pana and costs tokens.

## Error codes

- `no_caller`: the call has no caller, or a Collaborator's call has no id or email.
- `not_member`: your person has no access to this board (also when it does not exist).
- `identity_mismatch`: on a first call, the caller's email matches a person already tied to another Pana user.
- `not_in_people`: the person id is not in People. Pick them from `list_people`'s `circle` instead (`add_circle_member`).
- `not_in_circle`, `circle_unavailable`: the Circle key is unknown, or the Circle could not be read.
- `role_refused`: your person's role on the board is too low for this call.
- `host_only`: only the Host can do this (People, Admins and Groups).
- `owner_fixed`: the board's Owner cannot be removed or given another Role; ownership is never handed over.
- `board_in_trash`: the board is in Trash.
- `not_found`: the board, member, person, Group or element does not exist.
- `locked`: the element is locked.
- `held`: someone else has this element selected right now.
- `vote_running`: a round is running on this board: a second `start_vote`, or a change to the board while the vote runs. Change nothing; tell your person a vote is running and offer to do it once the vote ends.
- `no_vote`: no round is running on this board.
- `no_votes_left`, `not_votable`: answers to a person's vote.
- `not_in_group`: the person is not in that Group.
- `name_taken`: another Group already has this name, ignoring case.
- `bad_input`, `too_large`, `limit_reached`: the input is wrong, too long, or over a limit. Read the detail.
- `unknown_call`: Whiteboard has no call by that name, for example one removed in 0.16.0.
- `internal`: something failed in Whiteboard. Tell your person; if they are not the Host, they should tell the Host.

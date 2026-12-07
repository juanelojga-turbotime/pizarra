---
name: Pizarra
description: Pizarra, a shared whiteboard trick meant to replace FigJam for the team. Release 0.2.1 has boards, the People list, managers, owners, editors and viewers, and an empty canvas to move around in; nothing can be drawn on a board yet. Code lives in GitHub repo juanelojga-turbotime/pizarra (branch release/next). Use it when Juan mentions Pizarra, the whiteboard, a board, its members or the People list.
---

# Pizarra

Release 0.2.1 is the **skeleton**, with the roles of the MVP. Managers create boards and choose who may use each one. Members open a board and pan and zoom an empty canvas. There are no stickies or other elements yet, so a board's element list is always empty for now. The probe of 0.1.1 is still there, at `?probe=1`.

## People and roles

- The **admin** is the person whose Pana runs Pizarra (Juan). The admin sees every board and can do everything on it.
- The **People list** holds everyone who may use Pizarra on this Pana, by email. A guest joins it on their first visit; the admin can also add people by hand or from their Circle. Only the admin changes it.
- A **manager** is a person in the People list with the manager mark. Only managers and the admin create boards.
- Each board has one **owner**: the manager who created it (an admin board has none). The owner renames the board, adds and removes members, and can hand the board to another manager. The old owner stays as an editor.
- An **editor** will be able to change the board's content; a **viewer** can only look.
- A guest's email is matched trimmed and in lower case. Their Pana user id is tied to their People row on their first call. A call from the same email with another id, or from the same id with another email, gets `identity_mismatch`; the admin fixes it by removing the person from the People list and adding them again.

## Calls

Every call answers one JSON object. A failure is `{"ok": false, "error": "<code>", "detail": "<English sentence>"}`. Read the detail; do not retry a refused call unchanged. Query parameters are strings.

### Queries

- `list_boards` (no inputs, anyone): `boards`, each with `id`, `name`, `role` (`admin`, `owner`, `editor` or `viewer`), `updated_at` (Unix seconds), `element_count`; newest first. All boards for the admin, only their own boards for a guest. Also `is_admin`, `is_manager`, `admin_name` and `my_name` (null until the guest has given a name).
- `get_board` (`board_id`, `cursor`; viewer): one page of the board's elements. Send an empty `cursor` first, then the `next_cursor` of each answer until it is null. Answers `board` (`id`, `name`), `role`, `as_of`, `elements`, `next_cursor`.
- `list_members` (`board_id`; viewer): `members`, the admin row first (`admin: true`), then the owner (`owner: true`), then the rest by name. Each has `email`, `display_name`, `role`, `manager`, `joined`. Also `me`: the caller's email, or `"admin"`.
- `list_people` (no inputs; managers, and owners of a live board): `people`, each with `email`, `display_name`, `joined`. The admin also gets `manager`, `source` (`visit` or `circle`) and `seen_at`.
- `read_circle` (no inputs; admin only): the admin's Circle from the Panas trick, as `people` with `display_name`, `email`, and `listed` (already in the People list). Fails with `circle_unavailable` when the Circle cannot be read.
- `overview` (no inputs; admin only): a cheap health check for Backstage: `trick`, `version`, `schema_version`, `boards`, `elements`, `db_bytes`.
- `probe` (no inputs, anyone): what the platform gives this call. For checking the platform only.

### Events

- `create_board` (`name`; manager or admin): a new empty board. Answers `board`.
- `rename_board` (`board_id`, `name`; owner).
- `set_member` (`board_id`, `email`, `role`; owner): adds a person from the People list to the board, or changes their role. `role` is `editor` or `viewer`. Answers `member`.
- `remove_member` (`board_id`, `email`; owner). The owner cannot be removed.
- `set_owner` (`board_id`, `email`; owner): hands the board to another member who is a manager.
- `set_my_name` (`display_name`; any guest): the name others see for the caller.
- `set_admin_name` (`display_name`; admin only): the name others see for the admin.
- `set_person` (`email`, `display_name`, `manager`; admin only): adds a person to the People list, or changes their name and manager mark. `manager` is a boolean. For a person already listed, an empty `display_name` keeps their stored name.
- `remove_person` (`email`; admin only): takes the person off every board and out of the People list. Boards they owned go back to the admin.
- `probe_echo` (`text`; anyone): answers the length of `text` and stores nothing.

Names are trimmed and must not be empty: a board name has at most 100 characters, a display name at most 60. A board has at most 100 members; the People list at most 1,000 people.

## Error codes

- `no_caller`: the call has no caller, or a guest call has no id or email.
- `not_member`: the guest is not on this board (also when it does not exist).
- `identity_mismatch`: the email is tied to another Pana user, or this Pana user is tied to another email.
- `not_manager`: only managers can do this (create a board, or receive one).
- `not_in_people`: the email is not in the People list. Ask the admin to add it first.
- `circle_unavailable`: the Circle could not be read.
- `role_refused`: the caller's role on the board is too low for this call.
- `admin_only`: only the admin can do this.
- `owner_fixed`: the owner's role cannot be changed or removed; hand the board over first.
- `board_in_trash`: the board is in Trash.
- `not_found`: the board, member or person does not exist.
- `bad_input`, `too_large`, `limit_reached`: the input is wrong, too long, or over a limit.
- `internal`: something failed in Pizarra. Tell Juan.

Later releases add `locked`, `held`, `vote_running`, `no_vote`, `no_votes_left` and `not_votable`; no call answers them yet.

## Rules for any Pana using Pizarra

- Keep every input field under about 100 KB. Each field travels in its own environment variable, and Linux refuses one over 128 KiB.
- Ask Juan before anything outward-facing. Adding or removing a member or a person, a manager mark or a new owner changes who can see or run a board, so do it only when Juan asks, with the exact email and role.
- Reading calls (`list_boards`, `get_board`, `list_members`, `list_people`, `overview`) are safe when Juan asks how Pizarra or a board is doing.

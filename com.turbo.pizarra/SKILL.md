---
name: Pizarra
description: Pizarra, a shared whiteboard trick meant to replace FigJam for the team. Release 0.2.0 has boards, members and roles, and an empty canvas to move around in; nothing can be drawn on a board yet. Code lives in GitHub repo juanelojga-turbotime/pizarra (branch release/next). Use it when Juan mentions Pizarra, the whiteboard, a board or its members.
---

# Pizarra

Release 0.2.0 is the **skeleton**. The host can create and rename boards and choose who may use each one. Members open a board and pan and zoom an empty canvas. There are no stickies or other elements yet, so a board's element list is always empty for now. The probe of 0.1.1 is still there, at `?probe=1`.

## People and roles

- The **host** is the person whose Pana runs Pizarra. The host is editor on every board, and only the host can create boards.
- A **member** is a guest added to one board by email, as `editor` or `viewer`. A viewer can look; an editor can also rename the board and manage its members.
- A guest's email is matched trimmed and in lower case. Their Pana user id is tied to the member row on their first call to that board. A call from the same email with another id gets `identity_mismatch`; an editor fixes it by removing the person and adding them again.

## Calls

Every call answers one JSON object. A failure is `{"ok": false, "error": "<code>", "detail": "<English sentence>"}`. Read the detail; do not retry a refused call unchanged. Query parameters are strings.

### Queries

- `list_boards` (no inputs, anyone): `boards`, each with `id`, `name`, `role`, `updated_at` (Unix seconds), `element_count`; newest first. All boards for the host, only their own boards for a guest. Also `is_host` and `host_name`.
- `get_board` (`board_id`, `cursor`; viewer): one page of the board's elements. Send an empty `cursor` first, then the `next_cursor` of each answer until it is null. Answers `board` (`id`, `name`), `role`, `as_of`, `elements`, `next_cursor`.
- `list_members` (`board_id`; editor): `members`, the host row first (`host: true`, cannot be removed), then `email`, `display_name`, `role`, `joined`. Also `me`: the caller's email, or `"host"`.
- `overview` (no inputs, host only): a cheap health check for Backstage: `trick`, `version`, `schema_version`, `boards`, `elements`, `db_bytes`.
- `probe` (no inputs, anyone): what the platform gives this call. For checking the platform only.

### Events

- `create_board` (`name`; host only): a new empty board. Answers `board`.
- `rename_board` (`board_id`, `name`; editor). Answers `board`.
- `set_host_name` (`display_name`; host only): the name members see for the host.
- `set_member` (`board_id`, `email`, `display_name`, `role`; editor): adds a member, or changes their name and role. `role` is `editor` or `viewer`. Answers `member`.
- `remove_member` (`board_id`, `email`; editor): removes a member. The host cannot be removed.
- `probe_echo` (`text`; anyone): answers the length of `text` and stores nothing.

Names are trimmed and must not be empty: a board name has at most 100 characters, a display name at most 60. A board has at most 100 members.

## Error codes

- `no_caller`: the call has no caller, or a guest call has no id or email.
- `not_member`: the guest is not on this board (also when it does not exist).
- `identity_mismatch`: the email is tied to another Pana user.
- `role_refused`: the caller's role on the board is too low for this call.
- `host_only`: only the host can do this.
- `board_in_trash`: the board is in Trash.
- `not_found`: the board or member does not exist.
- `bad_input`, `too_large`, `limit_reached`: the input is wrong, too long, or over a limit.
- `internal`: something failed in Pizarra. Tell Juan.

## Rules for any Pana using Pizarra

- Keep every input field under about 100 KB. Each field travels in its own environment variable, and Linux refuses one over 128 KiB.
- Ask Juan before anything outward-facing. Adding or removing a member changes who can see a board, so do it only when Juan asks, with the exact email and role.
- Reading calls (`list_boards`, `get_board`, `list_members`, `overview`) are safe when Juan asks how Pizarra or a board is doing.

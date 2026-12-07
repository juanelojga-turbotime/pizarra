---
name: Pizarra
description: Pizarra, a shared whiteboard trick meant to replace FigJam for the team. Release 0.1.1 is a probe that checks the platform; the whiteboard itself is not built yet. Code lives in GitHub repo juanelojga-turbotime/pizarra (branch release/next). Use it when Juan mentions Pizarra, the whiteboard or the probe.
---

# Pizarra

Release 0.1.1 is a **probe**, not the whiteboard yet. Its screen checks what Pana gives the trick: who is calling, the size limit of one field, messages from the app, language, theme, paste, keys and the leave warning. Juan works through it and copies a report. There are no boards and no board calls yet. Do not try to create or read boards.

## Calls

Every call answers one JSON object. A failure is `{"ok": false, "error": "<code>", "detail": "<English sentence>"}`. Read the detail; do not retry a refused call unchanged.

### `overview` (query, no inputs, host only)

A cheap health check, used by Backstage. Answers `trick`, `version`, `schema_version`, `boards`, `elements` and `db_bytes`. A guest gets `host_only`.

### `probe` (query, no inputs, anyone)

What the platform gives this call:

- the caller: `role` (`owner` or `guest`), `caller_id`, `caller_email`, `caller_permission`;
- `trick_id` and `version`;
- the environment's size and the names of the `TRICK_*` variables, never their values;
- the Python and SQLite versions and the schema version;
- `install`: what `install.sh` was given (`got_trick_app_support`, `runs`).

The host also gets `app_support`, the data folder.

### `probe_echo` (event, anyone)

Input: `text` (string). Answers `length` (characters) and `encoded_bytes`. It stores nothing. It exists to measure the largest field that gets through.

## Rules for any Pana using Pizarra

- Keep every input field under about 100 KB. Each field travels in its own environment variable, and Linux refuses one over 128 KiB.
- Ask Juan before anything outward-facing. The probe changes nothing, so it is safe to call `overview` and `probe` when Juan asks how Pizarra is doing.

# Pizarra: Pana whiteboard trick spec

Status: draft for Juan, 3 Dec 2026. No code yet. Build prompts are in notes/pizarra-prompts.md.

## Goal

Replace our FigJam subscription for internal work and client workshops with Pizarra, a whiteboard trick. Each person hosts their own boards on their own Pana. People with Pana join through their own Pana. Everyone else watches the facilitator share their screen.

## Non-goals

- Not a product to sell. No billing, no signup flow.
- No public links. People without Pana watch through screen share.
- No images on boards.
- No AI features in the trick. Pana is the agent; the skill doc lets Pana read and lay out boards from chat.
- No comments in v1 (planned for v2).
- No PNG or JSON export. PDF only.
- Excalidraw is reference only: we copy its behaviour, never its code.

## How it works (plain words)

Pizarra is a trick on your Pana. The Backstage trick keeps its versions in a private GitHub repo picked in Backstage's settings. The repo is only Backstage's storage: you save, see history and roll back from Backstage. Guests never touch the repo: they use your live copy through Pana's trick sharing and always see the version you have installed. Teammates who want to host their own boards install Pizarra from the repo through Backstage. Your boards live in the trick's data folder on your Pana. To bring someone in, you share the trick with them through Pana's trick sharing and add them to a board with a role. Their Pana serves the board screen, and every call goes through the platform to your Pana with their email attached. Pizarra checks that email against the board's member list on every call. If your Pana is offline, your boards are offline.

## Roles (per board)

- Owner: whoever installed the trick. Everything on every board: create, delete, members, export.
- Facilitator: edits; starts and stops the timer; opens, reveals and resets voting; locks items; hides and reveals sections; manages that board's members; exports PDF.
- Editor: adds, edits and deletes content, places stamps, and votes. No timer, voting, lock, hide or member controls.
- Viewer: watches live, follows the presenter, sees the laser. Cannot edit or vote.
- Locked items: only facilitators and the owner can move, edit or unlock them.
- The same person can have different roles on different boards.

## v1 features

1. Canvas core: infinite canvas, pan, zoom, select, multi-select, move, resize, delete, copy and paste, undo and redo of your own changes only. Align and tidy up a selection into an even grid.
2. Objects: sticky notes, rectangle, ellipse, diamond, text, freehand pen, highlighter (see-through pen), eraser (removes a whole stroke at once).
   - Stickies: colours, two widths (square and wide), height grows as you type, font size stays readable. Author name shown small, with a toggle to hide it.
   - Text in stickies, shapes and text boxes: bold, strikethrough, bullet list, and links that open in a new tab.
3. Connectors: arrows that stay attached to any element (shapes, stickies, text, sections), with a label.
   - Quick-add: hovering a shape shows an arrow on each side; one click creates a connected copy with the same style. Hovering a sticky shows a plus that adds a neighbour sticky with no arrow.
4. Sections: named frames that move what is inside them. A facilitator can hide a section's contents and reveal them later.
5. Live collaboration: shared state, other people's cursors with names, a lock on text while someone types in it.
6. Boards and access: board list, member list with roles per board.
7. Workshop tools: dot voting (N votes per person, hidden until revealed) and a shared timer.
8. Presenting: follow the presenter, laser pointer.
9. Templates: save a selection or board as a template, duplicate a board. Built-in templates, all made of sections and stickies: Brainstorm (prompt area, free space for stickies, empty Clusters section), Meeting agenda, Retro, Four corners, SWOT.
10. PDF export: whole board, selection, or one section; one page per section; facilitators and owner only; downloads to their computer.

11. Stamps: thumbs up, thumbs down, star, question mark, check, and your own initial. Click to place one on anything. Hovering a stamp shows who placed it. Used for quick feedback, marking agenda items done, and status. Separate from voting rounds.

Later (v2): comments with threads; tables; mind map (add child and add sibling); links that open a board at a section; cursor chat and emoji reactions.

The v1 additions (stamps, quick-add, hide and reveal, tidy up, growing stickies, text formatting, highlighter, eraser, extra templates) come from six FigJam tutorial videos reviewed on 4 Dec 2026 (transcripts in research/figjam-videos/). Left out on purpose: images, PDFs and link previews on boards, washi tape, stickers, widgets, plugins, timer music, audio chat.

## Sync and presence

- Each element has a version. The board has a version counter. Last write wins per element.
- One `sync` call does everything: sends my changed elements, my cursor, and (when presenting) my viewport and laser points; returns elements changed since my last version plus everyone's presence.
- If nothing changed, `sync` returns "no change" immediately using the version number.
- Polling: every 1 s normally; every 500 ms for followers while a presentation is live; every 3 to 5 s when the tab is hidden.
- Cursors: rendered smoothly between updates, not jumping.
- Laser and presenter viewport: the presenter samples locally at 60 Hz and sends timestamped points each sync. Viewers render about 1.2 s behind, interpolate with a spline, and the laser fades as a trail.
- Text lock: while someone edits a sticky or text box, others see "<name> is editing" and cannot change its text. The lock expires if not renewed within a few seconds.
- Undo: kept in the browser, per person, only for that person's own changes.
- Fallback: if the load test fails, guests get follow mode only (no laser).

## Data model

SQLite in the trick's data folder, plus a small presence file per board.

- boards(id, name, owner_email, created_at, version)
- members(board_id, email, role)  role: owner, facilitator, editor, viewer
- elements(board_id, id, type, data_json, z, version, updated_by, updated_at, deleted)
- templates(id, name, data_json, created_by, created_at)
- voting(board_id, round_id, votes_per_person, state)  state: open, revealed, closed
- votes(board_id, round_id, element_id, email)
- timer(board_id, state, ends_at, remaining_ms)
- presence/<board_id>.json: cursors, names, presenter viewport, laser points, text locks, last seen. Not stored in SQLite.

Element data: id, type (sticky, rect, ellipse, diamond, text, freehand, connector, section, stamp), x, y, w, h, z (fractional index so ordering merges), section_id, style (fill, stroke, font size), text (with bold, strikethrough, bullet and link marks), locked, author, plus type fields: sticky show_author; freehand points and highlighter flag; connector from_id, to_id, anchors, label; section hidden; stamp kind.

## Queries and events

- sync(board_id, since_version, changes, presence) returns changes since that version and presence. Hot path.
- list_boards, get_board(board_id) for a full snapshot on open.
- create_board, rename_board, delete_board, duplicate_board.
- set_member(board_id, email, role), remove_member(board_id, email).
- save_template, list_templates, delete_template, create_board_from_template.
- voting_control(board_id, action: start | reveal | reset, votes_per_person), cast_vote, remove_vote.
- timer_control(board_id, action: start | pause | resume | reset, duration).
- Every call checks the caller's email and role first and refuses anything the role does not allow.

## Platform facts (from Pana, Dec 2026)

The full reference, with what is confirmed and what is not, is in pana-platform.md. Check it before asking Pana, and add new answers there.

- A trick is a folder: manifest (name, icon, queries and events with field types), short skill doc, install and uninstall scripts, gui/ folder, one handler script per query or event. State lives in the trick's own data folder.
- GUI: plain static files (HTML, JS modules, CSS), no build step. Runs in an iframe in Pana's panel and talks to the back end through the trick SDK. Vendored libraries are fine, no CDN, no bundle cap.
- Back end: one process per call, inputs in environment variables, prints JSON, 30 s timeout. No long-running process, no WebSocket, no push.
- Payload: about 2 MB per call, because inputs travel in environment variables.
- No platform database and no locking: use SQLite transactions and version checks.
- Host VPS: 2 vCPUs. Python startup costs 30 to 50 ms per call, so the sync handler must not start Python.
- Guests need their own Pana. There is no public route.
- No phone or desktop flag. Detect with pointer type (pointer: coarse, hover: none) plus panel width. On desktop the panel is about half the screen. iOS uses WebKit, Android uses Chromium WebView.
- Fullscreen API and app-level shortcut capture are not confirmed: test in prompt 1.
- Confirmed by Pana, 4 Dec 2026: links with target=_blank open a new tab; a trick can read its query string on boot (for example ?board=42), and must treat it as untrusted; browser-side file downloads work; clipboard copy works.
- Not confirmed, test in prompt 1: reading the clipboard on paste; playing a sound with Web Audio; whether the SDK gives the caller's name or only the email. Until then, names come from the member list and stamps show an initial.
- Backstage: a version is a git commit on the private repo. Branches are channels: main is Production, release/next is Development, any other branch is Preview. Saving opens a feature branch off release/next and a PR; merging happens on GitHub. No diff view. Roll back by pinning an earlier commit on the current branch, or through the last 10 local backups (200 MB total).
- Board data is not versioned by Backstage: it stays in the trick's data folder across versions, so back it up separately.

## Look and feel

- PACO design kit, local copy in gui/. Fonts: Zodiak (titles), Inter (body), JetBrains Mono (labels). Light and dark tokens, spacing 4 to 48, pill buttons, 44 px touch targets, Hugeicons.
- Clean and flat like FigJam, not hand-drawn.
- Pana already shows a back arrow and title, so the trick starts straight with the board.
- Interface text in English and Spanish, following Pana's language setting.

## Phone vs desktop

- Touch pointer: participant view. View, follow presenter, add and edit stickies, vote, see the timer.
- Mouse or trackpad: full editor, even in the half-width desktop panel.

## Build rules (every prompt follows these)

- Pana trick starter: plain HTML, vanilla JS modules, trick SDK. No framework, no build step.
- Canvas 2D, draw only what is on screen.
- PACO tokens and components only; light and dark themes.
- All interface strings in the en and es string files, never hard-coded.
- Back end: Python with SQLite, except the sync hot path, which must not start Python.
- Every call: check caller email and role first.
- Every payload under 2 MB; every handler under 30 s.
- Save each finished change as a new version through the Backstage trick: it opens a branch and a PR on the private repo, and merging the PR releases it.

## Gates and risks

- Gate after prompt 1: fullscreen must work, because screen sharing the full board is required. If it does not, stop and ask the platform team for a fullscreen or wide mode for tricks.
- Gate after prompt 1: load test of sync with about 20 simulated guests. If it fails, guests get follow mode only and polling slows.
- Risk: a 1 s delayed laser does not match the presenter's voice. Real fix is a push channel for tricks.
- Risk: the host's Pana offline means its boards are offline.
- Check the name Pizarra for trademarks before sharing outside the team.

## Asks to the platform team

- A push channel (WebSocket or SSE) for tricks.
- A fullscreen or wide mode for tricks, if prompt 1 shows it is blocked.
- Public guest links for tricks, later, if requiring Pana starts costing us workshops.

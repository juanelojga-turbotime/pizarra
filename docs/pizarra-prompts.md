# Pizarra: build prompts

Paste these into Pana one at a time, in order. Each prompt depends on the ones before it. Before each one, Pana reads notes/pizarra-spec.md. Don't start the next prompt until "Done when" passes.

## Prompt 0: Setup

Goal: create the Pizarra trick on my Pana and put it under version control in Backstage.
Context: read notes/pizarra-spec.md, especially "Build rules" and "Look and feel".
Build:
- A new trick "Pizarra" on my Pana from the Pana trick starter.
- Manifest with name Pizarra, an icon, and no queries yet.
- Local copy of the PACO design kit in gui/, light and dark themes.
- String files for en and es, and a small lookup that follows Pana's language setting.
- A placeholder screen that shows "Pizarra" in the current language.
- A short skill doc stub.
- In Backstage's settings, set a private GitHub repo for Pizarra (ask me which one). Push Pizarra with Backstage as its first version; I merge the PR.
Constraints: follow the Build rules.
Done when: Pizarra shows in my sidebar, opens, shows the placeholder in my language, switches with light and dark, and its first version shows in Backstage's history.

## Prompt 1: Test (go/no-go gate)

Goal: prove the platform can run a whiteboard before we build one.
Context: read notes/pizarra-spec.md, "Platform facts" and "Gates and risks".
Build a throwaway test screen in Pizarra:
- A full-size canvas with a Fullscreen button (browser Fullscreen API).
- Key handling for V, R, T, S, Space+drag, Ctrl+Z, Ctrl+Shift+Z, Delete, Escape. Show on screen which keys arrive.
- Touch detection with pointer: coarse and hover: none. Show "touch" or "mouse" on screen.
- Three small checks, each with a button and a result on screen: play a short sound with Web Audio; paste text from the clipboard; show everything the SDK says about the caller (email, name, avatar).
- A test sync handler that reads a small version file and returns "no change" fast, written without Python startup. Pick the fastest runtime on the host and say which.
- A load script that simulates 20 guests calling sync every 1 s for 2 minutes, and 20 followers at 500 ms. Report latency (p50 and p95), errors, and host CPU.
Done when you report:
- Fullscreen works or not, on desktop web.
- Which keys reach the canvas and which the app takes.
- Touch detection result on a real iPhone and a real Android phone.
- Whether sound, paste and the caller's name work.
- Load test numbers, and whether the host's Pana stayed responsive.
Stop after this prompt. If fullscreen fails, we stop and ask the platform team. If load fails, we switch guests to follow mode only.

## Prompt 2: Back end

Goal: the data model, permissions and the fast sync handler.
Context: read notes/pizarra-spec.md, "Data model", "Queries and events", "Sync and presence", "Roles".
Build:
- SQLite schema exactly as in the spec, created on install, with migrations.
- Queries and events: list_boards, get_board, create_board, rename_board, delete_board, set_member, remove_member.
- sync(board_id, since_version, changes, presence) on the fast runtime chosen in prompt 1: applies changes in one transaction, stamps them with the next board version, rejects changes the caller's role does not allow (viewers, locked items), returns changes since the version plus presence. Returns "no change" fast when nothing changed.
- Presence in presence/<board_id>.json: cursors, names, presenter viewport, laser points, text locks, last seen; drop entries older than 10 s.
- Role checks on every call, from the caller's email.
Constraints: follow the Build rules. Payloads under 2 MB.
Done when: a script shows two callers editing the same board, a viewer refused on write, a locked item refused for an editor, and "no change" returned when idle.

## Prompt 3: Canvas core

Goal: a fast, usable canvas with no collaboration yet.
Context: read notes/pizarra-spec.md, "v1 features" item 1 and "Look and feel".
Build:
- Canvas 2D that draws only what's on screen, with a dot grid.
- Pan (Space+drag, trackpad, two-finger touch), zoom (Ctrl+wheel, pinch, 10% to 400%), zoom to fit.
- Select, box select, shift multi-select, move, resize with handles.
- Delete, copy and paste, duplicate.
- Align (left, centre, right, top, middle, bottom) and Tidy up, which arranges the selection into an even grid.
- Undo and redo in the browser, for my own changes only.
- Elements loaded from get_board, saved through sync (no polling yet).
- Ordering with fractional z indexes, like Excalidraw does.
Done when: 2,000 test rectangles pan and zoom smoothly in the half-width panel; undo and redo work; reload keeps the board.

## Prompt 4: Objects

Goal: the things people draw.
Context: read notes/pizarra-spec.md, "v1 features" item 2.
Build:
- Sticky notes: PACO palette colours, two widths (square and wide), height grows as I type, author name shown small with a toggle to hide it.
- Rectangle, ellipse, diamond with fill and stroke from the PACO palette.
- Text boxes.
- Freehand pen with smoothed strokes, a highlighter (wide, see-through, drawn under text), and an eraser that removes a whole stroke when it touches it.
- Text formatting in stickies, shapes and text boxes: bold, strikethrough, bullet list, and links that open in a new tab.
- Toolbar with PACO pill buttons and Hugeicons, plus shortcuts (V select, S sticky, R rectangle, O ellipse, D diamond, T text, P pen, H highlighter, E eraser).
- Double-click to edit text in stickies, shapes and text boxes.
Done when: I can make each object, edit its text, restyle it, and undo it; a sticky with a long paragraph grows and stays readable.

## Prompt 5: Connectors

Goal: arrows that stay attached.
Context: read notes/pizarra-spec.md, "v1 features" item 3. Use Excalidraw's arrow binding behaviour as reference only.
Build:
- Arrow tool (A): drag from one element to another (shape, sticky, text or section); the ends attach to their edges.
- Quick-add: hovering a shape shows an arrow on each side; clicking one creates a copy with the same style, connected by an arrow. Hovering a sticky shows a plus that adds a neighbour sticky with no arrow.
- Moving or resizing a shape keeps its arrows attached.
- Straight and elbow arrow styles.
- A label on the arrow, edited by double-click.
- Deleting a shape leaves its arrows free-ended.
Done when: I build a 5-step flowchart using only quick-add, move the boxes around, and every arrow stays attached with its label; an arrow from a sticky to a text box also stays attached.

## Prompt 6: Sections and locking

Goal: named frames, hidden content and protected items.
Context: read notes/pizarra-spec.md, "v1 features" item 4 and "Roles".
Build:
- Section tool (F): a named frame. Elements dropped inside belong to it; moving the section moves them.
- Section name editable, shown above the frame.
- Hide and reveal a section's contents (facilitator and owner only). While hidden, others see the frame and its name but not what is inside, and sync does not send them the contents.
- Lock and unlock for any element or section (facilitator and owner only). Locked items can't be selected for move or edit by other roles.
Done when: a section with 10 stickies moves as one; an editor cannot see the stickies of a hidden section until it is revealed; a locked section can't be moved by an editor; the facilitator can unlock it.

## Prompt 7: Live collaboration

Goal: several people on one board.
Context: read notes/pizarra-spec.md, "Sync and presence".
Build:
- The sync loop: 1 s normally, 3 to 5 s when the tab is hidden; apply remote changes without disturbing my selection or text edit.
- Other people's cursors with name labels in their colour, smoothed between updates.
- "Who's here" avatars at the top.
- Text lock: while I edit a sticky or text box, others see "<name> is editing" and can't change its text; the lock expires after 5 s without renewal.
Done when: two people on two Panas edit the same board for 5 minutes; changes appear within about 1 s; no lost edits except true same-element conflicts, where the last write wins.

## Prompt 8: Boards and access UI

Goal: manage boards and people; the phone view.
Context: read notes/pizarra-spec.md, "Roles" and "Phone vs desktop".
Build:
- Board list as the home screen: create, rename, delete, open.
- Members panel per board: add by email with a role, change role, remove. Explain that the person also needs the trick shared with them in Pana.
- UI hides what the caller's role can't do.
- Participant view on touch devices: view, follow, add and edit stickies, vote, see the timer. Full editor with a mouse or trackpad.
Done when: a guest added as viewer can't edit; changing them to editor works without reloading; on a phone, only participant tools show.

## Prompt 9: Workshop tools

Goal: dot voting, stamps and a shared timer.
Context: read notes/pizarra-spec.md, "v1 features" items 7 and 11 and "Roles".
Build:
- Voting: the facilitator starts a round with N votes per person. Participants click stickies to place dots, see their own remaining votes, and can't see others' votes. On reveal, everyone sees the counts and the top stickies are highlighted. Reset ends the round.
- Stamps (editors and above): thumbs up, thumbs down, star, question mark, check, and my own initial in my colour. Click to place one on anything; hovering a stamp shows who placed it; I can remove my own. Stamps are ordinary elements, separate from voting rounds.
- Timer: the facilitator sets a duration, starts, pauses, resumes, resets. Everyone sees the same countdown, based on ends_at so it doesn't drift. A soft sound and a flash at zero.
Done when: three people vote in a hidden round, the reveal shows correct counts, each person's stamps show their name on hover, and the timer matches on all screens within 1 s.

## Prompt 10: Presenting

Goal: follow the presenter and a smooth laser.
Context: read notes/pizarra-spec.md, "Sync and presence" (laser and viewport).
Build:
- "Present" button: my viewport is shared; others can tap "Follow" (or are asked to).
- Followers poll at 500 ms while a presentation is live; the view eases between keyframes about 1.2 s behind.
- Laser tool (L): sampled at 60 Hz locally, sent as timestamped points with sync, replayed by viewers with spline interpolation, fading as a trail.
- Following stops when the follower pans or zooms themselves.
Done when: two followers see the presenter's view and laser move smoothly, about 1.2 s behind, with no jumps.

## Prompt 11: Templates

Goal: reuse workshop layouts.
Context: read notes/pizarra-spec.md, "v1 features" item 9.
Build:
- Save the selection or the whole board as a named template.
- Template picker when creating a board, and "insert template" onto an existing board.
- Duplicate board.
- Built-in template Brainstorm: a prompt area at the top, free space for stickies, an empty "Clusters" section.
- Four more built-in templates made of sections and stickies: Meeting agenda (standing items, new items, decisions), Retro (went well, to improve, actions), Four corners (agree, disagree, strongly agree, strongly disagree), SWOT. Labels in en and es.
Done when: I create a board from Brainstorm, save my own template, and start a new board from it.

## Prompt 12: PDF export

Goal: send workshop results to clients.
Context: read notes/pizarra-spec.md, "v1 features" item 10 and "Roles".
Build:
- Export to PDF in the browser: whole board, selection, or one section.
- One page per section, ordered left to right and top to bottom; elements outside sections on a final page.
- Board name and date in the header; fonts embedded so text matches the board.
- Only facilitators and the owner see the export button.
Done when: a board with 4 sections exports as a 4-page PDF that matches the board.

## Prompt 13: Skill doc

Goal: let Pana work with boards from chat.
Context: read notes/pizarra-spec.md, "Queries and events".
Build:
- A skill doc that explains Pizarra's queries and events, the element format, and the roles.
- Examples: list my boards; create a board from Brainstorm; add these 10 ideas as stickies in the Clusters section; read a board and summarize the stickies by section.
- Pana follows the same role checks as the caller.
Done when: I ask Pana in chat to lay out a retro with three sections and stickies, and it appears on the board.

## Prompt 14: Hardening

Goal: ready for a real client workshop.
Context: the whole spec.
Build and check:
- A rehearsal: one host and at least 3 guests on their own Panas, 30 minutes, every v1 feature used.
- Fix every sync, permission or rendering bug it finds.
- Keyboard navigation of the toolbar and dialogs; contrast checked against PACO in light and dark.
- Spanish and English reviewed on every screen.
- Error states: host offline, call refused, payload too large.
Done when: the rehearsal runs with no lost edits and no errors, and I sign off.

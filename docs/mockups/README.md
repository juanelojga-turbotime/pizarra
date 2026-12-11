# Whiteboard mockups

A copy of the "Whiteboard mockups" Design canvas on claude.ai, version `1797010287-ebe1` (11 Dec 2026), renamed from Pizarra on 9 Dec 2026. The live canvas is https://claude.ai/artifact/HfLidZFjxdoM29DNGePWoJ. Edit it there, then copy the files here again.

They show the MVP as it was cut on 4 Dec 2026, following `../whiteboard-product.md`. On 7 Dec 2026 (issue #17) the Width control left the sticky options in `Board.dc.html`: the side handle is the only way to switch a sticky's width. The "Export" button in the board's header (`Board.dc.html`, `Workshop.dc.html`, `Members.dc.html`) is older than the build: Export lives in the board menu on the board's name (step 12, Juan, 8 Dec 2026). The files do not open on their own in a browser: they need the canvas's `support.js`.

Board cards (step 16, spec #109, issue #120) came to the canvas on 10 Dec 2026: `Main.dc.html` showed the board list as a guest on Camila's host, one column of cards, each with the board's picture (always in the light theme; a grey tile while it loads, a grid icon when there is none), the board's other Members as up to three avatars then "+N", the role Badge, and the card menu open with "Refresh thumbnail". `PhoneList.dc.html` showed the same list on a phone, with no card menu. The grid below replaced both the same day.

The board list as a grid (spec #171, issues #172 to #176) is on the canvas since 10 Dec 2026 and replaces that column: `Main.dc.html` shows it in Pana's split panel in the dark theme, two Board cards a row under the Group headings "Team" and "Client Acme"; `MainWide.dc.html` shows it with the trick expanded in the light theme, three cards a row in the 960 px list; `PhoneList.dc.html` (dark) and `PhoneListLight.dc.html` (light) show one card a row on a phone, with no card menu. Each card has the Thumbnail on top (full width, 16:9, always drawn in the light theme), the name on one line cut with "…" and the card menu (⋯) beside it, "Edited …", the board's other Members as avatars in their own colours with a white initial and one "Shared with …" tooltip on the row, and the role Badge; no "Hosted by". A board with no Thumbnail shows the board icon, an empty one also "Empty board", and a Skeleton shows while a Thumbnail is healed. The More button (⋯) is as tall as "New board". Cards have only a thin border at rest.

People, access and Groups as redesigned for step 17 (0.16.0, issue #180) came to the canvas on 10 Dec 2026, following `../whiteboard-frontend.md`, section 15. Sample data: Juan is the Host, Marta an Admin, Camila a Collaborator; Groups "Client Acme", "Design" and "Team".

- The board list has no Group headings any more: one grid, newest first, with the Selector "Show" (All, Mine, Shared with me, then each Group) and no access message. `Main.dc.html` shows Camila's list with the filter open; `MainWide.dc.html` shows the Host's list with the More menu open ("Trash", "People"), and the Host sees the "Owner" Badge only on the board they own. The phone lists show the filter closed.
- `NewBoard.dc.html` has the name and the Group Selector open, "No group" first and chosen, then every Group; no template picker.
- `Members.dc.html` is "Who has access", as the board's Owner: the board's Group ("Design") and the Group's Role ("can view") at the top, with the Group's AvatarGroup and its people read-only; then the Host, the Owner and the own rows with their Role and remove button; no "Make owner" and no "Can manage" rows; "Add a person" with the hint that names the Host.
- `People.dc.html`, `Groups.dc.html` and `GroupAdd.dc.html` are new: the Host's People dialog over the board list (the three steps, "Host · you", each person's email, Group and Admin Badges, "Hasn't opened Whiteboard", and Marta's menu with Rename, "Remove Admin" and "Remove from Whiteboard"); its Groups view with an AvatarGroup per Group and the delete warning with the board count; and a Group's "Add people" step with checkboxes, People first and then "From your Circle".

Still to do on the canvas (issue #184, 10 Dec 2026): the board list filter is now a Dropdown under its button, with a divider before the Groups, and the count follows it ("2 of 18 boards"); the canvas still shows the Selector "Show". People and its Groups view now have one header row with a back arrow, rename in the row itself, and the questions ("Remove from Whiteboard", Delete Group, "Remove from Group") as a step of the same Dialog; the canvas still shows the older layout. Update the canvas, then copy the files here again.

Voting as agreed in issue #169 (10 Dec 2026) came to the canvas on 11 Dec 2026, in its own row, following `../whiteboard-product.md` 6.14 and `../whiteboard-frontend.md` section 10, "Voting mode". Camila is voting on the Sprint 14 retro. `VoteMode.dc.html`: the bar with only the question, "You have 1 of 3 votes left" and "End vote"; the clock pill at the top right; her votes as hearts in her colour on the corners of two stickies; the heart pointer over an idea; the first-use tip; the tools and the board menu greyed out. `VoteTakeBack.dc.html`: the "take back" pointer and the "Click to take back" tooltip on her own heart, "No votes left", the clock pill as "Everyone has voted · 0:08" in the warning colour, and Pana in the chat saying a vote is running and offering to add the stickies once it ends. `VoteReadOnly.dc.html`: the tooltip "Not while a vote is running" on a greyed tool, and the Toast for a change that arrived after the 5-second grace window. `VoteResults.dc.html`: totals in pills on each element's corner, the winner with a thin green border and a green "★ 5" pill and no wash, and the bar "Vote ended. Most votes: Unclear ticket scope (5)" with "Clear results". `VoteStartOn.dc.html` and `VoteStartOff.dc.html`: the Start dialog with the "Time limit" Switch on (minutes shown) and off (minutes hidden). The Vote button sits at the end of the toolbar with a green dot while a round runs.

The dev-server screenshots in `../flows/groups/` (9 Dec 2026) show the step 15 design (Group managers, access requests) and are out of date.

| File | Screen |
|---|---|
| `Main.dc.html` | 1. Board list: filter and Board cards (split panel, dark) |
| `NewBoard.dc.html` | 2. New board: name and Group |
| `Board.dc.html` | 3. Board: editing |
| `Workshop.dc.html` | 4. Board expanded: empty board and helps |
| `Members.dc.html` | 5. Board: Who has access |
| `Phone.dc.html` | 6. Phone: view only |
| `PhoneList.dc.html` | 7. Phone: board list, one card a row (dark) |
| `MainWide.dc.html` | 8. Board list expanded, as the Host: More menu (light) |
| `PhoneListLight.dc.html` | 9. Phone: board list (light) |
| `People.dc.html` | 10. People (Host only) |
| `Groups.dc.html` | 11. People › Groups: deleting a Group |
| `GroupAdd.dc.html` | 12. People › Groups: add people to a Group |
| `VoteMode.dc.html` | 13. Voting mode: hearts, the heart pointer, the clock pill, first-use tip |
| `VoteTakeBack.dc.html` | 14. Taking a vote back; everyone has voted; Pana refused during a vote |
| `VoteReadOnly.dc.html` | 15. The board is read-only during a vote |
| `VoteResults.dc.html` | 16. Results: winner border and pills, "Most votes" |
| `VoteStartOn.dc.html` | 17. Start a vote: time limit on |
| `VoteStartOff.dc.html` | 18. Start a vote: time limit off |
| `canvas.json` | Layout of the canvas, screen titles and the note |

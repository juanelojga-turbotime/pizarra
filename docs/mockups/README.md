# Whiteboard mockups

A copy of the "Whiteboard mockups" Design canvas on claude.ai, version `1796924574-afec` (10 Dec 2026), renamed from Pizarra on 9 Dec 2026. The live canvas is https://claude.ai/artifact/HfLidZFjxdoM29DNGePWoJ. Edit it there, then copy the files here again.

They show the MVP as it was cut on 4 Dec 2026, following `../whiteboard-product.md`. On 7 Dec 2026 (issue #17) the Width control left the sticky options in `Board.dc.html`: the side handle is the only way to switch a sticky's width. The "Export" button in the board's header (`Board.dc.html`, `Workshop.dc.html`, `Members.dc.html`) is older than the build: Export lives in the board menu on the board's name (step 12, Juan, 8 Dec 2026). The files do not open on their own in a browser: they need the canvas's `support.js`.

Board cards (step 16, spec #109, issue #120) came to the canvas on 10 Dec 2026: `Main.dc.html` showed the board list as a guest on Camila's host, one column of cards, each with the board's picture (always in the light theme; a grey tile while it loads, a grid icon when there is none), the board's other Members as up to three avatars then "+N", the role Badge, and the card menu open with "Refresh thumbnail". `PhoneList.dc.html` showed the same list on a phone, with no card menu. The grid below replaced both the same day.

The board list as a grid (spec #171, issues #172 to #176) is on the canvas since 10 Dec 2026 and replaces that column: `Main.dc.html` shows it in Pana's split panel in the dark theme, two Board cards a row under the Group headings "Team" and "Client Acme"; `MainWide.dc.html` shows it with the trick expanded in the light theme, three cards a row in the 960 px list; `PhoneList.dc.html` (dark) and `PhoneListLight.dc.html` (light) show one card a row on a phone, with no card menu. Each card has the Thumbnail on top (full width, 16:9, always drawn in the light theme), the name on one line cut with "…" and the card menu (⋯) beside it, "Edited …", the board's other Members as avatars in their own colours with a white initial and one "Shared with …" tooltip on the row, and the role Badge; no "Hosted by". A board with no Thumbnail shows the board icon, an empty one also "Empty board", and a Skeleton shows while a Thumbnail is healed. The More button (⋯) is as tall as "New board". Cards have only a thin border at rest.

Groups (step 15, 9 Dec 2026) is not on the canvas yet, apart from the Group headings in the board list. Until it is, the dev-server screenshots stand in for it, as Juan decided for People on 8 Dec 2026 (issue #24): `../flows/groups/` holds the Groups view in People (issue #77) and the board list by Group, the New board Group Selector and the members panel's "Can manage (Group)" row (issue #78), in English and Spanish. `whiteboard-frontend.md`, section 15, describes these screens. On the canvas, `NewBoard.dc.html` a template picker and no Group Selector, and `Members.dc.html` no Group-manager row.

| File | Screen |
|---|---|
| `Main.dc.html` | 1. Board list: grid of Board cards (split panel, dark) |
| `NewBoard.dc.html` | 2. New board: template picker |
| `Board.dc.html` | 3. Board: editing |
| `Workshop.dc.html` | 4. Board expanded: empty board and helps |
| `Members.dc.html` | 5. Board: members panel |
| `Phone.dc.html` | 6. Phone: view only |
| `PhoneList.dc.html` | 7. Phone: board list, one card a row (dark) |
| `MainWide.dc.html` | 8. Board list expanded: three cards a row (light) |
| `PhoneListLight.dc.html` | 9. Phone: board list (light) |
| `canvas.json` | Layout of the canvas, screen titles and the note |

# Whiteboard mockups

A copy of the "Whiteboard mockups" Design canvas on claude.ai, version `1796834088-8851`, renamed from Pizarra on 9 Dec 2026. The live canvas is https://claude.ai/artifact/HfLidZFjxdoM29DNGePWoJ. Edit it there, then copy the files here again.

They show the MVP as it was cut on 4 Dec 2026, following `../whiteboard-product.md`. On 7 Dec 2026 (issue #17) the Width control left the sticky options in `Board.dc.html`: the side handle is the only way to switch a sticky's width. The "Export" button in the board's header (`Board.dc.html`, `Workshop.dc.html`, `Members.dc.html`) is older than the build: Export lives in the board menu on the board's name (step 12, Juan, 8 Dec 2026). The files do not open on their own in a browser: they need the canvas's `support.js`.

Groups (step 15, 9 Dec 2026) is not on the canvas yet. Until it is, the dev-server screenshots stand in for it, as Juan decided for People on 8 Dec 2026 (issue #24): `../flows/groups/` holds the Groups view in People (issue #77) and the board list by Group, the New board Group Selector and the members panel's "Can manage (Group)" row (issue #78), in English and Spanish. `whiteboard-frontend.md`, section 15, describes these screens. On the canvas, `Main.dc.html` still shows one flat list of cards, `NewBoard.dc.html` a template picker and no Group Selector, and `Members.dc.html` no Group-manager row.

| File | Screen |
|---|---|
| `Main.dc.html` | 1. Board list |
| `NewBoard.dc.html` | 2. New board: template picker |
| `Board.dc.html` | 3. Board: editing |
| `Workshop.dc.html` | 4. Board expanded: empty board and helps |
| `Members.dc.html` | 5. Board: members panel |
| `Phone.dc.html` | 6. Phone: view only |
| `canvas.json` | Layout of the canvas, screen titles and the note |

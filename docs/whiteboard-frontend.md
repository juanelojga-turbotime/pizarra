# Whiteboard: frontend design for the MVP

Status: draft for Juan, 7 Dec 2026. Written from a question session with Juan the same day. Updated the same evening for the FigJam design review: the selection lock, the admin and owner roles, voting, and no templates in the MVP. Then for access by Pana user: the People list, managers and picking members. Updated 9 Dec 2026 for Groups (issue #73): the Groups view in People, the Group picker in New board, the board list by Group, Group managers in the members panel, and the access request (issue #81). Updated 10 Dec 2026 for 0.15.5 (#135): winners and closing by itself in voting, the X on my dots, people colours, each person's saved language and Portuguese, the More menu in the board list, and the toolbar on narrow windows. Redesigned 10 Dec 2026 for the new people and access model (step 17, 0.16.0), replacing the issue #163 design written in earlier that day and never built: the Host, Admins and Collaborators; one board list with a filter; "Who has access" with the board's Group and its Role; People for the Host only; no Group managers, access requests or "Make owner".

This file says how Whiteboard's front end is built: the files under `gui/`, how a board is drawn, how people edit it, how the browser talks to the back end, the screens, the strings, and the tests. It stands on its own, so a builder can work from it without the other documents open. Where it repeats `whiteboard-tech.md` or `whiteboard-backend.md`, they must say the same thing.

- What Whiteboard does: `whiteboard-product.md`. If this file disagrees with it about behaviour, the product document wins.
- How the whole trick is built (build rules, gates, Backstage): `whiteboard-tech.md`.
- The back end, the change format, every call and every error code: `whiteboard-backend.md`.
- Platform facts: `pana-platform.md`. Anything marked **unknown** there is marked the same here.
- The six MVP screens: `mockups/` (a copy of the "Whiteboard mockups" Design canvas).

It covers the MVP only. Section 22 lists what Phase 2 will need, so the MVP does not block it.

## Contents

1. Decisions
2. Platform facts that shape the front end
3. Files and modules
4. Boot, routing and screens
5. Talking to the back end
6. The store
7. The sync loop
8. Opening a board
9. Drawing
10. Pointer, keys and tools
11. Editing text
12. Undo and redo
13. Copy, paste and duplicate
14. Presence, "who is here" and the selection lock
15. Panels, menus and dialogs
16. The phone view
17. PNG export
18. Languages, themes and access for everyone
19. Helps for new users
20. Errors shown to people
21. Speed
22. Tests
23. Phase 2 hooks
24. Risks and checks for the first build step

## 1. Decisions

Agreed with Juan on 7 Dec 2026.

| # | Topic | Decision |
|---|---|---|
| 1 | This document | Standalone, MVP only, with Phase 2 hooks at the end. `whiteboard-tech.md` keeps the overview. |
| 2 | Layers | Two stacked Canvas 2D layers: a **scene** layer for the elements and an **overlay** layer for selection, handles, hover dots, other people's selection borders, my vote hearts and the Pana glow. A thin DOM layer on top holds only the text editor and the anchors for popovers. |
| 3 | Editing text | A DOM `contenteditable` box laid exactly over the element, while the canvas skips that text. Whiteboard converts between the DOM and its text object itself. The canvas breaks lines with the same rules as the browser, so text does not jump when editing starts or ends. |
| 4 | Sending typed text | Live: a `set` of the text about once a second while the person types, and one more when they finish. Click-away sends an empty `holding` at once. |
| 5 | Sending a drag | Once, when the person lets go. Others see the elements jump to the new place about a second later. |
| 6 | Unsent changes | In memory only. If there are unsent changes, closing or reloading the tab shows the browser's "leave this page?" warning. |
| 7 | Zoomed far out | Below 30% zoom the board is drawn simply: boxes in their colours and text as soft grey lines. Section names and arrows stay. |
| 8 | Tests | Logic in modules without the DOM, tested with `node --test`. A short list of flows and a speed script, driven by `agent-browser`. |
| 9 | Undo after others' changes | Undo puts a field back only if it still holds the value I set. Otherwise it skips that field, and a Toast says someone changed it after me. |
| 10 | Losing a selection lock race | The element leaves my selection; an open editor closes and what I typed is dropped. A Toast says who has it. Updated 7 Dec 2026, when the selection lock replaced the text lock. |
| 11 | Elbow arrows | The route avoids its own two end elements only. It may cross other elements. |
| 12 | Board content outside the canvas | A visually hidden DOM list of the elements in view (at most 300), for screen readers, keyboard users and Pana's screen read. |
| 13 | Opening a big board | Each `get_board` page is drawn as it arrives. Tools wait until the last page and the catch-up pull are in. |
| 14 | Copy | Elements go to Whiteboard's in-memory clipboard; their text also goes to the system clipboard as plain text. No elements on the system clipboard (copy between hosts is Phase 2). |
| 15 | Smaller defaults | Accepted as written in sections 4 to 20. |
| 16 | Voting mode | A mode of the board, not a tool: while I am in it, a click votes instead of selecting. My votes are drawn on the overlay and seen only by me. Added 7 Dec 2026. |

## 2. Platform facts that shape the front end

From `pana-platform.md`, section 2.

- **A plain static GUI.** HTML, JS modules and CSS under `gui/`. No framework, no build step, no CDN, no third-party scripts. The frame has no sandbox and no CSP, so any script in it could read the person's token. Board text is drawn on the canvas or set as text, never as HTML.
- **The SDK.** Imported inline in `gui/index.html` from `{{CP_BASE_URL}}/sdk/trick.v3.js`, never copied. `Trick({ id })` gives `query(name, params)`, `sendEvent(name, payload)` and `notify(msg)`. A query is a GET, an event a POST. A non-2xx answer throws. A handler's `{"ok": false}` does not throw.
- **No push.** Other people's changes arrive by polling. After each successful event the app may post `mano-trick-data-changed` into the frame; whether it reaches a Collaborator's frame is **unknown**, so it is only a hint.
- **Limits per call.** About 100 KB per input field, because each field travels in its own environment variable (`whiteboard-backend.md`, section 2), and 30 seconds. The back end keeps replies under about 1.5 MB.
- **The frame.** Pana draws the title, back, share, refresh, expand and close. Whiteboard draws none of them. On desktop the panel starts at half the screen, can be dragged to about three quarters, or expanded to the full width.
- **Back.** Opening a board is a `history.pushState`, so Pana shows its Back button. Going back in code uses `navigation.back()`, never `history.back()`.
- **Keys.** The SDK takes Cmd or Ctrl plus K. Which other keys reach the frame is **unknown**.
- **Clipboard.** Writing is allowed (`clipboard-write`). Reading with `navigator.clipboard` is not; pasting uses the `paste` event, which is **untested**.
- **Storage.** `localStorage` works. Whiteboard keeps only the "first-use tips closed" flag there.
- **URL parameters.** `?board=` must be declared in the manifest's `links`. `?theme=` is set by Pana and exempt.
- **Screen read.** Pana can read a text snapshot of the trick's screen (`mano-trick-context`). The canvas is not in it, which is one reason for the hidden list (section 18).
- **Files are served `no-cache`**, so a new release shows on the next load.

## 3. Files and modules

```
gui/
  index.html              imports the SDK and app.js; the static shell
  app.js                  boot, language (the saved one, cached), theme, routing, the in-memory clipboard
  colors.js               the ten people colours (a copy of backend/core/presence.py PALETTE), a Pana's light variant, the base colour hash
  api.js                  one wrapper per call; errors in one shape
  store.js                elements by id, server copy and my pending changes
  sync.js                 the pull and sync loop, the queue, back-off
  history.js              undo and redo
  clipboard.js            copy, paste and duplicate: what a copy keeps, its plain text, the creates a paste makes
  limits.js               default sizes and limits, a copy of backend/core/limits.py
  ids.js                  element, row and column ids; fractional z keys
  text/
    model.js              the text object: marks, edits, numbering
    layout.js             line breaking and measuring, shared by canvas and editor
    editor.js             the contenteditable overlay and the formatting bar
    dom.js                DOM <-> text object, paste cleaning
  canvas/
    view.js               the two canvases, size, devicePixelRatio, the frame loop
    camera.js             pan, zoom, screen <-> board units
    grid.js               spatial index for culling and hit testing
    placing.js            keeps the spatial index in step with the store
    tokens.js             --pana-* tokens read into one plain object
    scene.js              draws the scene layer
    overlay.js            draws the overlay layer
    draw/                 sticky.js, shape.js, text.js, table.js, arrow.js, section.js;
                          frame.js (where text sits, shape text areas, text box sizes,
                          links under the pointer, resize maths; no DOM);
                          vote.js (my vote hearts and their pop, the totals, the winners, my colour)
    route.js              elbow routes and anchor points
  tools/                  select.js, hand.js, sticky.js, text.js, shape.js, arrow.js, section.js, table.js
  ui/                     list.js, newboard.js, toolbar.js, options.js (options popover and
                          right-click menu), menu.js (board menu), zoom.js,
                          members.js ("Who has access"), people.js, groups.js (the Groups view inside People), trash.js, vote.js (vote dialog and bar), voteresults.js (the results dialog and past votes, #214, #216), timepicker.js (the time picker and the votes stepper, #215), timer.js (the board timer), export.js, who.js, help.js,
                          tips.js, notices.js (Banner and Toast), mirror.js (hidden list)
  phone.js                the read-only phone view
  png.js                  PNG export and the board card thumbnail
  thumbs.js               the board card thumbnails in the list: cache, batches, "Refresh thumbnail" (issue #117), the "should I draw" rule (issue #118)
  thumbdraw.js            draws and encodes a board card thumbnail at once, with the light tokens (issue #118)
  strings/en.js, strings/es.js, strings/pt.js
  design/                 the design system files, built by dev/vendor_design.py, never edited by hand
```

### Rules for the modules

- **Logic without the DOM.** `store.js`, `sync.js`, `history.js`, `clipboard.js`, `ids.js`, `limits.js`, `text/model.js`, `text/layout.js`, `canvas/camera.js`, `canvas/grid.js`, `canvas/placing.js`, `canvas/draw/frame.js` and `canvas/route.js` never touch `document` or `window`. What they need from outside (the clock, the network, text measuring) is passed in. So they run under `node --test` (section 22).
- **One way in for each call.** Only `api.js` calls the SDK.
- **One way to change the board.** Every change, from a tool, a menu or paste, goes through the board's `apply(changes)`, which hands it to `history.js`: it records the step and calls `store.apply`, which draws it at once and queues it for `sync`. Undo and redo send their changes the same way. Only one change skips the record: a text box that goes away empty when its editor closes (its steps are forgotten too).
- **Strings.** Every visible string is in `strings/en.js` and `strings/es.js`. A test checks both files have the same keys.
- **Default sizes.** `limits.js` holds the default sizes, sticky widths, text sizes, grid gap and limits. The backend's test checks that they match `core/limits.py`.

## 4. Boot, routing and screens

### Boot

1. Read `?theme=` (`light` or `dark`); without it, use `prefers-color-scheme`. Set it on the root element the way the design system says.
2. Pick the language (`pickLanguage` in `i18n.js`, section 18). The person's saved language wins: their Pana sets it with `set_language`, and `get_language` reads it. With none saved, the first entry of `navigator.languages` that Whiteboard has (`en`, `es` or `pt`), else English. The last answer of `get_language` is kept in the browser (`localStorage`, key `whiteboard.lang.v1`, `none` when no language is set), so after the first visit boot uses it at once and asks again in the background; a change shows on the next open. On the first visit boot waits for `get_language` at most 2.5 s (`LANGUAGE_WAIT`). A timeout, an error or an older host without the call leaves the cache as it was and falls back to the browser (since 0.15.5, #135).
3. Read the tokens (`canvas/tokens.js`) and wait for `document.fonts.ready`, so the first draw uses the right fonts.
4. Decide phone or computer (below).
5. Call `list_boards`. If `?board=<id>` is set and that id is in the list, open that board. If it is not in the list, show the board list with a Toast: "This board is not available to you." The id is never used before this check. If `list_boards` fails, show its error in place of the list with a Retry button, keep `?board=` in the address, and give no "not available" Toast. Retry runs this step again, so the linked board still opens once the list loads.

### Phone or computer

- Phone view when `(pointer: coarse) and (hover: none)` matches. Anything with a mouse or trackpad gets the full editor, whatever the width.
- Checked at boot and again when that media query changes (a tablet gets a trackpad). Switching closes any open editor and keeps the camera.
- As built in step 12 (`phone.js`): `?phone=1` forces the phone view on any device, so it can be checked on a computer; it is declared in the manifest's `links`. On a change of device `app.js` opens the board again in the other view, with the camera it had.

### Screens

| Screen | Mockup | Notes |
|---|---|---|
| Board list | `Main.dc.html` | A grid of Board cards (issue #174), EmptyState when none, Skeletons in the card's shape while loading. One list, latest edited first (redesigned 10 Dec 2026; before, the cards were grouped by Group). A filter at the top narrows it (`filterBoards` in `ui/list.js`, proposed name): "All", "Mine", "Shared with me" and one entry per Group from `list_boards`' `groups` (section 15). "New board" for everyone: every Collaborator creates boards. "New board" is the one button on top. Beside it, a "More" icon Button (`more-horizontal`, Tooltip and name "More") opens a Menu with "Trash" for everyone and "People" for the Host only (0.15.5, #135; People Host-only since 10 Dec 2026). `list_boards` says whether the caller is the Host and whether they are an Admin, and gives the Host's name and every Group (`is_host`; `is_admin`, true for the Host too; `admin_name`, the Host's name, a field name kept from before; `groups`; as in `whiteboard-backend.md`, where `is_host` is marked proposed). The More menu carries no dot or count. None of them on a phone (section 16). A person with no boards sees the normal EmptyState with "New board". A quiet footer says "Whiteboard X.Y.Z", the GUI bundle's version (`gui/version.js`); when `list_boards`' `version` (the host's) differs, it says so and asks for a reload (issue #67). Shown on a phone too. |
| Your name | none yet | A fallback only: when `list_boards` answers `my_name: null` for a Collaborator, a Dialog asks the name others will see and sends `set_my_name` (section 15). Since issue #65 the back end names every Collaborator, so a Collaborator is not asked. |
| New board | `NewBoard.dc.html` | Name, and a Group Selector set to "No group" that lists every Group (section 15). The mockup still shows the template picker, which left the MVP on 7 Dec 2026; the canvas needs updating. |
| People | `People.dc.html` (Groups, from step 15) | The Host's People dialog with its Groups step (section 15). Only the Host sees it since 10 Dec 2026. The artboard still shows Group managers and access requests; the canvas needs updating. |
| Board | `Board.dc.html`, `Workshop.dc.html` | The canvas, the toolbar, "who is here", the zoom control. On a narrow window (0.15.5, #135) the toolbar scrolls sideways (no scrollbar shown) instead of pushing the zoom control off screen: under 900 px the left spacer goes and the toolbar starts at the left; under 600 px the zoom control gets its own row at the right, above a full-width toolbar. |
| Who has access | `Members.dc.html` | Dialog or BottomSheet over the board, opened by the "Members" button, titled "Who has access" (section 15). The artboard still shows the old panel without the board's Group; the canvas needs updating. |
| Phone | `Phone.dc.html` | Section 16. |

- The other list pages are one 624 px column, as the design system asks for list pages. The board list is wider since issue #174: about 960 px (`#view:has(> .list-header)`), for a grid of Board cards; its header, Group headings and grid use that width, while its EmptyState, its failure note and the access message (EmptyState or Banner) keep the old column's narrow width, centred (`.list-narrow`, 560 px; the access EmptyState keeps its 480 px). The board uses the full width.
- Opening a board: `history.pushState({board: id}, "", "?board=<id>")`. Pana's Back returns to the list. When Whiteboard itself goes back (the board closes after `not_member`), it uses `navigation.back()`.
- `popstate` decides the screen from the state, so Back and Forward work.
- The camera of each board opened in this tab is kept in memory, so going back to the list and returning keeps your place. A board opened for the first time is zoomed to fit.

### Leaving the tab with unsent changes

While the queue holds changes, a `beforeunload` handler asks the browser to warn. Whether the warning shows inside Pana's frame is **unknown** (section 24). Closing the trick in Pana only hides the frame, so the queue keeps sending.

## 5. Talking to the back end

`api.js` has one function per call in `whiteboard-backend.md`, section 10. Each one:

- Builds the inputs the way the manifest wants them: query parameters as strings; lists and objects (`changes`, `presence`, `element_ids`) as one string holding JSON.
- Checks the encoded size of the `changes` field against 100 KB before sending. A bigger batch is split (section 7).
- Turns every failure into one error shape: `{code, detail, http}`.

| What happened | `code` |
|---|---|
| The handler answered `{"ok": false, "error": c}` | `c` |
| The SDK threw with status 410 | `share_ended` (the SDK has already told Pana, which closes the trick) |
| 401 | `no_session` (the SDK already fetched a fresh token and tried once more, so there is no Pana session: the trick was opened outside Pana) |
| 413 | `too_large` |
| 400 or 404 | `bad_request` (a bug; logged to the console) |
| 500 | `server_error` |
| 504, a network error, or no answer in 35 seconds | `offline` |

Each error code maps to one string key (section 20). A handler's English `detail` is logged to the console, never shown.

## 6. The store

`store.js` holds one open board.

- **Server copy.** Elements by id as the server last sent them, with their `version`. Tombstones are kept until the server drops them, so a late pull still makes sense.
- **Pending changes.** My changes not yet confirmed, in order, each with a local sequence number. Each one is `create`, `set`, `table` or `delete` in the change format of `whiteboard-backend.md`, section 7.
- **What is drawn** is the server copy with the pending changes applied on top. It is worked out per element, only for elements that changed, and handed to the grid index and the renderer.
- **Applying server news.** An element from the server replaces the server copy if its board version is higher. My pending changes for it stay on top, so a slow reply never undoes what I just did.
- **Confirming.** When a `sync` reply comes back, the changes it carried are removed from pending: accepted ones are now in the server copy, refused ones are dropped (section 7).
- **Merging in the queue.** Before sending, two queued `set`s of the same element merge, later fields winning. A `set` after a `create` of the same element folds into the create. A `delete` after a `create` that was never sent cancels both. Cells merge per cell, as on the server. As built in step 7, the store applies a `table` change and a `cells` set to its own copy with the server's rules (`tools/table.js`), so a new row or cell shows at once, and someone else's cell arriving never hides one of mine that is not sent yet. Two queued `set`s of different cells are not merged, so a cell refused as `too_large` never takes another cell's text with it.
- **Ids.** New element, row and column ids are 20 random characters of `A-Za-z0-9_-` from `crypto.getRandomValues` (`ids.js`).
- **Creates are complete.** The browser always sends every field of a create, with its defaults from `limits.js`. It never relies on the server's defaults for Panas.
- **z keys.** `ids.js` makes fractional keys between two neighbours, above the top or below the bottom. "Bring to front" takes a key above the highest on the board, "Send to back" one below the lowest.

## 7. The sync loop

`sync.js` runs while a board is open. There is at most **one request in flight** per board.

### When it calls

| Situation | What it does |
|---|---|
| Changes are queued | Waits 50 ms to batch, then sends `sync`. |
| Typing | The editor queues a text `set` about once a second while there is new text (section 11). |
| Nothing to send | `pull` every 1 second. |
| `mano-trick-data-changed` arrives | `pull` at once, at most once per 250 ms. |
| `document.hidden` | `pull` every 4 seconds, or every second while I hold something, so my hold stays fresh (it lasts 5 seconds). |
| `offline` | Back off: 1, 2, 4, then 5 seconds between tries. The Banner "Can't reach <host>'s Whiteboard. Your changes will be sent when it's back." shows. |
| A `sync` is in flight | No `pull`: the `sync` reply already brings the news. Changes queued meanwhile wait for the next `sync`. |

### Every request carries

- `board_id` and `since_version`, the highest board version this browser has seen.
- `presence`: always the full JSON, `{"holding": [<ids of my selection; a table's id while I type in one of its cells>], "via": "", "note": ""}`. A viewer always sends an empty list. At most 1,000 ids, so there is no "no change" shortcut from the browser.

### Every reply

- `changes` go into the store (section 6).
- `version` becomes the new `since_version`, but only once `changes` are in the store (spec #178, part A). If putting them in fails, which is a fault in this browser, not on the host, the version stays: the same changes are pulled again on the next try, after the usual back-off. No error notice shows for it; the fault goes to the console, and a batch that was being sent goes again (every change is safe to repeat).
- `role` (`host`, `admin`, `owner`, `editor` or `viewer`; `host` since 0.16.0) is compared with the current role. A change redraws the toolbar and the menus at once. Becoming a viewer closes an open editor, clears the selection and drops queued changes, with a Toast.
- `presence` goes to "who is here" and the selection lock (section 14).
- `me` and `holding` are my own caller id and my fresh holds with the time each was first held, so the browser can compare my hold times with others' (section 11, "Losing the selection lock").
- `vote` goes to the voting bar and the overlay (section 10, "Voting mode").
- `reload: true` starts a reload (below).

### A `sync` reply also has

- `refused`: for each refused change, its pending entry is dropped and the element goes back to the server copy on screen. Its step is taken out of the undo history. One Toast sums up all refusals in that reply, with the text of the most common code ("This element is locked", "Ana has this selected", ...).
- `ids`: not used by the browser, which always sends its own ids.

### Errors

- `offline`, `server_error`: the batch stays pending, unchanged, and is sent again with back-off. Every change is safe to repeat, so resending is always fine. Pending elements show a small "Not saved, retrying" mark on the overlay after the first failure.
- `not_member`, `board_in_trash`: the board closes, the person goes back to the list, and a Toast says why.
- `identity_mismatch`: same, with its own text.
- `limit_reached`, `too_large`, `internal`: the batch is dropped as a whole and undone on screen, with a Toast. The undo steps for it are removed. `internal` is not sent again: the host failed on these changes, and a retry would fail the same way and hold up everything behind it.
- `share_ended`: nothing to do; Pana closes the trick.

### Big batches

A paste can be large. Before sending, `sync.js` splits the pending list so each call's encoded `changes` field stays under 100 KB and 2,000 changes, keeping order. The size counted is the field as the host gets it: the JSON of the changes, escaped once more as a JSON string. When the board closes, every unsent batch is sent at once. A single element over 90 KB cannot be sent; it is refused on screen with the `too_large` text. Creates go before the `set`s and arrows that refer to them.

### Reload

On `reload: true` (too far behind, or a reply too big):

- The board is loaded again through `get_board` pages (section 8), in the background.
- Kept: pending changes (applied on top again), the camera, the selection minus anything gone, the undo history, and an open editor if its element still exists.
- No Spinner unless it takes more than 1 second.

## 8. Opening a board

1. Show the board screen with an empty canvas and a Spinner. Tools are disabled.
2. `get_board` with an empty cursor. Keep `as_of`, `role` and the name.
3. Draw the first page and zoom to fit it. If this board was opened before in this tab, use the kept camera instead.
4. Fetch the next pages one after another, drawing each as it arrives.
5. After the last page: `pull` with `since_version = as_of`. An element seen twice keeps the copy with the higher version.
6. Fit again to the whole board, unless the person has panned or zoomed in the meantime.
7. Hide the Spinner and turn the tools on. Start the sync loop.

Editing waits for step 7 because a half-loaded board could hide an arrow's target or a section's contents.

## 9. Drawing

### Layers

```
<div class="board">                 position: relative
  <canvas class="scene">            elements
  <canvas class="overlay">          selection, handles, hover, badges, glow, marks
  <div class="dom-layer">           text editor, popover anchors (pointer-events: none except the editor)
  <div class="mirror" hidden-visually>  the list for screen readers (section 18)
</div>
```

- Both canvases fill the board area. Their backing size is the CSS size times `devicePixelRatio`, and the context is scaled to match, so lines and text are sharp.
- A `ResizeObserver` on the board area resizes both and redraws.
- One `requestAnimationFrame` loop. Each layer has a "dirty" flag; a frame redraws only a dirty layer. The scene is dirty when elements or the camera change. The overlay is dirty on hover, selection, presence, glow, or during a drag.
- During a drag, the dragged elements are drawn on the overlay and skipped on the scene, so the scene does not redraw every frame.

### Camera

- `camera.js` keeps `x`, `y` (board point at the top-left of the view) and `zoom`.
- Zoom from 10% to 400%, centred on the pointer for the wheel and pinch, on the centre of the view for the buttons.
- Fit: the bounding box of all live elements plus a margin, capped at 100% so a small board is not blown up.
- "Back to content" shows above the toolbar when no element's box touches the view.

### What is drawn

- **Culling.** `grid.js` is a uniform grid of 512-unit cells over board space. Each element is in every cell its box touches; arrows use the box of their route. The scene draws only elements in cells that touch the view.
- **Placing in the grid** (`placing.js`, spec #178, part A). On every store change, the changed elements and the arrows attached to them are placed again. They are placed as stored, with the text of an open editor, never as they are shown now. An element a Pana added that is still waiting for its turn in the one-by-one reveal is in the grid, only not drawn yet. Before, an arrow placed during a reveal read the empty "shown now" view and threw inside the store's listener, so the rest of the grid was never updated and those elements stayed missing until a reload.
- **Order.** Sections first, by z; then everything else, by z. So sections always sit behind (product 6.1).
- **Dot grid.** Drawn from the border tokens, spaced in board units. When dots would be closer than 8 screen pixels, every other one is skipped.

### Far zoom

Below 30% zoom:

- Stickies, shapes and tables are filled boxes in their colours, without shadows.
- Text is drawn as soft grey lines, one per line of text.
- Section names stay readable, drawn at a fixed screen size.
- Arrows stay, without labels.

### Per element type

| Type | Drawn as |
|---|---|
| `sticky` | Tint fill, small corner radius, soft shadow from Elevation. Text in Inter at the sticky size, dark ("on" tint token) in both themes. Author name small in the bottom corner when `show_author`. Height from the text layout. In the dark theme the tint is drawn 1.5 times as strong as the token (alpha 0.2 becomes 0.3; `STICKY_DARK_STRENGTH` in `canvas/tokens.js`), so cyan, teal and green stay apart (issue #43, 0.12.10); an opaque tint is drawn as it is. |
| `rect`, `ellipse`, `diamond` | Tint fill or none, outline from the fill's "on" colour (or the strong border token for "none"). Text centred, at the sticky size, in the part of the shape that holds text: all of a rectangle, the square inside an ellipse (w/√2), the square inside a diamond (w/2), less the padding. If the text does not fit, the shape is drawn taller (product 6.3), and that height is sent with the text. |
| `text` | Text only, in one of three sizes (16, 24, 40 board units). Without `fixed_width` the box grows sideways; its stored `w` and `h` follow the text. Selected, its frame stands 6 screen pixels off the text (`TEXT_FRAME_PX`), with its two side handles on that frame (issue #43, 0.12.10). The board lays text out again once the canvas has loaded Inter: until then the browser measured in the narrower fallback font, so a text box was drawn too narrow for its text. |
| `table` | Grid lines from the border token. Column widths from `col_widths`, row heights from the tallest cell. As built in step 7: a surface-coloured box with a strong-border outline; cell text is 14 board units with 8 of padding, in the text token (soft lines at far zoom). Since issue #45 (8 Dec 2026) the first row is a header: filled with the secondary background token (a translucent tint in both themes) and closed by a line in the strong-border token, drawing only, in the PNG export too. `canvas/draw/table.js` gives the rows, columns and cell frames to drawing, hit testing, the editor and the tools. |
| `arrow` | Line from the secondary text token with an open arrowhead at the `to` end: two lines of the line's own width, meeting at the tip (spec #178; `headSegments` in `draw/arrow.js`, used by the canvas, the Quick-add preview and PNG export, since all three draw through `drawElement`). Before, a filled triangle; no data changed. Label half way along on a small surface-coloured box. As built in step 5: the line is 2 board units wide, the arrowhead 12 long, the label 14 high with 4 of padding (`limits.js`); since 0.12.10 (issue #43) the label is 16 high, as big as a shape's text, with 5 of padding; the border-strong token of the first design was too faint on the dark theme. |
| `section` | Tint fill at low strength, name above the top-left corner. As built in step 6: the tint at 18% with a border in its "on" colour at 50%. Since 0.12.10 (issue #43): in the light theme the fill is the tint at 60% of the token's strength; in the dark theme it is the tint's "on" colour at 12%, because the default blue was almost invisible on the dark board, where its tint is an opaque grey; the border is the "on" colour at 55% (light) and 80% (dark); the name in the primary text token at 13 screen pixels at every zoom, cut with "…" at the frame's width; with no name, "Section" in the secondary text token. |

- Locked elements show a small lock icon when selected (overlay). As built in step 6: the design system's `square-lock-02`, 16 screen pixels, on a round badge at the top-right corner of the box.
- The stored `w` and `h` are kept in step with what is drawn (section 11), but drawing always uses the measured layout, so two people's last writes never make a sticky look wrong.

### Arrows

- An attached end sits on the anchor of its element (`top`, `right`, `bottom`, `left`, the middle of that side). It is worked out at draw time, so moving or resizing an element sends no change to its arrows.
- A free end sits at its stored point.
- **Elbow routes** (`route.js`): leave each end away from its element by a gap from `limits.js`, then join with 2 to 4 right-angle segments. The route avoids its own two end elements only, and may cross others. Without an anchor, the nearest side facing the other end is used.
- **A branch back along a row** (spec #183). An elbow arrow from the last element of a row back to the first, with no anchors, takes the facing sides and runs straight back through the elements in between; its label, half way along, lands on one of them. With `from_anchor` and `to_anchor` both `bottom`, it runs down, along below the row and up, and its label sits below the row. This is what `SKILL.md`'s flow example sends. No change to `route.js`: a test in `gui/arrows.test.js` checks both cases for a row of three (rectangles, a diamond, a shorter last element).
- **As built in step 5.** The side facing the other end is the one whose diagonal sector of the element holds the other end's point (a free point, or the other element's centre); the server uses the same rule when it frees an end. The elbow route tries a few candidates between the two stubs (one bend either way, or two bends on the middle line or just outside both elements), and keeps the shortest that does not cut through either end element or turn back on itself, with a small cost for each bend. The gap is 24. An arrow whose attached element is missing (deleted, not yet freed) is not drawn until the freed arrow arrives.
- **The Quick-add preview** (issue #178, 10 Dec 2026). While the pointer is on the plus, the overlay draws, see-through, the element a click would add and the arrow that would join it. Both come from `quickAddParts`, the same function the click uses, and the arrow is drawn by `drawArrow` with its geometry from `arrowGeometry` (the new element's box is given to it by hand, as it is not in the store yet). So the preview's arrowhead is always the same as every other arrow's. The plus itself gives way to the preview while the pointer is on it. Until issue #178 the preview drew its own straight line and filled head across the 40-unit gap, exactly where the plus button sits; the plus is 22 screen pixels across, so at 50% the whole 20-pixel arrow lay inside the plus and read as its cross, and at 100% only short ends showed. That is why the arrow seemed to be missing on some pluses and at some zooms.
- `draw/arrow.js` works out an arrow's geometry (route, label frame and the box around both) for drawing, hit testing and the grid. The board keeps an index of which arrows are on each element, so an arrow gets its grid cell again when one of its elements changes. While an element is dragged or resized, or a label typed, its arrows are drawn from where it is shown.

### Tokens

- `tokens.js` reads the needed `--pana-*` values into one plain object (`readTokens`); `readLightTokens` reads the light theme's values whatever the page shows, for the board card thumbnail (section 17). Each value is set on a hidden probe element and read back as a computed colour, because the "on" tints use `light-dark()`, which only a real element resolves. It reads the nine tints and their "on" colours, text, border, surface, accent, focus ring, the Elevation shadows, the Motion durations, and the Type families and sizes.
- Read on boot, and again when the theme changes (a `MutationObserver` on the root's theme attribute and a `prefers-color-scheme` listener; how Pana signals a theme change is **unknown**, section 24). Then the scene redraws.
- Elements store token names (`yellow`, `blue`), never colour values.

### The Pana glow

Elements that arrive in a pull with `via: "pana"`, and that this browser had not seen at that board version, get a soft accent glow on the overlay that fades over about 2 seconds, with the Motion easing. Nothing is stored.

## 10. Pointer, keys and tools

### Pointer

- Pointer events on the overlay canvas. One active tool at a time.
- **Pan**: Space plus drag, the hand tool, two-finger trackpad scroll, mouse wheel (Shift for sideways).
- **Zoom**: Ctrl or Cmd plus wheel, trackpad pinch (arrives as Ctrl plus wheel), the zoom control.
- **Links**: a viewer's click on a link opens it; for an editor a click selects, and Ctrl or Cmd plus click opens it (product 6.3). It opens through a real `<a target="_blank" rel="noopener noreferrer">`, the way other tricks open links. Hovering a link shows a Tooltip with its address, and the pointer cursor when a click would open it. `canvas/draw/frame.js` finds the link under the pointer from the same layout the canvas draws.
- **Hit testing**: from the grid index, top z first, with a tolerance of 6 screen pixels for arrows and handles. A section is hit only on its name or its border, so clicks inside it reach the board (and box select works inside it). As built in step 6: in drawing order, so anything on a section wins over it; the border reaches 6 screen pixels either side of the frame's edge; the name sits outside the frame the grid knows, so the board checks the names of its live sections apart.

### Tools

| Tool | Key | Notes |
|---|---|---|
| Select | V | Click, Shift-click, box select (skips locked elements and what others hold, does not take a section unless the box contains all of it), Ctrl or Cmd plus A (also skips what others hold). A click on an element someone else holds does nothing and shows a Tooltip with their name. At most 1,000 elements: a bigger box select keeps the first 1,000 and a Toast says so. |
| Hand | H | |
| Sticky | S | Click places a sticky in the last used colour, centred on the pointer, and opens its editor. |
| Text | T | Click for a growing box, drag for a fixed width (narrower than 40 counts as a click). A text box left empty is deleted when its editor closes. |
| Rectangle, ellipse, diamond | R, O, D | Click for 200 by 200, or drag (Shift for a square). A new shape takes the last fill picked for a shape, blue at first. |
| Arrow | A | Drag from an element; anchor dots show on the element under the pointer. Drop on a dot to attach, on empty board for a free end. Locked elements show no dots. As built in step 5: an end within 12 screen pixels of an element attaches to it; within 16 of a dot it takes that dot's side, elsewhere it takes no side (the side facing the other end). A press inside an element starts from it the same way. A drag shorter than 8 screen pixels makes no arrow. The new arrow is selected and the tool goes back to Select. It takes the last style picked, straight at first. |
| Section | F | Drag a frame. As built in step 6: a click places one 600 by 400 centred on the pointer, a drag at least 100 a side. It takes the last colour picked for a section, blue at first; its name field opens, and the tool goes back to Select. |
| Table | button only | Popover with two NumberInputs (rows, columns), then click to place. As built in step 7: 3 by 3 at first; the table is centred on the click, selected, and the editor opens on its first cell. The NumberInput component was added to the vendored design system for this. |
| Vote | button only | Opens the vote dialog when no round runs; while one runs, enters voting mode (below). |

- Escape returns to Select. After placing one element the tool returns to Select, except the sticky tool, which stays for quick writing. Escape in a sticky's editor closes the editor and, when the sticky tool is on, also returns to Select, keeping the sticky selected: one press, not three (issue #45, 8 Dec 2026).
- **Quick-add** (product 6.2; issue #178, 10 Dec 2026). A hovered sticky or shape shows one plus button on the overlay: the one on the side nearest the pointer (`nearestSide` in `canvas/overlay.js`, the distance to each edge in screen pixels; inside the element the diagonals split it). The hover, and so the plus, stays while the pointer is on the element, on the plus, or anywhere between the element's edge and the outer edge of the pluses (measured in screen pixels, so it works at every zoom). A plus wins over a neighbour element under it. Only that plus takes a press: drawing and hit testing use the same side choice (`plusHit`), with the reach of before (the plus's radius, 11, plus 2 screen pixels). No plus on an element someone else holds, while an editor is open, or with the arrow tool. A click adds an empty copy of the same kind on that side, 40 units away (a sticky of the same colour and width, or the same shape, size and fill), joined by an arrow bound to both, in the last arrow style, and opens its editor: one change set, one undo step. Dragging from the plus onto an element draws only an arrow to it; dragging to empty board puts the new element there, joined by an arrow with no anchors. Ctrl or Cmd plus Enter in a sticky's editor adds a sticky to the right. The row and column pluses of a table are separate (`tools/table.js`) and unchanged. `tools/quickadd.js` (`quickAddParts`) gives the new element and arrow to both the click and its preview (section 9, "Arrows").
- The toolbar shows only what the role allows. A viewer gets the hand tool, zoom, fit and the shortcuts panel, and can open links.

### Selecting, moving, resizing

- Drag the selection to move. An arrow key nudges it by 1 screen pixel, Shift plus an arrow by 10, worked out in board units at the current zoom.
- **Dragging a section** moves the elements whose centre is inside its frame when the drag starts, plus free arrow ends inside it. Attached arrow ends follow their elements by themselves. As built in step 6 (`tools/section.js`, `contentsOf`): the centre of the drawn box; never another section; not a locked element or one someone else holds; an arrow's free ends outside the frame stay. Nudging a section carries its contents too. A locked section does not move. The name field (`ui/sectionname.js`) is a small design system TextInput over the name, opened by a double-click on the name or border, by Enter, and on a new section; Enter or leaving it keeps the name, Escape puts the old one back.
- **Lock and unlock, as built in step 6.** Ctrl or Cmd plus Shift plus L, or "Lock" in the menu, locks the selection; when all of it is locked already, it unlocks. A click still selects a locked element. A drag that starts on a locked element moves nothing; the first move of that drag shows the Toast "Locked. Unlock it to move it." (`lock.cannotMove`), once per drag (issue #45). With any locked element selected, the options bar shows only "More", and when all are locked, the menu holds only "Unlock". An arrow attaches to a section only when let go near its border.
- **Resize** handles depend on the type: stickies have one side handle, a circle on the middle of the right edge of a selected sticky, and a click on it switches between the two widths; shapes and sections resize freely (Shift keeps the proportions); text boxes change width; tables resize by their column lines; arrows show end handles instead.
- **Alt + resize** (Option on a Mac; issue #178, 10 Dec 2026). On a shape or a section, Alt grows the box from its centre: the side opposite the handle moves by the same amount (`resizeBox(..., fromCentre)` in `canvas/draw/frame.js`). It combines with Shift. Alt is read on every pointer move, so letting go of it during the drag goes back to the opposite edge staying put. The minimum sizes are the same (20 for a shape, 100 for a section). As for every resize, one `set` is sent on release. Text boxes, stickies and tables ignore Alt. The shortcuts panel has a row for it (`resizeCentre`, shown as "Option" on a Mac).
- **Arrows, as built in step 5.** A selected arrow is marked along its route, not with a box, and one selected arrow that is not locked shows a round handle on each end. Dragging a handle moves that end with the same rules as the arrow tool (dots, attach, free), and sends one `set` of both ends and the box on release. Dragging or nudging a selection moves an arrow's free ends only; attached ends stay on their elements. A box select takes an arrow when the box around its route is inside. Others' holds on an arrow are drawn along its route in their colour.
- **On release**, one `store.apply` with a `set` of `x`, `y`, `w`, `h` for each element that changed. One undo step.
- Other people's changes arriving never clear my selection. An element in my selection that someone deletes leaves it.
- **My selection is my hold.** `sync.js` sends the selection's ids as `holding` with every request, so others see my border and the server refuses their changes to it (section 14).

### Delete

- Delete or Backspace, or the menu. In the same call, every live arrow attached to a deleted element gets its end turned into a free point at its last position, so undo covers it (the server does the same for anything left attached). As built in step 5, the `set`s go before the `delete`s, and a locked arrow or one someone else holds is left to the server, so the call is not refused.
- Deleting a section deletes its frame only.
- A Toast with "Undo" (step 8). It undoes that delete even if other steps came after it, with the usual rules (section 12).

### Keys

- Listened for on the document, not only on the board area (issue #36). A clicked button keeps the focus, and a closed tip or dialog leaves it on the page or on the button that opened it, so a listener on the area alone missed every key after a click. `ui/keys.js` (`boardKeySource`) says which keys are the board's: every key while the board area has the focus; every key while nothing has it (`<body>`); and, on a button of the board's own chrome (the toolbar, undo, zoom, the options bar, the top bar, a tip's "Got it" and "Next"), every key but Enter, Space and Tab, which press the button or move on. While a dialog or an auto Popover (a menu, the table picker) is open, only the board area gives its keys to the board; tooltips and the tips are manual Popovers and do not count. Text fields, the editor, dialogs, menus, Popovers and the hidden list keep their keys, and so does a key already used there (a button group's arrow keys, a tip's Escape). While text outside the board area is selected, Ctrl or Cmd plus C and X copy that text and only the board area gives them to the board. When the board takes a key from elsewhere, the focus goes back to the board area, so the next keys, Space for the hand, the arrow keys and the copy and paste events land there too; a key that moved the focus itself (Enter opens the editor or a section's name, "?" the shortcuts panel) leaves it where it went.
- One table, `ui/help.js`, lists every shortcut with its key, its action and the role it needs. It is both what binds the keys and what the shortcuts panel shows, so the two never disagree.
- Never bound: Cmd or Ctrl plus K (the SDK's).
- Lock and unlock: Ctrl or Cmd plus Shift plus L. Duplicate: Ctrl or Cmd plus D. Undo: Ctrl or Cmd plus Z. Redo: Ctrl or Cmd plus Shift plus Z, or Ctrl plus Y. Copy and paste: Ctrl or Cmd plus C and V. Fit: Shift plus 1. Shortcuts panel: "?".
- As built in step 12: the table (`SHORTCUTS` in `ui/help.js`) gives the toolbar its tool letters and fills the panel. The other keys stay bound where steps 3 to 8 put them (`ui/board.js`, `tools/select.js`, `tools/table.js`); a test (`tests/gui/finishing.test.js`) checks that each of them is a row of the table.

### Shared board timer (#200)

The Timer button beside Members opens a Pana Popover titled "Timer" with the time picker (`ui/timepicker.js`, below; default 3:00, choices 1, 3, 5 and 10 min, no "No limit"), the line "Everyone on the board sees the same clock." and "Cancel" and "Start timer". During a countdown, the button shows the time and opens Pause or Resume, +1 min and End. Phone users and Viewers have the same controls. The timer stays in the header during a vote; the vote's clock sits in the vote bar, with its own deadline.

**One timer, two uses** (#215, 15 Dec 2026; mockup `R1215Timer`). The board timer and a vote's time limit use the same two pieces: the time picker and the clock pill. `timePicker({ t, minutes, presets, noLimit })` is a big tabular clock ("3:00", or "No limit") between two IconButtons, − and + (one minute each, 1 to 60; − below 1 gives "No limit" when allowed, + from "No limit" gives 1:00), and a row of ToggleButtons for the presets, the one matching the clock pressed. It answers `minutes()` (0 for "No limit"). The clock pill (`.timer-pill`) is the same in the header's Timer button and in the vote bar: tabular digits, neutral while it runs, the warning colour in the last 10 seconds (`VOTE_WARN_S`) and at "Time is up". Before #215 the vote dialog had a Switch and a minutes field, the timer a minutes field, and the vote clock sat apart at the top right of the board.

`ui/timer.js` uses the remaining seconds from each board reply and a local monotonic deadline. Older revisions are ignored. The last ten seconds use the warning colour. At zero the button says “Time is up” and opens the start form again. Closing the board clears local updates.

### Voting mode

- **Starting** (#209, #211, #212, 15 Dec 2026; mockup `R1215StartVote`). The Vote button opens the Dialog "Start a vote" (BottomSheet when narrow). Its fields: "Question (optional)", a TextInput with the placeholder "Which ideas first?" and no autofocus, so Enter or "Start vote" starts at once; "Votes each", a stepper (an IconButton −, a NumberInput, an IconButton +; 3, from 1 to 20); "Time limit", the time picker with "No limit", 1, 3, 5 and 10 min (3:00 by default). One line under them: "Votes are secret until the vote ends." The footer has the link Button "Past votes (3)" at the start, shown once `list_votes` answers with at least one past vote, and "Cancel" and "Start vote" at the end. "Start vote" sends `start_vote` with the trimmed question (may be empty), `votes_each` and `minutes` (0 for "No limit"). Shown to everyone who can edit. Before #209 the question was required and focused, and long helper lines explained the votes and the minutes.
- **The countdown** (step 14, 8 Dec 2026). `votetimer.js` (no DOM) keeps a deadline on my own clock from `vote.ends_in`, and moves it only when a later answer disagrees by more than 2 seconds, so the countdown does not jump with each poll. While a timed round runs, a one-second interval updates the clock ("2:41 left") in place, so the bar's buttons keep their focus; the bar is built again only when the phase changes. In the last 10 seconds (`VOTE_WARN_S`) the Banner turns from info to warning. At 0:00 it says "Time is up", "End vote" goes away, a click on an element only shows that as a Toast, and each second asks the sync loop for a pull (`sync.hint()`), which brings `vote.ended` and the totals. If `end_vote` answers `no_vote` (the round ended meanwhile), the bar asks for a pull instead of showing an error. A change in `ends_in` alone does not redraw the bar. Since 0.15.5 (#135) the clock is big and on its own (`.board-vote-bar__clock`, 28 px, bold, tabular figures, in a bordered box) between the Banner's text and its buttons, and turns to the error colour in the last 10 seconds and at "Time is up".
- **Closing by itself** (0.15.5, #135). When everyone on the board who can vote has used all their votes (not the phone view), the round ends 10 seconds later (`VOTE_GRACE_SECONDS`), so a last vote can still be moved. The `vote` object then carries `closing_in`, and the bar adds "Everyone has voted. Closing in 8 s" after its line. `closing_in` has its own deadline, like `ends_in`, and the same one-second interval counts it down in place, so a poll does not build the bar again; only whether the round is closing (a number or null) counts as a change. At 0 it asks for a pull. Taking a vote back, or a deletion that gives votes back, clears it on the server, and the line goes on the next reply. An untimed round shows no clock while it closes.
- **The bar and the clock** (#215, 15 Dec 2026; mockup `R1215VoteBar`). While a round runs, one bar at the top of the board (a Banner) holds the whole round: the question (or "Vote on the ideas" when it has none), my votes left as small hearts (`votes_each` hearts, `left` of them filled in my colour) with "1 left", the clock pill, and at the end "End for all" when the `vote` object says `can_end`, else "Started by Juan" (`started_by_name`) in the secondary text colour. The clock pill (`.timer-pill`, the board timer's) shows "2:41", the warning colour in the last 10 seconds and "Time is up" at zero. An untimed round shows no pill, except while it closes because everyone has voted: then the pill says "Everyone has voted · 0:10" in the warning colour and counts down, timed or not. Only the pill's text changes each second, so the bar's buttons keep their focus. From #169 to #215 the clock was a pill of its own at the top right of the board (`.board-vote-clock`) and the bar said "You have 3 of 5 votes left" and "End vote". Everyone who opens the board enters voting mode, viewers included, and stays in it until the round ends.
- **The board is read-only** (#169). While a round runs, the toolbar tools stay in place but are disabled, with the tooltip "Not while a vote is running"; the board menu's rename, Members, Group, roles and Trash are disabled too. Every key that changes the board (Delete, Backspace, paste, duplicate, undo, redo, lock, typing on a selection) does nothing, without a message. Text editing cannot start. When I first see a running round (a `vote` object that was null before), the board closes any open text edit and sends it, with any other unsent changes, in one `sync`, then enters voting mode; from then on, the sync loop sends no element changes. The server takes that last `sync` only in the first 5 seconds of the round; if it answers `vote_running`, the board drops the changes and shows the Toast "A vote started. Your last change was not saved." When the round ends, everything is enabled again. The undo history is kept across the round.
- **Voting.** In voting mode the select tool is replaced: a click on a sticky, shape or text box sends `vote` with `delta: 1`; a click on one of my hearts sends `delta: -1`. The pointer is a heart cursor (`cursor: url(...)`, 32 pixels, the same sticker heart as my votes: my people colour, a white outline, a soft highlight and a shadow; #213) over a sticky, shape or text box when I have votes left, a "take back" cursor over one of my hearts, and the normal arrow everywhere else, so it shows what a click will do. Locked elements and elements others hold can get votes. A click on an arrow, a section or a table shows a Tooltip, "You can't vote on this". My selection is cleared on entering, so I hold nothing while I vote.
- **My hearts** (#169, #213). The overlay draws one heart per vote in my colour, from `vote.mine`, as a sticker: a white outline, a soft highlight on its upper left and two shadows (a close one and a wide soft one), so it sits on top of the element. A heart is 34 pixels across with its outline at any zoom (`VOTE_HEART_R` 15). The first heart hangs over the element's top-right corner (its centre 4 pixels inside it); the next ones fan out leftwards along the top edge, 20 pixels apart so they overlap, each tilted a little its own way by its place (the corner heart too, even alone, so it never snaps as votes come and go), then on more rows when the element is narrow, but only as many rows as reach into it (at least one heart). The corner heart is drawn on top. No X. Hovering one of my hearts shows the Tooltip "Click to take back". Nobody else's hearts exist in the browser: the server never sends them. From 0.15.5 to #169 they were dots with a small white X (`dotCross`), which read as "not voting"; from #169 to #213 they were flat 14-pixel hearts with a ring of the surface colour, inside the corner.
- **The pop** (#213). Adding a vote pops its heart in: it grows from nothing to 1.3 times its size in 120 ms, dips to 0.9 and settles at 1 by 300 ms, swinging from a small tilt into place, while five small dots in my colour and white fly out and fade. Taking a vote back shrinks the last heart on that element to half, drops it 10 pixels and fades it out in 160 ms. The motion compares my counts with the last ones the overlay saw (`makeHeartMotion` in `draw/vote.js`), so a vote that comes back from the server or from another tab of mine moves the same way; the first look at a round and its end move nothing. The overlay asks for frames only while a heart moves. With `prefers-reduced-motion`, hearts appear and go with no pop and no burst. The PNG export and the thumbnails never show my hearts (only the totals of an ended round go into the PNG), so they are unchanged.
- **First-use tip** (#169). The first time I am in a round, the first-use tips (section on tips) show "Click an idea to give it a heart. Click your heart to take it back." once, and never again on this device. The bar has no line on how to vote.
- **No leaving.** There is no "Leave vote" (removed in #169): Escape and the toolbar do not leave voting mode, because nothing else can be done on the board until the round ends. Pan and zoom work as usual.
- **End for all** (#210, 15 Dec 2026; mockup `R1215EndForAll`). The server sets `can_end` for the starter, and for the Owner, Admins and the Host only while the starter is not on the board. "End for all" opens an alert Dialog: the title "End the vote for everyone?", the line "2 of 5 people still have votes left." with their names under it (`vote.waiting`, `vote.here`), or "Everyone here has used their votes.", and "Everyone sees the results at once."; buttons "Keep voting" and "End for all" (primary). Only the second sends `end_vote`.
- **Ending.** When `vote.ended` is true, the bar shows the question, the results line below and "Results" and "Clear from board" (for everyone who can edit), which sends `clear_vote_results`. Each element in `vote.totals` gets a pill with its count. The pill sits on the top-right corner, half outside the element. The winners, the elements with the single highest total, ties included (`winnerIds`), get a success-colour pill with a star ("★ 5") and a thin success-colour border, 2 pixels, on the element's own outline; no wash, so the element's colour and text are untouched. Every other element gets a neutral pill (#169; from 0.15.5 to #169 the winners had a 35% wash and a 5-pixel frame, and before 0.15.5 the three highest got a dashed frame). The bar says "Vote ended. Most votes: <text> (5)", the first line of each winner's text, at most 40 characters, or "Vote ended. Most votes, tied: <text>, <text> (4)" with at most three winners (`vote.winners`, `vote.winners_tied`). The interface never says "Winner". PNG exports draw the totals as neutral pills: `png.js` does not mark the winners yet.
- **The results dialog** (#214, 15 Dec 2026; mockup `R1215Results`; `ui/voteresults.js`). When this browser sees a round it saw running come back ended, it opens the Dialog "Vote results" (BottomSheet when narrow) for everyone, viewers and the phone view included; a board opened after the end does not open it. "Results" in the bar opens it again. At the top, a SegmentedControl with "This vote" and "Past votes · 3". "This vote" shows the question; the line "5 people voted · 15 votes · ended by the timer at 10:24" (`vote.people`, `vote.votes`, `vote.end_reason`, `vote.ended_at` in my local time; "ended early at …" for `person`, "ended when everyone had voted at …" for `all_voted`); and a list of the ideas with votes, highest first, ties by name (`rankRows`): the place, the first line of the text (40 characters, `ideaName`), "★ Most votes" (a success Badge) on the winners, a bar (a track with a fill as wide as the total's share of the highest total, success colour for the winners) and the total. The first five show; "Show all 9 with votes" shows the rest. Footer: "Clear from board" (everyone who can edit, while these results are on the board) and "Done". Nobody voted: "Nobody voted." in place of the list.
- **Past votes** (#216, 15 Dec 2026; mockup `R1215PastVotes`). The tab "Past votes" (also reached from "Past votes (3)" in "Start a vote") calls `list_votes` and lists every ended round of the board, newest first, as a List: the date and time ("Today, 10:21", or the short weekday, day and month, then the time, in my language), the question, the idea with most votes ("Lighthouse", or "Weekly report, tied with Old dashboard") with its total in a Badge, and "5 people · 15 votes". Empty: "No past votes on this board yet." A click opens that round in the same results view, read-only, with a back IconButton in the header to the list (`setBack`); its footer has "Show on board" (editors, disabled while a round runs) and "Done". "Show on board" sends `show_vote_results`; the answer's `vote` object puts those totals and winners on the board and in the bar. Ideas whose element no longer exists are not counted (the server drops them). The list is loaded each time the tab opens; it is not cached.
- **Undo** never touches votes. Vote calls are events, outside `store.apply` and the history.
- **Phone view:** the bar and the results show, the results dialog too; voting is not possible there.
- **How it was built** (step 10, 8 Dec 2026; where it differs from or adds to the points above; where #169 changed the points above, they win: no "Leave vote", hearts instead of dots, no hint line, the clock out of the bar, the new winner marks):
  - The Vote button is a secondary Button with a checkmark icon next to the toolbar, not a toolbar tool. It always reads "Vote", so the toolbar does not move when a round starts (issue #42). While a round runs it shows a small success-colour dot; while I am not voting, its title and accessible name also say "A vote is running. Click to vote." A viewer can use it only then; the rest of the time it keeps its place but is hidden (`visibility: hidden`, `inert`). The dialog's votes field is a TextInput of type number, because the design system has no NumberInput.
  - Voting mode turns the hand tool on, so a drag on empty board still pans; a click (a press and release that moves under 4 pixels) on an element votes. Picking another tool, or Escape, leaves voting mode like "Leave vote". A new round puts everyone in voting mode, including someone who left the last one.
  - A click on an arrow, a section or a table shows the Toast "You can't vote on this" (the errors table's choice), not a Tooltip.
  - My dots were 7 pixels in radius (14 across at any zoom; 5 before issue #42), in my people colour (since 0.15.5 `my_color` from the reply, the colour the host gives me on this board; before the first reply, the base colour of my caller id, `baseColor` in `colors.js`); the hearts of #213 take that colour and replace the dots' size and place (see "My hearts"). While I am in voting mode I select nothing: a right-click, Ctrl+A or a link does not select or open anything. A click on any of my hearts on an element takes one vote back. Inside the element, a heart reaches its full size while my hearts cover little of the element, and on an element at least three hearts wide and tall (60 pixels) a click within 5 pixels of it counts too. As my hearts cover more of the element (`heartCover`; from a sixth to a half, around `HEART_COVER_MAX`, a third), that reach shrinks smoothly to the middle of the heart (half its size, 15 pixels across), so a small element zoomed out, or a short one with several hearts, still takes new votes, and one more heart never halves the others' reach at once. The rules for a click are in `voteTarget` (`draw/vote.js`), with tests. Outside the element only the corner heart counts, the part that hangs past the corner or past a very small element; the fan along the top edge never does. Where that overhang lies over another sticky, shape or text box, that idea's own hearts come first, then a click votes for it, but for the middle of the corner heart, which still takes my vote back. A shape behind the voted idea's top-right corner (a zone it sits on, even when the idea pokes past its edge) never takes that click, and with no votes left the click takes my vote back. A click anywhere else outside it never takes a vote back. With no votes left, a click on an element shows the Toast "You have no votes left."
  - The counter moves at once on a click; vote calls go one after another, and while one is waiting a pull's `vote` object does not overwrite it.
  - Results: a pill with the count at the element's top-right corner. Since 0.15.5 (#135) the winners (the single highest total, ties included: 5, 5, 3 marks two) get a box 7 pixels outside the element with rounded corners (radius 10), filled with the success colour at 35% and framed in the success colour 5 pixels wide, and their pill is in the success colour with a star before the count. Results are told by colour only: no dashes. From issue #42 to 0.15.4 the three highest totals got a 3-pixel dashed frame instead. They are drawn on the overlay; PNG export draws the plain pills only.
  - The bar is an info Banner with the prompt as its title, the votes left and "Started by <name>" on one line, "Click an idea to vote, or your dot to take it back." on a second line in the secondary text colour while I am in voting mode, and its buttons in the Banner's end slot. While a vote is on the board, a viewer's "View only" Banner gives way to it.
  - Proposed sizes in `gui/limits.js`: dot radius 7, extra hit distance 5 and gap 4 (screen pixels), top 3.

## 11. Editing text

### The editor

- Double-click (or Enter on a selected element) opens `text/editor.js`: a `contenteditable` `div` placed over the element in the DOM layer. It uses the same font family, size, line height and padding as the canvas, scaled by the zoom with a CSS transform. The canvas skips drawing that element's text while it is open.
- For a table cell, the editor covers the cell. Tab moves to the next cell, Shift plus Tab to the previous one.
- **Tables, as built in step 7.** A click on a cell of the table that is already selected (alone) selects that cell; a double-click on any table opens the cell under it; Enter opens the first cell (or the first cell of the selected row or column), or the selected cell. Selected cells (`state.table.cell` to `state.table.focus`, a range the person picked) take the keys first: the arrows and Tab move, Shift plus an arrow or a click grows the range, a drag sweeps it instead of moving the table, Delete clears, Escape goes back to the table, Enter or F2 edits, and a typed character opens the editor with that character in place of the text, in the editor's own undo step. Copy, cut and paste use tab-separated text; a paste grows the table up to its limits. The cell left after the editor closes only aims the style controls: keys, copy and paste then go to the table. While a cell is edited, the formatting bar also holds the cell's text size and its Fill and Text colours. Tab in the last cell adds a row and goes to its first cell. The editor takes an `onTab` option, so list lines in a cell are indented with the bar only. The formatting bar sits above the table's column handles, over the cell's column. While typing, the canvas draws the table with the editor's text, so the row grows at once; the text goes as a `set` of that one cell (null when empty) with the table's `w` and `h`. The overlay marks the cell being edited.
- **The handles of a selected table** (`tools/table.js`, `attachTable`, which takes the pointer on the overlay before `tools/select.js`): a bar above each column and beside each row, 12 screen pixels wide and 4 from the table. A click on a bar selects that row or column (marked on the overlay); Delete removes it (never the last one), Escape lets it go. Near the bars, the plus of the nearest row or column edge shows, 11 pixels in radius as the quick-add pluses (8 until 0.12.10, issue #43), outside the bars; it shows anywhere from beyond the pluses down to the table's edge, and a click within 5 pixels of its circle reaches it; a click adds a row or column there (a `table` insert and a `set` of the new size, in one call). Only the plus that shows can be clicked. Dragging a column line, within 5 screen pixels, in the bars or in the table, resizes that column (at least 40); the new width is drawn on the overlay and sent on release as one `set` of `col_widths`, `w` and `h`. Proposed sizes in `gui/limits.js`.
- Click-away, Escape, or a tool change closes it.
- The element must be in my selection, so I already hold it (section 14). Opening the editor on a table cell holds the whole table.

### The text object

- `text/model.js` holds `{"s": "...", "marks": [...]}` as in `whiteboard-backend.md`, section 6: bold ranges, links with an address, and list lines with `list` and `level` (1 to 3).
- `text/dom.js` turns the model into DOM (`<b>`, `<a>`, list lines as `div`s with data attributes) and back. Only these are allowed. Everything else is dropped on the way back.
- **Paste into the editor** is cleaned to plain text, keeping bold, links and list lines only.
- Links must start with `http://`, `https://` or `mailto:`. Anything else stays as plain text.
- Numbered lists count 1, 2, 3 at level 1, a, b, c at level 2 and i, ii, iii at level 3. The number is worked out when drawing, never stored.

### The formatting bar

A small floating bar above the element being edited, in the board's DOM layer (as built in step 4: a toolbar of design system IconButtons, not a Popover, so the editor keeps its focus and selection): bold, bullet list, numbered list, outdent, indent, link, and, in a text box only, the text size (spec #178): after a divider, small icon buttons from `ui/choice.js`, as the arrow style in the options bar (Small, Medium, Large, with Tooltips and `aria-pressed`). Size is for the whole text box: one `set` of `size`, one undo step. This is the only place to change it: the options bar of a selected text box has no size (10 Dec 2026). Stickies, shapes and table cells have no size, so their bar has none. Ctrl or Cmd plus B toggles bold. Tab and Shift plus Tab indent and outdent a list line, except in a table cell (there, use the bar). On a line that is not in a list, Tab moves focus as usual, so a keyboard user can leave the editor. The link button opens a TextInput row inside the bar: "pana.example" becomes `https://pana.example`, an email becomes `mailto:`; anything else shows "A link starts with http://, https:// or mailto:". With nothing selected, the address itself goes in as a link. Pasting an address over selected text links it.

How typing works (step 4): the editor is `contenteditable="true"`. Plain typing goes through the browser and is read back into the text object after every input, and the editor is drawn again from the model so it always holds one `div` per line. Enter, Backspace at the start of a list line (it ends the list there), Tab, Ctrl or Cmd plus B, and paste go through `text/model.js` and put the caret back by character offset. Enter on a list line goes on with the list; Enter on an empty list line ends it. Ctrl or Cmd plus I and U do nothing (no italic or underline in the MVP). Drawing the editor again clears the browser's own undo, so the editor keeps its own history while it is open: Ctrl or Cmd plus Z undoes, Ctrl or Cmd plus Shift plus Z and Ctrl plus Y redo. A command or a paste is one step; typing that comes within a second of the last key joins one step. The history ends when the editor closes; board undo (section 12) takes over from there. While typing, the canvas draws the element with the editor's text, so a shape or a text box grows at once, before the text is sent.

### Line breaking

- `text/layout.js` lays a text object out: bold runs are measured in bold, and a list line is indented by 24 board units per level at the sticky size (1.5 times the font size; the editor uses 1.5em), with its marker in the indent. It breaks text into lines with the browser's rules for normal text: break at spaces, break a word longer than the line anywhere, keep explicit new lines. It measures with a function passed in (the canvas `measureText` in the browser, a fixed-width stub in tests).
- The editor uses `white-space: pre-wrap` and `overflow-wrap: anywhere`, which follow the same rules, so the lines match when editing starts and ends.
- Results are cached per element and zoom step, and dropped when the text, width or font changes.

### Sending while typing

- While the editor is open and the text has changed, the editor queues one `set` of `text` about once a second, and one more when it closes.
- When the text makes a sticky, shape or table taller, `h` is sent in the same `set`. Never `x` or `y` with text.
- My hold on the element is renewed by every pull while the editor is open. Closing the editor keeps the element selected; clicking away empties `holding` at once, through the next `sync`, or an immediate `pull` if nothing is queued.

### Losing the selection lock

If presence shows someone else holding an element in my selection since earlier than me (their time in `presence` against mine in the reply's `holding`; on a tie, the lower caller id wins, as on the server), or a change of mine comes back refused as `held`:

- The element leaves my selection. An open editor on it closes, what I typed is dropped, and the element goes back to the server's copy.
- A Toast says "<name> has this selected."

## 12. Undo and redo

- `history.js` keeps, per open board, a list of steps. A step is what one action sent: for each element it touched, the element as drawn before and after, and the table changes it made.
- At most 100 steps (`MAX_UNDO`). Cleared when the board is closed.
- Undo works the inverse out from those copies against the board as it is now, and sends it through `store.apply`. What the undo did becomes a step on the redo list, so redo is the inverse of the undo, with the same rules. A new change clears the redo list.
- Some actions join one step: everything typed while one editor (or one table cell's editor) is open, and arrow-key nudges of the same elements less than a second apart (`NUDGE_JOIN_MS`). A paste is one step, however many calls it takes to send; so is a duplicate. A new section and the name typed into it right away are one step, so one undo takes the section away (issue #218, 15 Dec 2026).
- Every section change is one step: create, rename, resize, move with what is inside it (one call), and delete. Deleting a section deletes its frame only, so undoing the delete brings the frame back around what is still there.
- What the host sends back of my own changes is not "someone else's change". Undo compares only the fields a person can change: the fields the server sets (`version`, `updated_by`, `updated_at`, `via`, `deleted`, and `SERVER_SET` in `core/model.py`: `author`, `author_name`, `author_via`, `author_pana`) are left out. Until 0.16.12 `author_pana` was missing from this list, so after the host's echo every create looked changed by someone: undo of a paste, a new section or any new element did nothing and said "Someone changed this after you", even with nobody else on the board (issue #219, 15 Dec 2026). A test reads `SERVER_SET` so the two lists cannot drift apart again.
- **The hint after undo and redo** (issue #218, 15 Dec 2026). A short Toast says what was undone or redone, for 2.5 s (`UNDO_HINT_MS`): "Undo: paste, 3 elements", "Undo: new section", "Redo: move". `history.js` (`describe`) works it out once, when the step is recorded: a step's `label` (paste, duplicate) wins; else new (with the element type when there is one), delete, rename, text, lock, unlock, move, resize or change. Redo says what the first action was, not what its undo did. The strings are `undo.did`, `undo.redid` and `undo.what.*`.
- A text box left empty when its editor closes is deleted without a step, and its create is forgotten, so undo never brings back an empty box.
- Undo and redo are in the toolbar too, left of the tools, for those who can edit; each is disabled when there is nothing to undo or redo. Undo closes an open editor or section name first.
- A step with nothing left to undo (someone else changed all of it) does not cost a key press: undo goes on to the step before, and still shows the Toast.

### The inverse of each change

| Change | Inverse |
|---|---|
| `create` | `delete` |
| `set` of some fields | `set` of the earlier values |
| `delete` | `create` of the full element as it was (this also works after the tombstone is gone) |
| `table insert_row/col` | `delete_row/col` |
| `table delete_row/col` | `insert_row/col` after the same neighbour, then a `set` of its cells (and its width) |
| `table move_row/col` | `move` back after the old neighbour |

Table cells and column widths are put back one by one, as a `set` of only the cells and widths that differ. An insert or delete goes back after the nearest old neighbour that still exists, or first. The server already brought back a tombstone on `create` (step 3B), keeping its first author, so undo needed no back-end change.

### Someone else changed it since

- A field is put back only if it still holds the value I set. If not, that field is skipped. A table cell or column width is checked on its own.
- An element someone else holds, or that is locked now (unless the undo is its unlocking), or that someone deleted, is skipped. A row or column I added is kept if someone wrote in it since; a move is undone only if the row or column is still after the one I put it after.
- An undo of a create is skipped if someone else has changed the element since; an undo of a delete is skipped if the element is live again.
- If anything was skipped, a Toast names who and what (issue #219, 15 Dec 2026): "Marta changed “Onboarding” after you, so it was not undone.", with a **Show** action that selects the element and brings it to the middle of the view; it stays 8 s (`UNDO_CONFLICT_MS`). The person is whoever holds the element now, else the caller of the host's last copy (`updated_by`), by their presence or as the element's author, else "Someone". The element is its text on one line, cut at 40 characters (`UNDO_NAME_MAX`), or its type; a table is always named by its type ("Table"). With more than one element left: "Others changed 3 elements after you, so they were not undone.", counting the ones that are gone too, and Show selects those still on the board. When the element is gone, there is no Show; when none of the elements left can be found any more, the old "Someone changed this after you." stays. The rest of the step is still undone, and no hint shows.
- Steps refused by the server are removed from the history (section 7): a refused change's element is forgotten in every step, and so is every element of a call refused as a whole.
- A Pana's changes are never in this history (product 6.9).

## 13. Copy, paste and duplicate

### Copy

- Cmd or Ctrl plus C puts the selected elements, plus a section's contents at that moment (locked ones too), into the in-memory clipboard in `app.js`. It survives going back to the list and opening another board of this host, in the same tab. A Toast says "Copied".
- An arrow end attached to an element that was not copied becomes a free end where it was drawn, at copy time, so it still makes sense on another board.
- It also writes plain text to the system clipboard: each element's text on its own line, top to bottom then left to right, tables as rows with cells separated by tabs.
- No elements go to the system clipboard. Copy between hosts is Phase 2.

### Paste

- Comes from the `paste` event (reading the clipboard is not allowed in the frame).
- If the pasted plain text equals the text Whiteboard last wrote, the elements come from the in-memory clipboard. Otherwise the text becomes one text box at the pointer.
- Pasted elements get new ids. Arrows between them are rewired to the new ids; an arrow to an element that was not copied gets a free end.
- They land at the pointer if it is over the board, else next to the original, else in the middle of the view. New z keys above everything, keeping their order.
- If the `paste` event does not arrive in Pana's frame (section 24), Cmd or Ctrl plus V uses the in-memory clipboard only. As built (step 8), Ctrl or Cmd plus V waits 150 ms (`PASTE_WAIT_MS`) for the `paste` event; if it has not come, the in-memory clipboard is pasted. Copy works the same way: the `copy` event writes the text with `clipboardData`; without it, after the same wait, `navigator.clipboard.writeText` does (`clipboard-write` is allowed).
- "Next to the original" means one grid step (24) down and right of it, when the original is in view; the pointer wins when it is over the board.
- Copies of locked elements land unlocked. Pasted elements become the selection. A paste that would pass 5,000 live elements is refused before sending, with the `limit_reached` text.
- Text that is not ours: new lines are kept, tabs become four spaces, other control characters are dropped, and the text box is sized to it.
- `sync.js` splits a big paste into calls under 100 KB (section 7). Checked in step 8: 206 stickies of about 2 KB each went in 5 calls, the largest 97.5 KB, and all landed.

### Duplicate

Cmd or Ctrl plus D, or Alt-drag: a copy and paste in one step, offset by one grid step (24, `DOT_SPACING`), or at the drop point. Duplicate does not touch the clipboard.

**Alt-drag** (Option-drag on a Mac; issue #178, 10 Dec 2026). Alt is read when the drag starts (the first move past 3 screen pixels). From then on the originals stay drawn where they are, and a see-through copy (alpha 0.5) follows the pointer on the overlay. The copy is drawn from the same items Duplicate will create (`copied` then `pasteChanges`, with throwaway ids), so arrows inside the selection, and a section's contents, show in it. Nothing is sent during the drag. On release, the copy is created through Duplicate: one change set, one undo step, and the copy becomes the selection. Escape during the drag drops the copy and sends nothing; it is handled before the board's other keys, because Alt is usually still held. A drag that ends where it started makes no copy. The drawing code keeps the caller's alpha (a shape's border, a section's fill and border, a sticky's author name and far-zoom text lines multiply it instead of setting it), so a see-through copy stays see-through.

## 14. Presence, "who is here" and the selection lock

- Every `pull` and `sync` reply carries everyone's presence, minus my own.
- **Who is here**: an AvatarGroup at the top right of the board, one Avatar per person, their initial in their colour (from the server), with "+N" after 5. Tooltip with the name.
- **People colours** (0.15.5, #135; `colors.js`). Ten colours far apart in hue, each dark enough for white text (4.5:1 or more): indigo, red, green, orange, purple, teal, magenta, blue, olive and cyan. They are not the nine design-system tints, which are for content. A person's own colour comes from their email (`baseColor`, the same FNV-1a hash as the server), so it is the same on the board, in "Who has access", in People and on the board cards. On one board the server moves a person to the next free colour when theirs is taken, and they keep it for the whole visit (backend section 9); the reply's `my_color` is mine. A Pana is drawn with a light tint of its person's colour, a dashed edge and its person's colour for the text (`personColor(name, via)`), on Avatars, name tags and glows. Past ten people, colours repeat.
- **A Pana at work**: when a presence entry has `via: "pana"`, the Avatar's tooltip and a small Badge say "<name>'s Pana" and its `note` ("added 20 items") for as long as the server keeps it.
- **The selection lock on screen**: every element another person holds gets a 2 px border in their colour on the overlay (dashed for a Pana), with a small name tag: "<name>", or "<name>'s Pana" when `via` is `pana`. A held table gets one border around the whole table. Viewers see the borders too. When one person holds or changes several elements, their name shows once, not on every element: on the topmost (then leftmost) of those elements that is on screen (`groupByPerson` in `ui/glow.js`, 0.15.5).
- **What I cannot do on a held element**: select it, move it, resize it, restyle it, delete it or type in it. It is still a target for arrows and for my votes.
- **Two people, one element**: if presence shows someone else holding an element in my selection since earlier than me, I lose it (section 11, "Losing the selection lock").
- The caller's own `TRICK_CALLER_*` data is never shown; names come only from the server's presence.

## 15. Panels, menus and dialogs

Every control outside the canvas is a design system component, used with its documented markup. Which one goes where is in `whiteboard-product.md`, section 5. Notes for the builder:

- **Dialog on wide screens, BottomSheet on narrow ones**: below 600 px of board width.
- **Options bar** for the selection: colour (nine tint swatches), show author (Switch), arrow style (Straight, Elbow; step 5) as a ToggleButtonGroup of small icon buttons from `ui/choice.js` (spec #178: a Tooltip on each, in English, Spanish and Portuguese, `aria-pressed` on the current choice, one tab stop with the arrow keys moving inside; the pressed choice takes the selected state, not the accent; text size shows one "T" icon at three sizes, Elbow an icon drawn in Hugeicons' stroke style since the free set has none; until 0.15.x a SegmentedControl, which stays in dialogs; text size used to be here too and is now in the formatting bar only, 10 Dec 2026), fill including "No fill" (a tenth swatch, after the nine). Shows only what applies to every selected element. One change for the whole selection, one undo step. As built in step 3: a small floating bar above the selection, in the board's DOM layer, made of design system parts (swatch buttons with Tooltips: each swatch, "No fill" too, shows its colour's name on hover and focus, in English and Spanish, added in 0.12.10 for issue #43, Switch, and an IconButton with a Dropdown for "More"). It is always open while something is selected, as in the mockup, so it is not a Popover. It has no width control: the side handle is the only way to switch a sticky's width (decided 7 Dec 2026, issue #17). Over stickies it sits beyond the reach of the quick-add pluses, so it never covers the top or bottom plus.
- **ContextMenu** on right-click, always with the same items in a Dropdown on a "More" IconButton next to the options popover: duplicate, copy, bring to front, send to back, lock or unlock, create section, delete. Duplicate and Copy carry their keys in the label ("Duplicate (Ctrl+D)", "Cmd" on a Mac), because the design system's menu has no place for a shortcut (issue #45, 8 Dec 2026). When all of the selection is locked, the menu holds Unlock, Duplicate and Copy. A viewer's right-click menu holds Copy alone, since every other item changes the board. A right-click on empty board, for an editor, opens a ContextMenu with one item, Paste, when the in-memory clipboard holds something; it pastes at the click. It cannot read the system clipboard (no `paste` event comes from a menu), so text from another app still needs Ctrl or Cmd plus V. When only arrows are selected, the menu starts with "Edit label" (one arrow only), "Straight" and "Elbow" (step 5).
- **Small controls on the board** (spec #178). The toolbar, undo and redo, zoom, the Vote button, the board menu, Members, the options bar and its More, the voting bar's buttons and the formatting bar all use `pana-button--sm` (32 px, the same as an icon button), so nothing side by side has two heights. They are ghost (the toolbar's ToggleButtons, the board menu, More, the formatting bar) or secondary (zoom, undo, Vote, Members). Only the active tool has the accent fill. Dialogs, the board list and panels keep their sizes.
- **Board menu** (`ui/menu.js`, a Dropdown on the board's name at the top left): "All boards" (everyone; it goes back to the board list, like the frame's back button, issue #45), then rename (the Owner, the Host and Admins), export (everyone who can edit), "Who has access" (everyone; the same as the "Members" button). Until step 12 the export item was shown disabled as "Export as PNG (coming soon)"; since step 12 it opens the Export dialog. The mockups' separate "Export" button in the board's header is not built: Export lives in this menu only (Juan, 8 Dec 2026).
- **Board list filter** (`ui/list.js`, step 17): a Dropdown at the top of the list (`list.filter`): a small secondary Button with the picked entry's name and a chevron, and a Menu (`filterMenuItems`) with "All" (`list.all`), "Mine" (`list.mine`), "Shared with me" (`list.shared`) as one radio group, a divider, then each Group by name from `list_boards`' `groups` as a second radio group. It was a Selector until issue #184: a Selector opens over its own field, so its list covered the "Boards" title and count, and it has no divider. Picking an entry checks it, closes the Menu and narrows the grid. The count under "Boards" follows the filter (`boardCount`): "{n} boards" when nothing is hidden, else "{n} of {total} boards" (`list.countOf`, `list.countOfOne`). The list's column is always its full 960 px, so an empty filtered list does not narrow the header (`#view { width: 100% }`). "All" is the default each time the list opens; the choice is kept in memory for this tab only (proposed). "Mine" keeps the boards the caller owns; "Shared with me" keeps the boards they reach through a row of their own or the board's Group; a Group keeps the boards whose Group it is. Each board in `list_boards` says how the caller reaches it, in `via`: `owner`, `row`, `group`, or `all` for the Host and Admins on a board they reach only through their mark; a board with `all` shows only under "All" and its Group. `filterBoards` is pure, for tests. When the filter leaves no board, a quiet EmptyState: "No boards here." (`list.filterEmpty`). The filter shows on a phone too.
- **The grid of Board cards** (issue #174, spec #171). `.list-cards` is a CSS grid, `repeat(auto-fill, minmax(min(260px, 100%), 1fr))` with `--pana-space-4` between cards: each card at least about 260 px wide, filling the row, with no breakpoints. That gives 3 cards per row in the 960 px list (896 px inside the padding), 2 in a frame of about 600 to 900 px, and 1 on a phone. `auto-fill` keeps a lone card at a column's width instead of stretching it across the row. The cards of a row are as tall as the tallest. Boards are latest edited first; the filter (above) narrows them.
- **Board list cards**: a `pana-card--clickable` with no padding of its own, top to bottom: the Thumbnail, full width and 16:9 (`aspect-ratio`, `object-fit: cover`; the card clips its corners); the name on one line, cut with "…" (`text-overflow: ellipsis`), with the card's Dropdown (⋯) at the end of the same line; "Edited {when}" (`list.edited`, with a capital since issue #174, in English, Spanish and Portuguese); the Member row and the role Badge (Owner, Editor, Viewer; the Host and Admins get "Owner" where `via` is `owner` and no Badge on the others). The name's `title` is the full name, so a hover shows it; the name sits above the card link so that hover reaches it, and a click on it opens the board like the rest of the card. The card link's label is unchanged. There is no "Hosted by …" line any more (`list.hostedByYou`, `list.hostedBy` and `list.hostedByAdmin` are gone). The Dropdown has rename, duplicate, "Refresh thumbnail", delete (the Owner, the Host and Admins; duplicate sends no Group, so the copy has "No group", since 0.16.0). While the list loads, three Skeleton cards have the card's shape: a 16:9 block and two lines.
- **The placeholder** (issue #174): a board with no Thumbnail shows the `grid-view` icon at 32 px, centred on the quiet card surface (`--pana-color-background-card-muted`); when `list_boards`' `element_count` is 0, "Empty board" (`list.emptyBoard`) under it. `placeholderText` in `ui/list.js` makes that choice and is pure, for tests; the tile keeps the words in `data-empty-text`, so `showTile` puts them back whenever a picture fails or is cleared. Duplicate asks nothing: the copy is named "<name> (copy)" within 100 characters (a long name is cut, not the suffix), and a Toast says "Board duplicated". Delete asks with an AlertDialog ("Move “<name>” to Trash?", it says the board can be restored for 15 days), then a Toast "“<name>” moved to Trash" with Undo, which sends `restore_board`.
- **Member row on a board card** (issue #115): before the role Badge, a small AvatarGroup (`pana-avatar-group--sm`) of the board's other Members from `list_boards`' `members` (Owner first, then Editors, then Viewers; never the caller, nor the Host or an Admin who has no row; someone with access only through the board's Group counts, with the Group's Role). Three avatars, each the person's initial in their own people colour from `list_boards`' `color` (the same `board-who__avatar--<colour>` classes as "Who is here", section 14; since 0.15.5 the members panel and People use them too), then "+N". Since issue #172 each avatar shows the person's colour over the surface ring: the design system paints every avatar in an AvatarGroup with its neutral background, so `app.css` puts the colour back for `board-who__avatar` (a gradient of the person's colour over `--pana-color-background-surface`), with a white initial nudged down by 0.1em so the capital sits optically centred at 24 px, light and dark; "Who is here" gets the same fix. The row sits closer to the role Badge than the other items of the line (`--pana-space-1`). One Tooltip on the whole row (issue #172) says who has the board: "Shared with Ana, Dana and Ben" (`list.sharedWithNames`, with `list.namesLast`), and past three names "Shared with Ana, Dana, Ben and 4 more" (`list.namesMore`), so a board with many Members keeps a short Tooltip; the avatars have no Tooltip of their own (the 0.15 per-avatar Tooltips and the capped "+N" list, `TIP_NAMES`, are gone). The row is not focusable (the Tooltip's own tab stop is taken off) and is `aria-hidden`: the card link's label says the same, "<name>, shared with Ana, Luis and Mia" (`list.sharedWith`), with the same name list (`namesList` in `ui/list.js`). A click on the row opens the board, like the rest of the card. A board shared with nobody else shows no row and keeps its name alone as the label. `memberRow` (the avatars, "+N" and the Tooltip's text), `namesList` and `cardLabel` in `ui/list.js` are pure, for tests. Shown on a phone too.
- **The card's surface and the header's buttons** (issue #172). At rest a board card has no shadow, only the design system's subtle border (`pana-card--clickable` without `pana-card--low`), so the list looks calm, mostly in dark mode. On hover, on pointer devices only (`any-hover: hover` and `any-pointer: fine`, not when the design system marks touch input), it gets the extra-small shadow (`--pana-shadow-xs`) over the clickable card's hover tint. The same tokens serve light and dark. In the list's header the More icon button takes the medium control height (`--pana-icon-button-size: var(--pana-control-height-md)`, 40 px), as tall as "New board" beside it. The other places where an icon button sits next to a text button (the zoom bar's buttons beside "100%") already match.
- **Thumbnail tile on a board card** (issue #117, step 16): at the top of the card, full width and 16:9 since issue #174 (`.list-card__thumb`; before, a 96×54 tile at the start of the row), `aria-hidden` (the card link names the board). Four states (`tileState` in `thumbs.js`, painted by `showTileState` in `ui/list.js`): `thumb_version` null shows the placeholder, the `grid-view` icon, with "Empty board" under it when the board has no Elements (`placeholderText`, issue #174); `healing` shows a Skeleton while the list redraws it (issue #175, below); a picture this tab has shows it (an `<img>` with a `data:` URL); else a Skeleton until it comes. In the dark theme the tile has a thin line under it (`--pana-color-border`), because the picture is always the light theme's. The list draws first, as fast as before; then `loadThumbs` asks `get_thumbnails` for the missing pictures in batches of 20 (`THUMB_BATCH`), one batch after the other, and fills each tile as its picture comes (a board the host leaves out, or a failed batch, shows the placeholder). Pictures are kept in this tab by board id and `thumb_version` (`makeThumbCache`), so an unchanged picture is not fetched again; a new `thumb_version` replaces the board's old one. Shown on a phone too.
- **"Refresh thumbnail"** (issue #117) in the card's Dropdown, for the same people as Rename (the Owner, the Host and Admins), never on a phone (`cardMenuItems` gives a phone no items). `refreshThumbnail` in `thumbs.js` reads the board's Elements with the paged `get_board`, draws and encodes them with `thumbImage` in `thumbdraw.js` (`renderThumbnail` and the light tokens, section 17) and sends `save_thumbnail` with the first page's `as_of` as the Board version. An empty board sends an empty image, which clears the picture. Then a Toast "Thumbnail refreshed" (or the error, or "Could not draw the thumbnail. Try again." when the browser could not draw it) and the list again. The drawing modules are imported only then, so the list loads no more code than before. Until Pages (#83) exist the picture is the whole board; once they do, it will be the default Page.
- **“Who has access” in the card's Dropdown** (`members.menu`). The Owner, Host and Admins can open the same panel from a card on a computer. Pass the board and its Role from the card to `openMembers`. Refresh the board list after a change, including Undo after closing the panel. Editors and Viewers can open the panel from the board.
- **When the picture is drawn by itself** (issue #118, step 16). A browser that changed a board draws its thumbnail and sends it with `save_thumbnail` when the person leaves the board, or after 15 seconds idle on it (`THUMB_IDLE_MS`, counted from this browser's last change; 2 minutes before issue #175). Leaving is any way the board screen closes: "All boards", the browser's or the frame's back button, a board closed by an error, and closing the tab (`pagehide`), where the browser still allows a last call. The rule is `shouldDrawThumb` in `thumbs.js`, with no DOM: draw only when this browser changed the board itself since its last picture (a change of its own through `history`, never one merged from the host, so Pana's changes from chat and other people's never redraw it), the person may edit (not a Viewer), it is not a phone, and the Board version moved past the stored picture's (`thumb_version` from the list, null when there is none; changes not yet answered by the host count as moved). So a person who only looked at a board sends nothing. `thumbImage` in `thumbdraw.js` draws the board's Elements as this browser has them with the light tokens, and encodes them at once with `toDataURL` (WebP, or JPEG where the browser cannot make WebP), not with the slower `toBlob`, so it still runs while the tab closes. *Sizes* (issue #173, spec #171): the picture is drawn at 480×270 (`THUMB_W`, `THUMB_H`) and must fit in 32 KB (`MAX_THUMB_BYTES`, which the host checks). `encodeSteps` in `thumbdraw.js` tries quality 0.7, 0.55, 0.4 and 0.25 (`THUMB_QUALITIES`); if the image is still over 32 KB it draws the board again at 320×180 (`THUMB_SMALL_W`, `THUMB_SMALL_H`) with the same steps, and sends the first image that fits. If none fits, nothing is sent ("Refresh thumbnail" then says it could not draw it). Every drawing goes through these steps: on leave or idle, "Refresh thumbnail" and the list's healing. The Board version sent is the one the sync loop has; changes still on their way are in the picture, so the label may be lower than what the picture shows, never higher. An empty board sends an empty image, which clears the picture. Errors are ignored: the next leave tries again. The app keeps the `thumb_version` it saved and puts the picture in its cache, so the list shows it at once, even when `list_boards` answered before the save. `SKILL.md` does not change: Pana never draws a picture.
- **The list heals itself** (issue #175, spec #171). Closing the tab or switching away in Pana can lose the drawing on leave, and boards Pana builds from chat never get one, so the list redraws out-of-date pictures. The rule is `needsRedraw` in `thumbs.js`, with no DOM: a board needs a redraw when the person may edit it (`role` `editor`, `owner`, `admin` or `host`, or a Group Role of `editor`; never a Viewer), it is not a phone, the board has Elements (`element_count` above 0), and either it has no picture (`thumb_version` null), its picture's Board version is older than the board's (`thumb_version` below `board_version`, both from `list_boards`), or the picture this tab fetched is narrower than 320 px (`THUMB_SMALL_W`; drawn before issue #173, 192 wide). `imageWidth` reads the width from the WebP or JPEG header when `loadThumbs` keeps a picture, and the cache keeps it with the picture, so a 320×180 fallback is not redrawn on every list. A board this tab drew in the last minute (`THUMB_RECENT_MS`: on leave or idle, by "Refresh thumbnail" or by the healing; `markDrawn` in the cache) is skipped, because the host may not show that picture yet. After `loadThumbs` ends, `healThumbs` takes the boards that need a redraw in list order (latest edited first), at most 3 (`THUMB_HEAL_MAX`), and redraws them one after another with `refreshThumbnail`: paged `get_board`, `thumbImage` in the light theme with the size steps above, `save_thumbnail`. While a board redraws its tile shows a Skeleton (`tileState` gives `healing`; `showTileState` in `ui/list.js` paints it). On success the new picture goes into the tab's cache and the tile; on failure the tile shows the old picture or the placeholder again, and the board is not tried again in this visit: the next list may. Opening a board or another list stops the healing (`stillWanted`): a redraw on its way stops between pages and sends nothing. Nothing is redrawn on a phone or for a Viewer.
- **Trash** (`ui/trash.js`): Dialog or BottomSheet with a List from `list_trash` (the caller's own boards, or every board for the Host and Admins): the board name, the days left under it ("12 days left", "1 day left", or "Goes for good soon" once it is due), and "Restore" on each row. A row that is due has no "Restore": the back end refuses it once its days are over. An EmptyState when Trash is empty. Restore sends `restore_board`, says so in a Toast, and reloads the board list behind the dialog.
- **Your name** (fallback): Dialog with one TextInput, "What should others call you?", and "Continue", which sends `set_my_name`. It shows only when `list_boards` answers `my_name: null` for a Collaborator, which the back end no longer does: a Collaborator gets their Circle name, or a name made from their email, on their first call (issue #65, 9 Dec 2026). It cannot be skipped, because names come only from the People list.
- **New board** (everyone; redesigned 10 Dec 2026): Dialog or BottomSheet with a name TextInput and a Selector "Group" under it (`newboard.group`), set to "No group" (`group.none`) every time it opens, then every Group from `list_boards`' `groups` by name. Any Collaborator may pick any Group. The Selector shows even when the host has no Group yet, with "No group" alone (proposed: it keeps the dialog the same for everyone). "Create" sends `create_board` with the name and the chosen `group_id` (empty for "No group") and opens the board. No templates; the dialog says "Ask your Pana for a ready layout", right under the name field and above the Group Selector, so it never reads as the Selector's help text (issue #184). If the picked Group was deleted since the list loaded, the error shows and the list reloads behind the panel, so the Selector loses it (proposed; the back end's code for it is not named yet).
- **Who has access** (`ui/members.js`, #199). “Members” and the board menu open a Dialog or a narrow BottomSheet titled “Share” with the board name. Load `list_members` for everyone. Only the Owner, Host and Admins who can change access need `list_people` and `list_groups`. Keep the controls above one scrolling list.
  - *Add a person.* Use a Pana Typeahead for names from People and then the Host's Circle. Leave out the Owner and people with direct access. A Group member can still get a direct Role. A SegmentedControl starts at “can edit”. Add sends `set_member` with a person id or `add_circle_member` with a Circle key. Reveal the saved row. Suggestions and help stay inline.
  - *Rows.* `accessRows` uses person ids. Show the Owner once, even when the Host owns the board. Then the Host row (`host`), always, in the same fixed card under the Owner: not editable, no menu, the fixed label `role.host` and the description `members.hostAccess` ("Can view and edit every board"; issue #205). It is left out only when the Host is the Owner. Admins with no row add none. List direct Roles first. A direct Role takes precedence and the row names any matching Group. The remaining Group members appear under Group access without individual Role labels or menus. Counts exclude duplicates.
  - *Search and sections.* `listState` opens Direct access and closes Group access initially. Each heading toggles its own section. Preview five rows, followed by “Show all” with the count or “Show fewer” inside longer Lists. Search by name across all rows using `fold`. Temporarily open matching sections and restore the previous view on clear.
  - *Role menus.* The Owner row is fixed. Only Direct access rows offer a Dropdown to change a Role with `set_member`. A direct row other than your own offers `remove_member`. Name the Group and restored Role when the person will still have Group access. Undo calls `set_member` with the previous Role.
  - *Group menu.* Keep the Group name beside the heading even when collapsed. Read-only viewers see the Group and Role as text. Before calling `set_board_group`, show changes in Group access inline, excluding the Owner, direct rows and people common to both Groups. Cancel or Escape returns to the menu button. The Group always gets “can edit”.
  - A Role change, a removal or a Group change applies at once for the other person, on their next `pull` (section 7: `role` changes, or `not_member` closes the board).
- **People** (the Host only, from the More menu of the board list; redesigned 10 Dec 2026): one Dialog or BottomSheet with steps; each later step swaps the body and the footer, never a Dialog on top (Pana, 7 Dec 2026; issue #24, 8 Dec 2026; checked again in issue #184 after the 0.16.0 UAT, where four actions still opened an AlertDialog or the name Dialog on top). The header is one row: the step's title and, after the list, a back IconButton before it (`setTitle` and `setBack` on `openPanel`'s handle; in the BottomSheet the button sits in `.pana-bottom-sheet__leading`). Titles: "People", "Groups" (back to People), the Group's name (back to Groups), "Add people to {group}" (back to the Group), or a question (back is Cancel). The body has no back Button or heading of its own any more. The panel keeps one height (`height: 'fixed'`: `min(640px, 100dvh - 48px)` for the Dialog, `data-height="tall"` for the BottomSheet), so it does not jump with each step or each letter typed in "Add people". Escape or the close button closes the whole Dialog, except on a question, where Escape is Cancel (`setEscape`). `ui/steps.js` holds the two step helpers: `confirmStep` (the body becomes the question, the footer Cancel then the red Button, so in the BottomSheet's column Cancel is on top; answers a Promise) and `nameForm` (a TextInput with Save and Cancel, Escape cancels, an empty name shows "Type a name." (`common.nameEmpty`) under the field, `name_taken` too, other errors in a Toast; a click on the scrim does not close the Dialog meanwhile). `openPeople` needs only the Host's name; Admins and everyone else never see it.
  - *The list.* At the top, three numbered hint lines (`people.step1` to `step3`): "1. Connect with them in your Circle in Pana." "2. Share Whiteboard with them: use the share button of this frame, or ask Pana in chat." "3. They appear here when they open Whiteboard, or when someone picks them for a board or a Group." Then "People (n)", where n leaves the Host out, and a List. Its first row is the Host: the name from `list_boards`' `admin_name`, a purple Badge "Host · you" (`people.hostYou`), the line "Others see this name on boards.", and a Dropdown with Rename only. With no name, the title is a link Button "Add your name". Both turn the row into a name field (`nameForm`, label "Name", the same helper line), which sends `set_admin_name`. The other rows come from `list_people`: name, the email under it as a second line (the only place the interface shows an email, to tell two people apart), the person's Groups as small Badges on a line under the email (`groupsByPerson` in `ui/people.js`, from `list_people`), a purple Badge "Admin" for an Admin (`people.adminBadge`), and a Dropdown (`personMenuItems` in `ui/people.js`) with Rename (the row becomes a name field labelled "New name for {name}", `people.renameLabel`, which sends `set_person`), "Make Admin" or "Remove Admin" (`set_admin`, then a Toast), and "Remove from Whiteboard". A person not joined has a Badge "Hasn't opened Whiteboard", first on the Badge line under the email (not at the row's end, where it squeezed the email in a narrow panel; issue #184), and the second line "{email} · Share Whiteboard with them in Pana if you haven't yet." "Remove from Whiteboard" asks with a question step in the same Dialog (`confirmStep`; "Remove {name} from Whiteboard?": "They leave every board and every Group. {owns} To stop their access in Pana, also stop the share there.", `people.removeConfirm`) and sends `remove_person`. `{owns}` says how many boards move to the Host, from the person's `owned` in `list_people` (Trash included, the number `remove_person` answers): "They own 3 boards; you become their Owner." (`people.removeOwns`), "They own 1 board; you become its Owner." (`people.removeOwnsOne`) or "They own no boards." (`people.removeOwnsNone`) (issue #185, proposed). The footer has one Button, "Groups". There is no "Add from Circle" step any more (removed 10 Dec 2026): people join on their first visit, or when someone picks them from the Circle for a board or a Group.
  - *Groups* (`ui/groups.js`). The header says "Groups" with a back arrow to People; the body is a List of Groups by name: name, a small AvatarGroup of its people ("Juan +5": three avatars, then "+N", names in the Tooltip) and "{n} people · {b} boards" (`groups.count` or `groups.countOne`, then `groups.boardCount`, `groups.boardCountOne` or `groups.boardCountNone`, joined by " · "; b is the Group's `boards` from `list_groups`, Trash included, the same number the delete warning uses; issue #185, proposed). The whole row opens the Group (click, Enter or Space). The footer has "New Group", which turns the footer into a TextInput "Group name" with "Create" and "Cancel" (`create_group`; Escape in the field cancels it, and a click on the scrim does not close the Dialog meanwhile). On success the Toast "Group “{name}” created." shows and the view goes straight to the new Group's step, from the `group` in the answer, with focus on its "Add people" Button (issue #185, proposed; before, it stayed on the Groups list); `name_taken` and an empty name show under the field, other errors in a Toast. Each Group's Dropdown has Rename (the Group's own row turns into the TextInput "New name for “{name}”" (`groups.renameLabel`) with "Save", `rename_group`; it was in the footer, far from the row, until issue #184) and Delete, which asks with a question step ("Delete “{name}”?") that says how many boards lose the Group's access: "{b} boards will lose this Group's access. They keep their Owner and their own rows. Its people stay in People." (`groups.deleteWarn`), or "No board uses this Group. Its people stay in People." (`groups.deleteNoBoards`) when b is 0. b is the Group's `boards` count from `list_groups`, Trash included, the same number `delete_group` answers. Delete is never disabled now: a Group can always be deleted. Clicking a Group opens its step: the header says the Group's name with a back arrow to Groups; the body "{n} people" and its people by name, "Hasn't opened Whiteboard" under a name not joined. Each row has a small "Remove from Group" Button, which asks with a question step ("Remove {name} from {group}?": "They lose the boards they could open only through this Group.") and sends `remove_group_person`. The footer has "Add people": the body becomes People minus those already in the Group, then the Host's Circle people not yet in People (`circle` from `list_people`, marked "From your Circle"), with a checkbox per person and a search field (by name, ignoring case and accents; the email shows under the name) and one primary Button that says how many are ticked, "Add 2" (`groups.addN`; "Add", `people.addPicked`, at zero), disabled until someone is ticked (issue #185, proposed), which sends one `add_group_person` with every person and Circle key ticked and goes back to the Group with the Toast "{n} people added to {group}.". When `list_groups` fails while reloading, only the Groups step shows the error in place; on a Group or on "Add people" the person stays where they were and the error shows in a Toast.
  - The wording names no share state (pending, accepted), because Pana's share panel's own words are not known yet.
- **No access message any more** (removed 10 Dec 2026, step 17). `ui/access.js` and the "Ask for access" screen are gone: every Collaborator creates boards, so a person with no boards sees the board list's normal EmptyState with "New board".
- **What floats over the board** (issue #41, 0.12.3; `ui/clear.js`). Toasts come from the design system's fixed region at the bottom centre; on the board, `app.css` raises that region by the bottom bar's height, which a ResizeObserver writes into `--board-toast-lift` on `<body>`, so a toast never covers undo, redo or the tools. The options bar keeps clear of the selection's box and, for a section, of its name box (`clearBox` in `ui/options.js`), so it sits above the name. `drawOverlay` returns the handles it drew (`handlePoints`: an arrow's ends, a sticky's side handle, the resize squares); the board passes them to the clearance, which gives every header or bottom-bar control within 10 px of a handle the class `board-yield` (faded, `pointer-events: none`) until the handle moves away or the selection changes. The control keeps its place and still works from the keyboard.
- **Banner** for lasting states: "Can't reach the host", "View only", "Best on a computer", and the voting bar. **Toast** for things just done: "Copied", "Board duplicated", "Deleted" with Undo, and refusals.
- **When the Toast is missing** (issue #64, 9 Dec 2026). If the design system's `PanaToast` is not there, `notices.js` shows the same text as a Banner instead, so an error is never lost. One at a time: a new one replaces the last. It goes at the top of the open Dialog or BottomSheet when there is one (a modal one makes the rest of the page inert), else where a Toast would be, at the bottom centre. Since issue #184, `toast()` uses this Banner whenever a Dialog or BottomSheet is open, even when the Toast is there: the Toast's region lives outside the Dialog's top layer, so it showed dimmed under the backdrop and out of reach. When that Dialog starts to close, the Banner moves to the next open Dialog or to the bottom of the screen, so it outlives the Dialog. An error Banner in a Dialog stays until its close button or the next notice; at the bottom of the screen it goes after 10 seconds, so it never covers the board for good. Any other goes after 5 seconds, as a Toast would. The text goes in just after the Banner appears, so screen readers announce it. A Toast's action ("Undo") becomes a small secondary Button in the Banner's end slot. The close button's label is "Close" ("Cerrar").
- **Modal panels and what is behind them** (issue #184, 10 Dec 2026). While a modal Dialog or BottomSheet is open, the page behind it does not scroll (`html:has(dialog:modal)` hides its overflow), and scrolling inside the panel stops at its edge (`overscroll-behavior: contain` on the Dialog's content and the BottomSheet's body). A row's Dropdown inside a Dialog or BottomSheet gets a border (`--pana-color-border-strong`) and the deep shadow (`--pana-shadow-high`): in the dark theme the Menu and the Dialog have the same colour, so the Menu read as part of the rows below it.
- **One initial** (issue #184). Every Avatar shows the person's initial, one letter, from one helper (`initial()` in `format.js`): People rows, "Who has access", Groups, the board cards' Member row and "Who is here". People rows used two letters ("MC") until then.

## 16. The phone view

- `phone.js` uses the same store, sync loop and renderer, with no tools, no selection and no editor.
- Board list and a board. One finger pans, two fingers pan and pinch to zoom, a "Fit" button. Tapping a link in text opens it in a new tab.
- **Opening a board** (issue #44, 0.12.6). The first camera is `fitReadable` in `canvas/camera.js`, not `fit`: the fit with a 16 px margin (`PHONE_MARGIN`), unless that is below 50% (`PHONE_MIN_ZOOM`), where labels draw as lines. Then the zoom is 50%. On an axis the content fits in at 50%, it is centred; on an axis it does not fit, the view starts at the top-left cluster: the element nearest the content's top-left corner, pulled back to the left and top edges of any element the view would cut. "Fit" and "Back to content" still fit the whole board. A camera kept from earlier in the tab is used as it is.
- **The board list on a phone** (issue #44, 0.12.6). `renderList` gets `phone`: the header has no "New board", no "Trash" and no "People" (`listActions`), and the cards have no menu (`cardMenuItems` gives none). The grid shows one Board card per row on a phone (issue #174), with the Thumbnail and the Member row. With no boards, everyone reads "No boards yet. Open Whiteboard on a computer to make a board." (`list.emptyPhone`). When the device changes, `app.js` draws the list again for it.
- A Banner: "Best on a computer".
- It still polls, so it shows live changes, other people's selection borders and vote results. Presence is sent with an empty `holding` and `phone: true` (0.15.5), so the person shows in "who is here" but does not count among those who must vote before a round closes by itself (section 10).
- No first-use tips, no shortcuts panel.
- As built in step 12 (mockup Phone.dc.html): the top shows the board's name, a "View only" Badge and who is here; no board menu and no Members button. The Banner has the title "Best on a computer." and the line "On a phone you can look at the board, not change it." The bottom shows "Pinch to zoom · drag to move" and a zoom control with the percentage and Fit only. The role is kept, but nothing that changes the board is offered: the toolbar is the viewer's (the hand tool), so a tap pans or opens a link. The vote bar and the results show; while a round runs, the bar says "A vote is running. Open this board on a computer to vote." and offers no buttons. Two fingers pinch in `tools/hand.js` (`pinch` in `canvas/camera.js`).

## 17. PNG export

- The Export dialog: RadioList (whole board, selection, one section; the section is picked from a Selector), Switch for 2× size.
- `png.js` draws on an offscreen canvas with the same scene code, at 1× or 2×, plus a margin, always in full detail (no far-zoom drawing), on the body background colour of the current theme.
- If the picture would pass the browser's canvas limit (16,384 px a side, or 268 million pixels in total, whichever comes first), it is scaled down to fit and a Toast says so.
- Downloaded as `<board name>.png` through a link with `download`.
- The Export item is shown to everyone who can edit (a rule of the interface, not a security boundary).
- As built in step 12: the margin is 32 board units (`EXPORT_MARGIN`), with room above a section for its name, drawn at zoom 1 so it scales with the picture. No grid, no selection, no holds, no Pana glow, no far-zoom drawing. An unnamed section shows no placeholder. The results of an ended voting round are drawn (count pills only: since 0.15.5 the winners are not marked in the export, section 10); my dots of a running round are not. "The selection" also takes what is inside a selected section, as a copy does; "One section" takes the section and what is inside it. The file name drops the characters a file cannot have (`/ \ ? % * : | " < >`) and is "Whiteboard.png" when nothing is left. The dialog says when nothing is selected or the board has no sections, and those choices are then off. Toasts: "The picture was too big, so Whiteboard made it smaller to fit." and "There is nothing to export yet." The RadioList component was added to the vendored design system for this dialog.
- The board card thumbnail (issue #116, step 16, 0.15.0; spec #109) uses the same drawing path. `renderPng` and `renderThumbnail` share one scene drawing in `png.js` (no grid, no selection, no holds, no Pana glow). `renderThumbnail` takes the export box (all Elements, the room for section names, the margin), makes it wider or taller around its centre to 16:9 (`thumbFit`), and draws it at 480×270 px (`THUMB_W`, `THUMB_H`), or at another size it is given (320×180 for a busy board, section 15). It never draws voting results. An empty board gives no picture (`null`), not an empty one. `encodeThumbnail` makes WebP at quality 0.7 (`THUMB_QUALITY`), or JPEG at the same quality when the browser cannot make WebP (its `toBlob` gives a PNG or nothing); `null` when it can make neither. The thumbnail is always drawn with the light theme's tokens, whatever theme the person has: `readLightTokens()` in `canvas/tokens.js` resolves them against a hidden light root instead of the page's root. That root carries the values of the plain `:root` rules of the design system (the dark theme overrides some of them on `:root`) and `data-pana-ds-media="light"`, so `light-dark()` resolves as light inside it. The page's `data-theme` is never touched, so the board is not redrawn. If no plain `:root` rule can be read (for example the design system's stylesheet is missing or from another origin), the light root carries no values and the tokens are the page's own theme, maybe dark: `readLightTokens()` then says `light: false` on its result and logs a console warning once per page (`lightVarsFound`); otherwise `light` is `true`. A test checks that every token the dark theme changes on `:root`, both `[data-theme="dark"]` and the system's `@media (prefers-color-scheme: dark)` block, has a light value on a plain `:root`. In 0.15.0 nothing called these functions; since issue #117 "Refresh thumbnail" in the card menu does, and since issue #118 leaving or idling on a changed board does (section 15), both through `thumbImage` in `thumbdraw.js`, which encodes with `toDataURL`; `encodeThumbnail` (`toBlob`) stays for other callers. Until Pages (#83) exist the thumbnail shows the whole board; once they do, it will show the default Page. Tests: `tests/gui/thumbnail.test.js`.

## 18. Languages, themes and access for everyone

- **Languages.** English, Spanish and Portuguese string files with the same keys (Portuguese since 0.15.5, #135; `strings/pt.js`). Tests check that `es` and `pt` have the same keys as `en`, and that `pt` keeps every placeholder and has no empty value. Strings with values use named placeholders (`{name}`). Numbers and dates go through `Intl` with the chosen language. The tables below list English and Spanish only, except the step 17 table, which has Portuguese too; otherwise Portuguese follows `pt.js`.
- **Which language.** Each person's own, not the browser's: their Pana saves it with `set_language` from the language its person chats in most (`SKILL.md`, "Language"), and boot reads it with `get_language` (section 4). With none saved, the first browser language Whiteboard has, else English. There is no language picker in Whiteboard; a person asks their Pana to change it.
- **Strings added in 0.15.5** (#135):

  | Key | English | Spanish |
  |---|---|---|
  | `list.settings` | More | Más |
  | `vote.closing` | Everyone has voted. Closing in {n} s | Todos han votado. Se cierra en {n} s |
  | `vote.winners` | Winner: {names} | Ganadora: {names} |
- **Voting strings changed in #169** (proposed wording; the Spanish and Portuguese go through a native check before the Release). `vote.winners` and `vote.closing` change; the hint line under the bar and "Leave vote" go.

  | Key | English | Spanish | Portuguese |
  |---|---|---|---|
  | `vote.winners` | Vote ended. Most votes: {names} ({n}) | Votación terminada. Más votos: {names} ({n}) | Votação encerrada. Mais votos: {names} ({n}) |
  | `vote.winners_tied` | Vote ended. Most votes, tied: {names} ({n}) | Votación terminada. Más votos, empate: {names} ({n}) | Votação encerrada. Mais votos, empate: {names} ({n}) |
  | `vote.closing` | Everyone has voted · {time} | Todos han votado · {time} | Todos votaram · {time} |
  | `vote.time_limit` | Time limit | Límite de tiempo | Limite de tempo |
  | `vote.read_only` | Not while a vote is running | No mientras hay una votación | Não durante uma votação |
  | `vote.take_back` | Click to take back | Clic para quitarlo | Clique para retirar |
  | `vote.change_lost` | A vote started. Your last change was not saved. | Empezó una votación. Tu último cambio no se guardó. | Uma votação começou. Sua última alteração não foi salva. |
  | `tips.vote` | Click an idea to give it a heart. Click your heart to take it back. | Haz clic en una idea para darle un corazón. Haz clic en tu corazón para quitarlo. | Clique em uma ideia para dar um coração. Clique no seu coração para retirá-lo. |

- **Voting dialogs, one timer and past votes** (#209 to #216, 15 Dec 2026; proposed wording, the Spanish and Portuguese go through a native check before the Release). Changed keys first, then new ones. Gone: `vote.help`, `vote.minutes`, `vote.minutesHelp`, `vote.time_limit` (now `vote.timeLimit`) and `timer.minutes`. `vote.noLimit` is back, as the time picker's "No limit". Counts use a key and its `_one` (`counted` in `ui/voteresults.js`).

  | Key | English | Spanish | Portuguese |
  |---|---|---|---|
  | `vote.prompt` | Question (optional) | Pregunta (opcional) | Pergunta (opcional) |
  | `vote.each` | Votes each | Votos por persona | Votos por pessoa |
  | `vote.start` | Start vote | Empezar votación | Iniciar votação |
  | `vote.end` | End for all | Terminar para todos | Encerrar para todos |
  | `vote.clear` | Clear from board | Quitar del tablero | Remover do quadro |
  | `timer.start` | Start timer | Iniciar temporizador | Iniciar temporizador |
  | `vote.timeLimit` | Time limit | Límite de tiempo | Limite de tempo |
  | `vote.noLimit` | No limit | Sin límite | Sem limite |
  | `vote.fewer` | Fewer votes | Menos votos | Menos votos |
  | `vote.more` | More votes | Más votos | Mais votos |
  | `vote.secret` | Votes are secret until the vote ends. | Los votos son secretos hasta que termina la votación. | Os votos são secretos até a votação terminar. |
  | `vote.pastLink` | Past votes ({n}) | Votaciones anteriores ({n}) | Votações anteriores ({n}) |
  | `vote.untitled` | Vote on the ideas | Vota por las ideas | Vote nas ideias |
  | `vote.leftShort` | {n} left | Te quedan {n} | Restam {n} |
  | `vote.startedBy` | Started by {name} | La empezó {name} | Iniciada por {name} |
  | `vote.endTitle` | End the vote for everyone? | ¿Terminar la votación para todos? | Encerrar a votação para todos? |
  | `vote.endWaiting` | {n} of {total} people still have votes left. | {n} de {total} personas aún tienen votos. | {n} de {total} pessoas ainda têm votos. |
  | `vote.endAllVoted` | Everyone here has used their votes. | Todos aquí ya usaron sus votos. | Todos aqui já usaram seus votos. |
  | `vote.endNote` | Everyone sees the results at once. | Todos ven los resultados a la vez. | Todos veem os resultados ao mesmo tempo. |
  | `vote.keep` | Keep voting | Seguir votando | Continuar votando |
  | `vote.results` | Results | Resultados | Resultados |
  | `vote.resultsTitle` | Vote results | Resultados de la votación | Resultados da votação |
  | `vote.tabThis` | This vote | Esta votación | Esta votação |
  | `vote.tabPast` | Past votes · {n} | Anteriores · {n} | Anteriores · {n} |
  | `vote.tabPastPlain` | Past votes | Anteriores | Anteriores |
  | `vote.peopleVoted` | {n} people voted | {n} personas votaron | {n} pessoas votaram |
  | `vote.peopleVoted_one` | {n} person voted | {n} persona votó | {n} pessoa votou |
  | `vote.votesCount` | {n} votes | {n} votos | {n} votos |
  | `vote.votesCount_one` | {n} vote | {n} voto | {n} voto |
  | `vote.people` | {n} people | {n} personas | {n} pessoas |
  | `vote.people_one` | {n} person | {n} persona | {n} pessoa |
  | `vote.endedTimer` | ended by the timer at {time} | terminó por tiempo a las {time} | encerrada pelo tempo às {time} |
  | `vote.endedAll` | ended when everyone had voted at {time} | terminó cuando todos votaron, a las {time} | encerrada quando todos votaram, às {time} |
  | `vote.endedEarly` | ended early at {time} | terminada antes a las {time} | encerrada antes, às {time} |
  | `vote.mostVotes` | Most votes | Más votos | Mais votos |
  | `vote.showAll` | Show all {n} with votes | Ver las {n} con votos | Ver as {n} com votos |
  | `vote.nobody` | Nobody voted. | Nadie votó. | Ninguém votou. |
  | `vote.tiedWith` | {name}, tied with {others} | {name}, empatada con {others} | {name}, empatada com {others} |
  | `vote.today` | Today, {time} | Hoy, {time} | Hoje, {time} |
  | `vote.pastIntro` | Every vote on this board, newest first. Open one to see its full results. | Todas las votaciones de este tablero, la más reciente primero. Abre una para ver sus resultados. | Todas as votações deste quadro, a mais recente primeiro. Abra uma para ver os resultados. |
  | `vote.pastEmpty` | No past votes on this board yet. | Este tablero aún no tiene votaciones anteriores. | Este quadro ainda não tem votações anteriores. |
  | `vote.backToPast` | Back to past votes | Volver a las anteriores | Voltar às anteriores |
  | `vote.showOnBoard` | Show on board | Mostrar en el tablero | Mostrar no quadro |
  | `vote.done` | Done | Listo | Pronto |
  | `timer.hint` | Everyone on the board sees the same clock. | Todos en el tablero ven el mismo reloj. | Todos no quadro veem o mesmo relógio. |
  | `timer.less` | Less time | Menos tiempo | Menos tempo |
  | `timer.more` | More time | Más tiempo | Mais tempo |
  | `timer.min` | {n} min | {n} min | {n} min |
- **People and access strings** (step 17, 0.16.0; redesigned 10 Dec 2026). They replace the step 15 keys for Group managers and access requests. The main keys, with Portuguese too because they are new (proposed wording; the Spanish and Portuguese go through a native check before the Release):

  | Key | English | Spanish | Portuguese |
  |---|---|---|---|
  | `list.filter` | Show | Mostrar | Mostrar |
  | `list.all` | All | Todos | Todos |
  | `list.mine` | Mine | Míos | Meus |
  | `list.shared` | Shared with me | Compartidos conmigo | Compartilhados comigo |
  | `list.filterEmpty` | No boards here. | No hay tableros aquí. | Nenhum quadro aqui. |
  | `group.none` | No group | Sin grupo | Sem grupo |
  | `newboard.group` | Group | Grupo | Grupo |
  | `members.menu` | Who has access | Quién tiene acceso | Quem tem acesso |
  | `members.title` | Share “{board}” | Compartir «{board}» | Compartilhar “{board}” |
  | `members.direct` | Direct access | Acceso directo | Acesso direto |
  | `members.groupAccess` | Group access | Acceso por grupo | Acesso pelo grupo |
  | `members.showAll` | Show all {count} | Mostrar las {count} personas | Mostrar todas as {count} pessoas |
  | `members.group` | Group | Grupo | Grupo |
  | `members.groupView` | can view | puede ver | pode ver |
  | `members.groupEdit` | can edit | puede editar | pode editar |
  | `members.groupLine` | Group: {group} · {role} | Grupo: {group} · {role} | Grupo: {group} · {role} |
  | `members.groupSaved` | Group changed | Grupo cambiado | Grupo alterado |
  | `list.countOf` | {n} of {total} boards | {n} de {total} tableros | {n} de {total} quadros |
  | `common.back` | Back | Atrás | Voltar |
  | `common.backTo` | Back to {name} | Volver a {name} | Voltar para {name} |
  | `common.nameEmpty` | Type a name. | Escribe un nombre. | Digite um nome. |
  | `people.renameLabel` | New name for {name} | Nuevo nombre para {name} | Novo nome para {name} |
  | `groups.renameLabel` | New name for “{name}” | Nuevo nombre para «{name}» | Novo nome para “{name}” |
  | `members.fewer` | Show fewer | Mostrar menos | Mostrar menos |
  | `members.fromHostCircle` | From the Host's Circle | Del Círculo del anfitrión | Do Círculo do anfitrião |
  | `members.fromYourCircle` | From your Circle | De tu Círculo | Do seu Círculo |
  | `members.askHost` | Not here? Only people in {host}'s Circle can be added. Ask {host} to connect with them in Pana and share Whiteboard with them. | ¿No está? Solo se puede agregar a personas del Círculo de {host}. Pide a {host} que conecte con esa persona en Pana y comparta Whiteboard con ella. | Não está aqui? Só é possível adicionar pessoas do Círculo de {host}. Peça a {host} para se conectar com a pessoa no Pana e compartilhar o Whiteboard com ela. |
  | `members.askHostNoName` | Not here? Only people in the Host's Circle can be added. Ask the Host to connect with them in Pana and share Whiteboard with them. | ¿No está? Solo se puede agregar a personas del Círculo del anfitrión. Pide al anfitrión que conecte con esa persona en Pana y comparta Whiteboard con ella. | Não está aqui? Só é possível adicionar pessoas do Círculo do anfitrião. Peça ao anfitrião para se conectar com a pessoa no Pana e compartilhar o Whiteboard com ela. |
  | `people.step3` | 3. They appear here when they open Whiteboard, or when someone picks them for a board or a Group. | 3. Aparecen aquí cuando abren Whiteboard, o cuando alguien las elige para un tablero o un grupo. | 3. Elas aparecem aqui quando abrem o Whiteboard, ou quando alguém as escolhe para um quadro ou um grupo. |
  | `people.hostYou` | Host · you | Anfitrión · tú | Anfitrião · você |
  | `people.adminBadge` | Admin | Admin | Admin |
  | `people.makeAdmin` | Make Admin | Hacer admin | Tornar admin |
  | `people.removeAdmin` | Remove Admin | Quitar admin | Remover admin |
  | `people.removeFromWb` | Remove from Whiteboard | Quitar de Whiteboard | Remover do Whiteboard |
  | `people.removeConfirm` | They leave every board and every Group. You become the Owner of their boards. To stop their access in Pana, also stop the share there. | Sale de todos los tableros y de todos los grupos. Pasas a ser propietario de sus tableros. Para quitarle el acceso en Pana, deja también de compartir allí. | A pessoa sai de todos os quadros e de todos os grupos. Você passa a ser o proprietário dos quadros dela. Para tirar o acesso no Pana, pare também o compartilhamento lá. |
  | `people.groups` | Groups | Grupos | Grupos |
  | `groups.new` | New Group | Nuevo grupo | Novo grupo |
  | `groups.count` | {n} people | {n} personas | {n} pessoas |
  | `groups.addPeople` | Add people | Añadir personas | Adicionar pessoas |
  | `groups.remove` | Remove from Group | Quitar del grupo | Remover do grupo |
  | `groups.removeConfirm` | They lose the boards they could open only through this Group. | Pierde los tableros que solo podía abrir a través de este grupo. | A pessoa perde os quadros que só podia abrir por meio deste grupo. |
  | `groups.deleteWarn` | {b} boards will lose this Group's access. They keep their Owner and their own rows. Its people stay in People. | {b} tableros perderán el acceso de este grupo. Conservan su propietario y sus filas propias. Sus personas siguen en Personas. | {b} quadros perderão o acesso deste grupo. Eles mantêm o proprietário e as próprias linhas. As pessoas continuam em Pessoas. |
  | `groups.deleteNoBoards` | No board uses this Group. Its people stay in People. | Ningún tablero usa este grupo. Sus personas siguen en Personas. | Nenhum quadro usa este grupo. As pessoas continuam em Pessoas. |
  | `members.addedOverGroup` | {name} was added. Their own Role replaces the Group's. | Se agregó a {name}. Su rol propio reemplaza el del grupo. | {name} foi adicionado. O papel próprio substitui o do grupo. |
  | `people.removeConfirm` (changed) | They leave every board and every Group. {owns} To stop their access in Pana, also stop the share there. | Sale de todos los tableros y de todos los grupos. {owns} Para quitarle el acceso en Pana, deja también de compartir allí. | A pessoa sai de todos os quadros e de todos os grupos. {owns} Para tirar o acesso no Pana, pare também o compartilhamento lá. |
  | `people.removeOwns` | They own {b} boards; you become their Owner. | Es propietario de {b} tableros; pasas a ser su propietario. | É proprietário de {b} quadros; você passa a ser o proprietário deles. |
  | `people.removeOwnsOne` | They own 1 board; you become its Owner. | Es propietario de 1 tablero; pasas a ser su propietario. | É proprietário de 1 quadro; você passa a ser o proprietário dele. |
  | `people.removeOwnsNone` | They own no boards. | No es propietario de ningún tablero. | Não é proprietário de nenhum quadro. |
  | `groups.boardCount` | {b} boards | {b} tableros | {b} quadros |
  | `groups.boardCountOne` | 1 board | 1 tablero | 1 quadro |
  | `groups.boardCountNone` | no boards | ningún tablero | nenhum quadro |
  | `groups.addN` | Add {n} | Añadir {n} | Adicionar {n} |

  The Group always gets “can edit”. Only individual people have Role menus (#199).
  Removed in 0.16.0, from all three files: `groups.boards`, `people.groupBadge`, `groups.makeManager`, `groups.removeManager`, `groups.manager`, `groups.deleteBlocked`, `list.noGroup` (now `group.none`), `list.canManage`, `members.groupManager`, `members.askAdmin`, `members.askAdminNoName`, every `access.*` key, `people.asking`, `people.askedWhen`, `people.addToGroup`, `people.dismiss`, `people.stepAsk`, `people.hostOwner`, `people.hostOwnerYou` and the "Add from Circle" step's keys. The test that the three files have the same keys catches a key left behind.

  In Spanish the Host is "el anfitrión" and an Admin "admin"; a board is a "tablero". In Portuguese a board is a "quadro". "can view" and "can edit" stay lower case, as in the product document.

- **Board card thumbnail strings** (step 16, issue #117):

  | Key | English | Spanish |
  |---|---|---|
  | `list.refreshThumb` | Refresh thumbnail | Actualizar miniatura |
  | `list.thumbRefreshed` | Thumbnail refreshed | Miniatura actualizada |
  | `list.thumbFailed` | Could not draw the thumbnail. Try again. | No se pudo dibujar la miniatura. Inténtalo de nuevo. |
- **Themes.** Section 9, "Tokens". Every state of every control comes from the design system.
- **Keyboard.** The toolbar, every dialog and every menu work with the keyboard alone. Focus rings come from the focus-ring token.
- **The hidden list** (`ui/mirror.js`): a visually hidden region, labelled with the board name, holding a list of the elements in view, at most 300, ordered top to bottom then left to right. Each item is a button whose name is the type, the text, the author and the section it sits in. Updated at most 3 times a second, and only when what is in view changed.
  - Tab from the toolbar reaches the list. Focusing an item selects the element on the canvas and draws a focus ring around it. Enter opens its editor (for editors). Delete deletes it.
  - Pana's screen read sees this list too, so a Pana looking at the screen can read the board's text.
- **Contrast.** Sticky text uses each tint's "on" token, checked in both themes by the design system. As built in step 12, `tests/gui/contrast.test.js` checks it too, at WCAG AA (4.5:1), with the values of `gui/design/pana.css`: sticky text on its tint over the surface, shape text on its tint over the board, and text on the board, in both themes. All pass; the lowest is 5.41:1 (blue, dark theme). A failure would be a design-system issue: Whiteboard does not change its colours. Since 0.12.10 (issue #43) the test follows what the canvas draws: dark stickies at 1.5 times the tint's strength, and text on the board inside a section of each colour. It also checks that neighbouring swatches, as dark stickies, differ by a CIE76 delta E of at least 10 (cyan and teal were 7.6 apart). The lowest ratio is now 4.74:1 (teal sticky, dark theme). Whiteboard still uses only the design system's tokens; it only draws some of them stronger.
- **As built in step 12, the hidden list** sits after the toolbar and the Vote button in the bottom row, so Tab reaches it from the toolbar. Its items read like "Sticky: Fast reviews, by Marta, in section Went well", "Rectangle, locked", "Arrow from … to nothing, label …", "Table, 2 rows by 3 columns". The focus ring is drawn on the overlay with the focus-ring token. Focusing an item selects its element for those who can edit; a viewer gets the ring only.
- **Motion.** With `prefers-reduced-motion`, the glow and hover motion are off.

## 19. Helps for new users

- **Hint on an empty board**: an EmptyState centred on the board while it has no live elements. Editors see the tools text; viewers a shorter one. Keys are `<kbd>` caps at the secondary font size (13), bold, in the hint, the first tip (`{key}` in `tips.stickyText`) and the shortcuts panel; at the caption size (11) next to 15-pixel text a capital S read as a lower-case s (issue #45).
- **Shortcuts panel**: "?" button next to the zoom control, or the "?" key. Built from the shortcut table (section 10), filtered by role.
- **First-use tips**: three Popovers pointing at the toolbar (add a sticky, move around, ask your Pana), with "Next" and "Got it". Viewers get only "move around". Never on a phone.
- **Seen tips (spec #178).** A tip counts as seen when it shows, not when it is closed: leaving the board with a tip open no longer brings the tips back. "Got it" and Escape close the rest and mark them seen too. Seen tips are kept one by one in `localStorage` under `whiteboard.tips.v1`, as a list of tip ids (`sticky`, `move`, `pana`), so a Viewer who later can edit gets the two editor tips once. The old value `done`, and the old key `pizarra.tips.v1`, mean every tip was seen. Nothing goes to the server.
  - Words since spec #178: tip 2 "Move around. Hold Space and drag to move. Pinch or ⌘ + scroll to zoom.", with ⌘ on macOS and "Ctrl" elsewhere; the hand tool is left out, it has its own Tooltip. Tip 3 "Ask your Pana. Ask your Pana in chat to change this board. Name it, for example: "Add retro columns to {board}."", with `{board}` filled with the open board's name. Spanish and Portuguese match. ⌘ + wheel zooms on macOS, the same as Ctrl + wheel (issue #131; it already did, a test now holds it).
  - As built: `ui/tips.js` writes a tip's id as soon as its Popover shows; "Got it" and Escape add the ids of every tip in the run. The value is a JSON list in tip order, for example `["move"]` or `["sticky","move","pana"]`. A value that cannot be read counts as nothing seen.
- **As built in step 12.** The tips point at the sticky tool, the hand tool and the board's name. Tip 2: "Move around. Hold Space and drag, or use the hand tool. Pinch or Ctrl plus the wheel to zoom." Tip 3: "Ask your Pana. Tell your Pana what you need, by this board's name: "add our retro columns to Sprint 14"." "Got it", and "Got it" on the last tip, store `done`; a tip closed with Escape counts too (until spec #178, which marks each tip as it shows). The tips do not take the focus, so the board's keys keep working while one shows; a click on "Got it" or "Next" gives the board its keys too (issue #36). The hint on an empty board for a viewer: "Nothing here yet. When someone adds to this board, you will see it here."; on a phone: "Nothing here yet. Open this board on a computer to add to it." The "?" button sits after Fit in the zoom control.

## 20. Errors shown to people

The interface shows its own text for each code. The English and Spanish texts live in the string files. Examples in English:

| Code | Shown as | Where |
|---|---|---|
| `not_member` | "You're no longer on this board." | Toast, back to the list |
| `identity_mismatch` | "Another Pana account already has your place in Whiteboard. Ask the Host." | Toast, back to the list |
| `name_taken` | "There's already a Group with that name." | Inline, under the Group name field |
| `not_in_people` | "This person isn't in the People list any more." | Toast; the picker reloads |
| `not_in_circle` | "This person isn't in the Circle any more." | Toast; the picker reloads |
| `circle_unavailable` | "Can't read the Circle right now. People will appear when they open Whiteboard." | Inline, in the "Add people" step of a Group; in "Who has access", `add_circle_member` shows it as a Toast |
| `board_in_trash` | "This board is in Trash." | Toast, back to the list |
| `role_refused` | "Your role on this board doesn't allow that." | Toast |
| `host_only` | "Only the Host can do this." | Toast; People closes and the board list reloads (replaces `admin_only`, no longer sent from 0.16.0) |
| `owner_fixed` | "The Owner and the Host can't be removed from a board." | Toast |
| `unknown_call` | "Whiteboard was updated. Reloading…" | Toast, then the page reloads: an old tab called a call removed in 0.16.0 (`set_owner`, `request_access` and the like) |
| `locked` | "This element is locked." | Toast |
| `held` | "{name} has this selected." | Toast |
| `vote_running` | "A vote is already running on this board." on `start_vote`; on a change sent at the start of a round, "A vote started. Your last change was not saved." (#169) | Toast |
| `no_vote` | "The vote has ended." | Toast |
| `no_votes_left` | "You have no votes left." | Toast |
| `not_votable` | "You can't vote on this." | Toast |
| `not_found` | "Someone deleted this." | Toast |
| `bad_input` | "That didn't work. Try again." | Toast; the detail goes to the console |
| `too_large` | "That's too big for one board." | Toast |
| `limit_reached` | "This board is full." | Toast |
| `internal`, `server_error` | "Something went wrong on the host." | Toast |
| `no_session` | "Open Whiteboard from your Pana." | Toast; when the board list or a board cannot load, the same text in place of the screen, with no "Try again" (issue #40) |
| `offline` | "Can't reach the host. Your changes will be sent when it's back." | Banner |
| `no_caller`, `bad_request` | "Something went wrong." | Toast; logged |

## 21. Speed

Targets from `whiteboard-product.md`, section 6.10, and how the front end meets them.

| Target | How |
|---|---|
| My own actions show at once | Every change is drawn from the store before it is sent. |
| Others' changes within about 1 second | 1-second pull, plus the data-changed hint. |
| A 500-element board opens in under 2 seconds | Pages drawn as they arrive; one or two pages for 500 elements. |
| 60 fps pan and zoom with 1,000 elements | Culling by grid, a scene redraw only when needed, far-zoom drawing, cached line breaks, the drag drawn on the overlay. Budget: a scene frame under 8 ms on a normal laptop. |

The speed script (section 22) measures these on the real host.

## 22. Tests

Following the testing guide in `github.com/juanelojga/pana-system-design` (`docs/testing.md`). Only what is on the host: Node `node --test` and `agent-browser`. Nothing that needs `npm install`. Tests stay out of `gui/`, because everything under `gui/` is served and scanned by the link check.

### Layout

```
tests/
  gui/store.test.js       pending on top of the server copy, merging in the queue, board versions, holds and losing a hold
  gui/sync.test.js        one request in flight, batching, back-off, refused, reload, splitting,
                          a change during a reveal, the version kept after a failed merge
  gui/history.test.js     every inverse for every element type, skipping fields others changed, tables, joined steps, refused steps removed (step 8)
  gui/clipboard.test.js   what a copy keeps, its plain text, paste ids and z keys, arrows rewired, 200 stickies split under 100 KB and landed (step 8)
  gui/text.test.js        the text model, numbering, link rules, line breaking with a stub measure
  gui/geometry.test.js    camera maths, grid index, hit testing, z keys, ids
  gui/arrows.test.js      anchors, the side facing the other end, straight and elbow routes, the label's place, the arrow tool's ends, free ends on delete (step 5)
  gui/strings.test.js     en, es and pt have the same keys and placeholders
  gui/closing.test.js     the saved language and its cache, the vote's closing countdown (0.15.5)
  gui/votefixes.test.js   the winners drawn green and solid, the X on my dots, one name per person, the new strings (0.15.5)
  gui/votemarks.test.js   my hearts as stickers: size, the fan, which one a click hits, the pop and the drop, reduced motion, the pointer (#213)
  gui/limits.test.js      limits.js matches backend/core/limits.py
  gui/trash.test.js       card menu per role, when Trash shows, days left, board menu per role, Trash calls
  gui/sections.test.js    the section tool's frame, the name's box, hit testing on border and name, drawing order, what moves with a section, the lock menu (step 6)
  gui/finishing.test.js   the shortcut table, export size and file names, the hidden list, the tips, pinch zoom, the export choices (step 12)
  gui/contrast.test.js    every preset colour against its text in both themes, at 4.5:1 (step 12); dark sticky colours apart (0.12.10)
  gui/keys.test.js        which keys are the board's: the area, the page, a chrome button, and what keeps its keys (issue #36)
  gui/groups.test.js      the Groups view in People, for the Host only: the avatar group, "Add people" from People and the Host's Circle, "Remove from Group", the delete warning with its board count, each person's Groups, the Group calls (issues #77, step 17) The UAT ideas (issue #185): "{n} people · {b} boards" per Group, "Add {n}" disabled at zero, and a new Group opening with "Add people" focused.
  gui/people.test.js      People for the Host only: the Host row first with "Host · you", the three steps, Make Admin and Remove Admin, Remove from Whiteboard, no "Add from Circle" step; nobody else gets the More menu's People (step 17) The board count in "Remove from Whiteboard", for 0, 1 and 3 boards (issue #185).
  gui/steps.test.js       the step helpers inside People (`ui/steps.js`): confirmStep's Cancel, back arrow and Escape and the scrim rule; nameForm's empty name, `name_taken`, other errors, and two name fields open at once (issue #184)
  gui/cardmembers.test.js the board card's Member row: its avatars, the "+N" text and names, and the card link's label, in English and Spanish (issue #115)
  gui/cardthumbs.test.js  the board card's thumbnail tile states, the get_thumbnails batches and cache, "Refresh thumbnail" in the card menu, and the capped "+N" Tooltip (issue #117)
  gui/thumbredraw.test.js the "should I draw a thumbnail" rule (changed, Board version moved, not a Viewer, not a phone), 15 seconds idle, and the synchronous encoding (issue #118)
  gui/boardgroups.test.js the board list filter (All, Mine, Shared with me, one Group), the New board Group picker set to "No group", duplicate sending no Group, and the Badge "Owner" on a Host's or Admin's card only for boards they own (issue #78, redone for step 17)
  gui/members.test.js     Share (#199), Owner first, direct and inherited Roles, search and previews, Group changes, People and Circle suggestions, read-only rows and translated labels.
  gui/canvasbehaviour.test.js  the nearest Quick-add plus and the plus a press takes, Quick-add's element and arrow, Alt + resize from the centre, the Alt row of the shortcuts panel, see-through drawing (spec #178, part B)
  e2e/flows.mjs           the flows below, with agent-browser
  e2e/typing.mjs          two people on one sticky, and live typing (flow 13)
  e2e/canvas.mjs          flow 14 below (spec #178, part B)
  e2e/speed.mjs           the speed script
```

`tests/run.sh` runs the unit tests by default and the browser tests with `e2e`, as in `whiteboard-backend.md`, section 15.

### Flows (`agent-browser`)

Against `dev/server.py` while building, and on the host against the side-by-side `.beta` install with its own empty data folder, never the live trick:

1. Boot, board list, create a board, open it.
2. Add a sticky, type, close; reload and see it saved.
3. Two browser sessions on one board: a change in one shows in the other within 2 seconds. The target is about 1 second (`whiteboard-product.md`, section 6.10); the extra second is margin for the test tool.
4. Selection lock: one session selects a sticky and types; the other sees the border with the name and cannot select, move or type in it.
5. Refused change: lock an element in one session; a move in the other is undone with a Toast.
6. Offline: block the host's calls; the Banner shows, changes wait, and are sent when calls are allowed again.
7. Phone view at a touch-only viewport: no tools, pinch zoom works, the Banner shows, a wide board opens at 50% or closer, and the board list offers no changes.
8. Viewer: no tools, links open, can vote.
9. Voting: one session starts a round; both vote; neither sees the other's dots; after "End vote" both see the same totals; a third session that joins late gets all its votes. Built in step 10 as flow 19 of `tests/e2e/flows.mjs`, which also takes a vote back by its dot, runs out of votes, gets the hint on an arrow, has a viewer join late and vote, and clears the results. Step 14 adds a 1-minute round that counts down for two sessions, turns to the warning colour near its end (the end is moved closer in the dev database) and ends by itself with the same results for both.
10. Roles (redone for step 17): a Collaborator opens Whiteboard once, is not asked for a name and appears in the Host's People list with their Circle name or a name made from their email; with no boards they see the normal empty-board hint and "New board"; they create a board with "No group" and own it; they add a person picked from People with "can edit" and one from the Host's Circle with "can view"; there is no "Make owner"; the Owner's row has no remove button; an Editor opens "Who has access" and sees it read-only; the Host marks a person as Admin, who then sees the board without a row and with no Badge on its card, can change who has access, and has no People in the More menu.
11. Groups (`tests/e2e/groups.mjs`). The Host creates Design and adds Ana and Ben. Ana shares a board with Design and finds Ben by searching while the section is closed. Ben can edit. Ana gives Ben direct access to view, restores Group access and undoes that change. Check the Owner, Admin, Editor, Viewer and a person without access, all three languages and the read-only phone view.
12. Board cards (step 16): the Member row. Built in `tests/e2e/cards.mjs` (issue #115): the Host sees a board with four other Members as three avatars and "+1", with the names in the card link's label, and a board shared with nobody shows no row; a viewer's row leaves them out, and a click on an avatar opens the board; on a phone the row shows too. Thumbnails (issue #117): a board with no picture shows the placeholder; the Host's "Refresh thumbnail" makes the card show the picture; a Viewer then sees the same picture on their list, with no card menu; the phone shows the tile and no menu; Refresh on an emptied board brings the placeholder back. Redraw on leave (issue #118): a Viewer, and an Editor who only looks, leave the board and no picture is saved; an Editor adds a sticky, goes back with "All boards", and the card shows the picture; another change and the browser's back button redraw it.
13. Two people on one sticky (spec #178, part A). Built in `tests/e2e/typing.mjs`, which sets up its own board through the dev server's calls, with Ana and Mia in two sessions. Ana opens a sticky and types: Mia sees her hold, is told "{name} has this selected." when she presses on it, and can neither select it nor open it. What Mia watches Ana type, recorded every 50 ms in her page, only grows: each value starts with the one before, and she sees it before Ana closes the editor. Both press on another sticky at the same moment and start typing: exactly one keeps it, the other is told who has it and is not typing, and only the keeper's words stay for both.

14. Canvas behaviour (spec #178, part B). Built in `tests/e2e/canvas.mjs`, which sets up its board through the dev server's calls (`flows.mjs` stops at its flow 2 since step 15). At 50%, 100% and 200%, only the Quick-add plus nearest the pointer shows and takes a click, on a sticky and a rectangle; on the plus, its preview shows the joining arrow and the plus gives way; a shape's plus adds the same shape joined by an arrow. Alt-drag keeps the original in place and draws a see-through copy; a second session sees nothing until the release, then one copy, which is the selection; Undo removes it in one step; Escape cancels and nothing is created; an arrow between two copied elements is copied. Alt + resize keeps a rectangle's and a section's centre, with and without Shift, and letting go of Alt goes back to the opposite edge.

### What the tests read from the page

The canvas is opaque to `agent-browser`, so the board sets a read-only `window.whiteboardDebug` while it is open: `elements()`, `selection()`, `held()` (element id to holder's name), `presence()`, `camera()`, `role()`, `status()`, `version()`, `editing()`, `busy()`, `route(id)` and `labelBox(id)` (an arrow's drawn route and label box, step 5) `frames()` (how long each of the last 600 drawn frames took), and, from step 10, `vote()` (a copy of the `vote` object this browser holds), `voting()` (whether voting mode is on), `voteBusy()` (vote calls not answered yet) and `voteBox(id)` (an element's box on screen, for pressing on a dot), and, from step 12, `phone()`, `lastExport()` (the last PNG's name, size and element count) and `focused()` (the element whose hidden-list item has the focus), and, from spec #178, `plus()` (the side whose Quick-add plus shows and whether it is drawn) and `preview()` (the element and the arrow route the plus's preview shows, or null). It only returns copies and changes nothing, so it is safe in production. The board also sets a `whiteboard:open` performance mark when the tools turn on. The flows press on elements by sending pointer events to `.board-overlay` at the element's place on screen, worked out from `camera()`.

### Speed script

`tests/e2e/speed.mjs` seeds a board with 500 and one with 1,000 elements through `scripts/run.sh` (`create_board`, then `sync` in parts under 100 KB), then opens them in `agent-browser` as the Host. One element in five is an arrow between neighbours (straight, elbow, elbow with a label, or with one free end); the rest are half stickies and half shapes and text boxes, some with bold, lists and links. Open time is the `whiteboard:open` mark (from the start of the page load to tools on), three times at 500 elements. Frame times come from `frames()` during a scripted pan and zoom at 1,000 elements: zoom to about 0.35, pan, zoom to 1, pan, zoom out, one wheel event per frame. It reports the median and the 95th percentile, and the gaps between animation frames. Pass mark: open under 2 seconds at 500 elements, and 95% of frames under 16 ms at 1,000. With no arguments it starts `dev/server.py` on a fresh data folder; on the host, `--url` names the trick's address in a browser signed in as the Host and `--data` its data folder.

### Running them

- `bash tests/run.sh` runs locally against `dev/server.py`, in GitHub Actions, and on the host against `.beta` for the steps that need a host check (`whiteboard-plan.md`, section 3). Each step's "Done when" includes it passing.
- GitHub Actions in the trick's repo runs `tests/run.sh` (unit and integration tests, not the browser tests) on every pull request, with Python 3.12 and Node 22, as in `whiteboard-backend.md`, section 15.
- The flows and the speed script run by hand on the host, after any change to `canvas/`, `store.js` or `sync.js`.
- In `flows.mjs`, the numbered flows above are 10 to 13 after the roles flows of step 2 and 3A: 10 is flow 2, 11 is flow 3, 12 is flow 4 (selecting only; typing in a held sticky comes with flow 5 in step 6), 13 is flow 6. The two-person flows use a second `agent-browser` session. Step 12 adds flow 20 (flow 7, with `?phone=1`, since `agent-browser` cannot make a touch-only pointer), flow 21 (flow 8; flow 19 has the viewer vote) and flow 22 (export, the shortcuts panel, the tips, the empty-board hint and the hidden list). Issue #36 adds flow 23: with real clicks and key presses, a key after a click on a tool, Zoom out, a swatch of the options bar, and a tip's "Next" and "Got it" acts on the board, and a dialog keeps its keys.

## 23. Phase 2 hooks

Kept in mind so the MVP does not block them. None of this is built in the MVP.

- **Cursors, follow, presenting, laser**: drawn on the overlay layer from new presence fields. Following moves my camera from the presenter's viewport. The overlay already redraws often.
- **New element types** (freehand, stamps, images, mind maps): one more file in `canvas/draw/` and one tool. Images will need a bitmap cache on top of the scene.
- **Rotation**: a transform per element in drawing and in hit testing. The grid index already uses boxes.
- **Grouping elements and pages**: a grouping id on elements handled by selection (not a board's Group); a `page_id` filter in the store.
- **Section membership, hide and reveal**: dragging a section uses `section_id` instead of the frame test.
- **Comments**: pins on the overlay and a side panel.
- **Copy between hosts**: write the elements as JSON to the system clipboard too, and read them on paste.
- **Full phone editing**: tools in `phone.js`, with touch handles.
- **PDF export**: `png.js` drawing page by page into a vendored PDF writer.

## 24. Risks and checks for the first build step

### Checks

To do in the first build step, and write into `pana-platform.md` with the date:

- How a trick reads Pana's language setting.
- How a trick hears about a theme change while open.
- Whether the `paste` event arrives in the frame, with text.
- Which shortcut keys reach the frame (Space, Delete, the letters, Shift plus 1, Ctrl or Cmd plus Z, C, V, D, A, B, Shift plus L).
- Whether `beforeunload` shows its warning inside the frame.
- Whether `mano-trick-data-changed` reaches the Host's frame and a Collaborator's frame.

### Risks

- **The editor and the canvas drifting apart.** If the browser's line breaking and `text/layout.js` disagree, text jumps a little when editing starts or ends. The line breaking tests and a flow that compares both cover the common cases; iOS WebKit may differ.
- **Speed on slow machines.** The targets are for a normal laptop. Far-zoom drawing is the main help on slow ones.
- **A lost selection lock race drops text.** Chosen on purpose (decision 10); the window is about one second wide.
- **Select all holds the whole board.** Ctrl or Cmd plus A, then a slow drag, blocks everyone else for as long as it lasts. Accepted: it is what the selection lock means. The 1,000-element cap bounds the presence file.
- **Unsent changes are in memory only.** A browser crash while the host is offline loses them. The leave warning covers a normal close, if it works in the frame.
- **The hidden list costs** up to 300 DOM nodes, updated a few times a second. It is capped and only updates when the view changes.
- **Design system gaps.** The swatch row for colours, the selection name tag and the vote hearts are not components. They are built from tokens, as `DESIGN.md` allows, and proposed to the design system later. The table cell's Fill and Text palettes put such a swatch row in the design system's Popover. The floating controls (Vote, zoom and the header buttons) are solid, so a section passing behind never shows through; the design system's neutral is translucent and has no solid token, so `app.css` uses the neutral flattened over the board background, `#E3E3E0` (light) and `#3A3631` (dark). This is an exception to the design-system rule until the design system offers a solid neutral token.

# Pages inside a board (proposal)

Status: proposal for Juan, 9 Dec 2026. Design only: nothing is built. It replaces the earlier "Meetings inside a board" proposal of the same day, which only covered recurring meetings. Already written: **Page** and **Layout** in `GLOSSARY.md`, and `docs/adr/0001-pages-are-board-rows.md`. When Juan agrees, the rest goes into `GLOSSARY.md`, `pizarra-product.md`, `pizarra-tech.md`, `pizarra-backend.md`, `pizarra-frontend.md` and `pizarra-plan.md` (section 11 lists what changes where), and then this file is deleted.

Phase: Phase 2. It fills the "Pages" row in `pizarra-product.md`, section 7.1, and the master list row "Pages, move to page, link to page" (section 10).

Juan's decisions of 9 Dec 2026:

- Design it now. Build it later (Phase 2), not before the pilot.
- Make it general: one neutral unit, the **Page**, not a "meeting". A recurring meeting is one use of it.
- A Page has an optional name and an optional date.
- Pages have a manual order. A plain link opens the latest dated Page that is not after today; else the first Page.
- A new Page asks each time what to start from: the Layout of a Page, a full copy of a Page, or nothing. The **Layout** is the Page's locked Elements only.
- "Start from" works inside one board. Templates (product 7.7) later gain "Save page layout as template".
- Locked tables keep their cell text when the Layout is copied.
- Duplicate board copies every live Page, up to a board-wide limit.
- The Pages panel shows who is on each Page, read only when the panel opens.
- Pages live in a panel on the left, shown only when a board has two or more Pages.
- No "Close page" now: a Phase 3 row.
- Owner, admin and editors add, rename, date and reorder Pages. Only the owner and the admin delete and restore one.
- A Page is a row of the `boards` table (ADR 0001).

## Contents

1. The problem
2. How FigJam does it
3. The idea in one paragraph
4. Words
5. What people see and do
6. Rules
7. Data
8. Calls
9. Modules
10. Pana
11. What changes in the other documents
12. Tests
13. Open questions

## 1. The problem

A board often needs more than one canvas, under one name and one set of members:

- **Recurring meetings.** A retro every week, a planning every two weeks. The team wants the same frame each time (sections, titles, instructions), new stickies, and last week's meeting kept next to this one.
- **Workshops over several days.** "Day 1", "Day 2", "Wrap-up".
- **A client project.** "Discovery", "Journey map", "Backlog", each its own canvas.
- **Periods.** "Q1 ideas", "Q2 ideas" on one roadmap board.
- **A scratch canvas** next to the clean one.

Today Pizarra offers two ways, and neither fits:

- **Duplicate board.** It makes a new board each time. The copy has no members, so the owner adds the team again. Old stickies come along and must be deleted by hand. The board list fills with "Retro 2 Dec", "Retro 9 Dec" and so on.
- **Copy and paste between boards.** The same, by hand.

## 2. How FigJam does it

Read on 9 Dec 2026:

- **Pages.** A FigJam file can have many pages, each a separate board, listed in a panel on the left. Figma's help suggests one page per recurring meeting, to keep boards small and quick to load. "Duplicate page" copies the page **with all its content**, so last week's stickies come along. Voting sessions, cursor chat and AI stay on the page where they started. Pages need a paid plan.
- **A "template" section in the file.** The meeting guide suggests keeping a clean copy of the core sections in the same file and copying it each week.
- **Publish as a template** (Share, then Publish), for the team or the organisation.

So FigJam gives pages plus copying by hand. Pizarra does better in two ways. "New page" can start from the Layout alone, so old stickies stay behind without any work. And your Pana can add the page for you, on a schedule.

Sources: [Create and manage pages in FigJam](https://help.figma.com/hc/en-us/articles/24005082123159-Create-and-manage-pages-in-FigJam), [Find and use FigJam templates](https://help.figma.com/hc/en-us/articles/1500004414082-Find-and-use-FigJam-templates), [Create your first meeting board in FigJam](https://help.figma.com/hc/en-us/articles/14942424871575-Create-your-first-meeting-board-in-FigJam).

## 3. The idea in one paragraph

A **Board** holds one or more **Pages**. Each Page is its own endless canvas, with its own Elements, Board versions and Voting rounds. Members, Roles, the Owner and the board's name belong to the Board, so they apply to every Page. A Page may have a name and a date. A board with one Page looks exactly like a board today: the Pages panel shows only once a second Page is added. "New page" starts from the **Layout** of a Page you pick (its locked Elements), from a full copy, or from nothing. Old Pages stay, so the team can look back at them.

## 4. Words

Already in `GLOSSARY.md` (9 Dec 2026, marked "Planned for Phase 2"):

**Page**:
One endless canvas inside a **Board**, with its own **Elements**. A Board holds one or more **Pages**; its name, **Owner** and **Members** apply to every Page in it. A Page may have a name and a date.
_Avoid_: Meeting, tab, sheet, version (alone)

**Layout**:
The locked **Elements** of a **Page**: what a new Page copies when it starts from that Page's layout. **Arrows** come along only when each end is attached to a copied Element or left free.
_Avoid_: Template, skeleton, structure, frame

"Page" left the Board's avoid list. It was there so nobody calls a whole board a page; that still holds.

Words to change when Phase 2 is built (not before, because the glossary must describe the trick as it is):

- **Board**: "One whiteboard: one or more **Pages** under one name, with one set of **Members**. It lives on its **Host**'s Pana."
- **Element**: "One thing placed on a **Page** ...".
- **Board version**: counted per **Page**: "... each time a batch of changes is saved to a **Page** ...". The name stays "Board version", so the code and the sync documents keep their word.
- **Voting round**: "A time on one **Page** ...". One round at a time per Page.
- **Arrow**, **Section**: "left free on the **Page**", "an area of the **Page**".
- **Lock**: no change in meaning. It now also decides what belongs to the Layout.

Words to watch:

- **Not "meeting".** A meeting is one use of a Page. Say "a dated Page" or "next week's Page".
- **Not "version".** "Board version" is the change counter and "Release" is a published version of the code.
- **Not "template".** A Template (product 7.7) is a stored starting point for any board. A Layout belongs to one Page of one board.
- **Not "tab" or "sheet".** They name an interface, not the thing.

## 5. What people see and do

### The Pages panel

On a board with two or more Pages, a panel on the left lists them, built with the design system's SideNav and Drag (`docs/pana-platform.md`, section 6). It opens by default on such boards and can be closed to a small "Pages · 3" button.

```
┌─ Pages ───────────────── × ┐
│ ✓ 9 Dec 2026 · Retro    👤👤 │
│   2 Dec 2026 · Retro        │
│   Backlog               👤   │
│   25 Nov 2026               │
│ ─────────────────────────── │
│ + New page…                 │
└─────────────────────────────┘

Each row's menu (⋯):
  Rename and date…
  Start a new page from this one…
  Delete page…           (owner and admin only)
```

- **Order.** The manual order. Owner, admin and editors drag rows to reorder. Viewers cannot.
- **Labels.** "date · name", just the date, or just the name. A Page with neither shows "Page 3", by its place in the list. Dates are shown in the reader's language: "9 Dec 2026", "9 dic 2026".
- **Who is where.** Each row shows the avatars of the people on that Page. They are read once when the panel opens and again every 10 seconds while it stays open, never on `pull` (section 8). Your own Page shows the avatars it shows today.
- **With one Page** there is no panel. The board's name menu (top left) has "+ New page…".
- **Switching** to another Page reloads the canvas like opening another board: a fresh `get_board`, an empty undo history, new presence. Changes not yet sent are sent first, as when you leave a board today.

### "New page" dialog

```
New page
  Name      [ Retro        ]          optional; default: the name of the page it starts from
  Date      [ 16 Dec 2026  ] [×]      optional; default: today if the page it starts from has a date, else empty
  Start from
    (•) The layout of  [ 9 Dec 2026 · Retro ▾ ]   default: the open page
        Starts with 14 locked elements.
    ( ) A full copy of [ 9 Dec 2026 · Retro ▾ ]
    ( ) An empty page
                                   [ Cancel ]  [ Create ]
```

- "The layout of" copies the Layout of the chosen Page (section 6) and nothing else. This is the choice for a retro.
- The count under it tells people who forgot to lock their frame. With 0 locked elements it reads "Nothing is locked on this page, so the new page starts empty. Lock the frame first to reuse it."
- "A full copy of" copies every live Element, like FigJam's "Duplicate page". Votes never come along.
- The picker lists only this board's Pages.
- The new Page goes right after the Page it starts from, or at the end for an empty Page. It opens for the person who made it. Others stay where they are; it appears in their panel on their next `pull`.
- Strings in English and Spanish, as every other dialog.

### The board list

- One card per Board, as today. A board with two or more Pages shows "6 pages" on its card.
- "Updated" on the card is the latest change on any of its Pages.

### Links

A link to a board can name a Page: `?board=<id>&page=<id>`. Without `page`, the board opens on its default Page (section 6). A link to a Page that is gone opens the default Page with the notice "That page is not available."

### Phone view

The read-only phone view lists the Pages (a Selector at the top, since there is no room for a panel) without "New page", reordering, renaming or deleting.

### Trash

- "Delete page…" asks first: "Delete the page "2 Dec 2026 · Retro"? It goes to Trash for 15 days." Then a toast with "Undo".
- Trash lists deleted Pages next to deleted Boards: "2 Dec 2026 · Retro, in Team retro". Restore brings it back into its Board, at the end of the list. After 15 days housekeeping deletes it for good, as with boards.
- The last live Page of a Board cannot be deleted. Its "Delete page…" is greyed out with the hint "Delete the board instead."
- A Board in Trash takes all its Pages with it. Restoring the Board brings back the Pages that were live when it was deleted.

## 6. Rules

### The Layout

The Layout of a Page is every live Element that carries a Lock, plus the unlocked Arrows that hang on it. So:

| Kept | Left out |
|---|---|
| Every locked Element: sections, shapes, text boxes, tables (with their cell text) and stickies | Every Element without a Lock |
| Unlocked Arrows with at least one end on a kept Element and the other end on a kept Element or free | Arrows with an end on a left-out Element, and unlocked Arrows with both ends free |
| | Votes and vote results (they belong to Voting rounds, which never copy) |

- **Why the Lock.** It is the one sign that means "this is the frame" on any board. In a retro the facilitator already locks the sections and the instruction notes so nobody moves them by accident. On a journey map, the shapes people drew are content, and they stay behind unless someone locks them. No new mark is needed.
- **Why Arrows between kept Elements come along unlocked.** People rarely lock Arrows, and an Arrow joining two parts of the frame is part of the frame.
- **Why Arrows with a dropped end are dropped, not left with a free end.** Copy and paste gives a free end (product 6.1), because the person picked what to copy. Here the person did not pick: an Arrow pointing at nothing would look like a mistake.
- **Locks are kept.** Copied Elements keep their Lock, so next week's frame is locked too. (Copy and paste removes the Lock; this is different on purpose.)
- **Same ids.** Copied Elements keep their ids, as `duplicate_board` does today, so Arrows still point at the right Elements. Ids are unique per Page, not per Board.
- **Tables keep their text.** A locked "Action items" table carries over with last week's cells. To start it empty, unlock it on the new Page and clear the cells. A choice to empty cells can come later if the pilot asks.
- **"Lock all" turns a whole Page into its Layout.** Someone who locks everything to protect an old Page will copy everything next time. The product document says so where it describes the Layout.

### The default Page

When a board opens without a `page` in the link:

1. If any Page has a date that is not after today, open the one with the latest such date. Ties go to the Page that comes first in the manual order.
2. Otherwise (no Page has a date, or every date is in the future), open the first Page in the manual order.

Undated Pages never take part in step 1. So a facilitator can prepare next week's retro on Friday, and the team still lands on this week's until the day comes; a board with no dates always opens on its first Page.

### Names, dates and order

- Every Page has an optional name of up to 100 characters (`MAX_NAME`, as board names) and an optional date (a day, no time).
- Two Pages may share a name, a date or both. Their place in the list tells them apart.
- The order is manual. Reordering is a change to the board's content, like moving an Element.
- Existing boards get one Page each, with no name and no date.

### Roles

| Action | Admin | Owner | Editor | Viewer |
|---|---|---|---|---|
| See every Page and switch between them | yes | yes | yes | yes |
| Add a Page | yes | yes | yes | no |
| Rename, date and reorder Pages | yes | yes | yes | no |
| Delete and restore a Page | yes | yes | no | no |

- Adding a Page is a change to the board's content, not a new board, so it needs no manager mark.
- Members are the Board's: adding a member to "Team retro" adds them to every Page in it, past and future.

### Other features, per Page

- **Voting rounds** belong to one Page. Two Pages of one board may each run a round at the same time.
- **Element limit.** 5,000 live Elements per Page (it was per board).
- **PNG export** exports the open Page. The file name is "Team retro – 9 Dec 2026 · Retro.png", or just the board name on a one-Page board.
- **Undo and redo** belong to the open Page. Switching Pages empties the history, as switching boards does.
- **Copy and paste** between Pages works as between boards today (same tab, same host).
- **Duplicate board** copies every live Page, in order, with names, dates and Locks; no members and no Voting rounds, as today. It refuses a board above `MAX_DUPLICATE_ELEMENTS` live Elements in all (section 7) with "This board is too large to duplicate."
- **Move to page** (select Elements, send them to another Page) is Phase 3. Until then, cut and paste.
- **Close page** (make a Page read-only) is Phase 3. Until then, "lock all", with the Layout side effect above.

## 7. Data

### The storage decision

Each Page is one row of the `boards` table. The board's first row, the **head row**, also holds the board's name, owner and members. Every other Page is a row whose `page_of` names the head row. The reasons and the options not taken are in `docs/adr/0001-pages-are-board-rows.md`.

In short: everything that works on a canvas is keyed by `boards.id`, so it all works per Page with no change, and each Page keeps its own Board version, so an edit on one Page does not wake the polls of people on other Pages. Only finding the caller's Role, the board list, Trash and Duplicate board learn about the head row.

### Migration `005_pages.sql`

Additive only, like every migration.

```sql
-- Pages inside a board (docs/proposals/pages.md, docs/adr/0001). Additive only.
-- A Page is a boards row. The head row (page_of IS NULL) is the board:
-- name, owner, members and Trash; it is also one of the board's Pages.
ALTER TABLE boards ADD COLUMN page_of TEXT REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE boards ADD COLUMN page_name TEXT NOT NULL DEFAULT '';
ALTER TABLE boards ADD COLUMN page_date TEXT;              -- 'YYYY-MM-DD' or null
ALTER TABLE boards ADD COLUMN page_position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE boards ADD COLUMN page_deleted_at INTEGER;     -- this Page is in Trash
CREATE INDEX pages_of_board ON boards (page_of);
```

- **Existing boards** need no data change: each is a head row at position 0, with no name, no date and no other Pages.
- **`page_position`** is a sparse integer (steps of 1,024), so inserting a Page between two others writes one row. When two neighbours get too close, the board's positions are renumbered in the same write.
- **`name` on a Page row** is set to the board's name, so the `NOT NULL` column holds something sensible. Renaming a board updates every row's `name`. The board's name is always read from the head row.
- **Members and owner** live on the head row only. Page rows have no `members` rows and a null `owner_id`.
- **The head row's own Page can be deleted** (`page_deleted_at`) while the board stays live, as long as another Page is live. `deleted_at` on the head row still means "the whole board is in Trash".
- **Deleting a board for good** deletes its head row; `ON DELETE CASCADE` on `page_of` takes the Page rows, and their elements, votes and rounds go by their own cascades.

### Rolling back to 0.13.x

The old code does not know `page_of`. After a rollback:

- Guests see only head rows, because Page rows have no `members` rows. They lose sight of the extra Pages until the new code is back, but nothing is lost.
- The admin sees each extra Page as a board of its own, named like the board. Opening and editing it works. That is acceptable for a rollback.

### Limits (`core/limits.py` and `gui/limits.js`)

```
MAX_PAGES = 100                  # live Pages per board
MAX_DUPLICATE_ELEMENTS = ?       # live Elements in all, for duplicate_board; measured on the host
```

`MAX_ELEMENTS` stays 5,000, now per Page. A board with many Pages uses more storage. This depends on open platform risk 10 ("How much storage a trick may use"). If storage turns out small, `MAX_PAGES` goes down. `MAX_DUPLICATE_ELEMENTS` is set from a timing on the host: the largest copy that finishes well inside 30 s.

## 8. Calls

### Changed calls

All calls that work on a canvas take an optional `page_id` next to `board_id`: `get_board`, `pull`, `sync`, `read_board_text`, `start_vote`, `end_vote`, `vote`, `clear_vote_results`, and the Pana placement in `sync`.

- With `page_id`, the call works on that Page. It must be a live Page of that board, else `page_not_found`.
- Without it, `get_board` and `read_board_text` use the default Page (section 6). `pull`, `sync` and the voting calls use the head row, which is what a 0.13.x browser still open during an upgrade expects.
- `get_board` adds `pages` to its first page of results: `[{id, name, date, position, element_count, updated_at}]`, live ones only, in manual order, and `page_id`, the one it opened. The browser needs no separate call to fill the panel.
- `pull` adds `pages_version`, a number that goes up when a Page of the board is added, renamed, dated, moved, deleted or restored. When it changes, the browser asks `get_board` for the list again. The presence of other Pages is never read here.
- `list_boards` lists head rows only. Each board gains `page_count`. `updated_at` and `element_count` cover all live Pages.
- `list_trash` also lists deleted Pages: `{kind: "page", board_id, page_id, board_name, name, date, deleted_at, days_left}`. It lists Pages of live boards only; a board in Trash is listed once, as a board.
- `rename_board` writes the name on every row of the board.
- `duplicate_board` copies every live Page, or refuses with `too_large_to_duplicate`.

### New calls

| Call | Kind | Input | Minimum role | Does |
|---|---|---|---|---|
| `add_page` | event | `board_id`, `name`, `date`, `start_from`: `layout`, `copy` or `empty`, `from_page_id` (for `layout` and `copy`) | editor | Adds a Page row after `from_page_id` (or at the end) and copies Elements as `start_from` says, in one write. Returns the new Page. |
| `set_page` | event | `board_id`, `page_id`, `name`, `date` | editor | Changes the name and the date. |
| `move_page` | event | `board_id`, `page_id`, `after_page_id` (null: first) | editor | Changes the order. |
| `delete_page` | event | `board_id`, `page_id` | owner | Puts the Page in Trash. Refuses the last live one (`last_page`). |
| `restore_page` | event | `board_id`, `page_id` | owner | Takes it out of Trash, at the end of the list. Refuses past its days, like `restore_board`, and when the board already has `MAX_PAGES` live Pages. |
| `page_presence` | query | `board_id` | viewer | Returns `[{page_id, people: [{id, name, colour}]}]` from every live Page's presence folder. Called when the Pages panel opens, then every 10 s while it is open. |

New errors: `page_not_found`, `page_in_trash`, `last_page`, `too_many_pages`, `too_large_to_duplicate`. Each has an English and a Spanish message in the front end, as every error does.

### Time and size

`add_page` copies at most 5,000 Elements with one `INSERT … SELECT` in one write, as `duplicate_board` does today. That fits the 30 s limit with room to spare. The Layout rule (section 9) reads the source rows in Python, because it needs each Element's Lock and each Arrow's ends. At 5,000 Elements the rows are about 1 to 2 MB, read once. The "Starts with N locked elements" count comes from the elements the browser already holds, not from a call.

`page_presence` reads at most 100 small folders. It runs only while someone has the panel open, so it never slows `pull`.

### Housekeeping

Housekeeping also deletes Pages whose `page_deleted_at` is more than `TRASH_DAYS` old: their elements, rounds and votes, then the row. A head row whose own Page was deleted is kept while the board lives; only its elements go.

## 9. Modules

Two deep modules carry almost all of the new behaviour. The calls stay thin.

### `core/pages.py`: finding the Page

The seam is where a call turns `board_id` and `page_id` into "the row to work on, and the caller's role". Today `core/caller.board_role` does half of that. The new module takes it over:

```python
def open_page(conn, caller, board_id, page_id=None, default="head",
              allow_trash=False, touch=True) -> Page
# Page(role, board_id, row_id, name, date, position)
#   board_id: the head row; row_id: the row whose elements, versions and rounds to use.
#   default: "head" (pull, sync, votes) or "open" (get_board, read_board_text: the default-Page rule).
#   Fails: not_member, not_found, board_in_trash, page_not_found, page_in_trash.
```

Behind it: finding the head row, the members row and the owner on the head row, the board's Trash, the Page's Trash, a Page that belongs to another board, and the default-Page rule. Every canvas call does `p = pages.open_page(...)` and then uses `p.row_id` where it uses `board_id` today. `board_role` stays for the calls about the board itself (members, rename, Trash), and resolves to the head row.

Deletion test: without this module, each of about twelve calls would repeat the head-row lookup and the two kinds of Trash. A mistake in one would let a guest into a Page of a board they are not on.

Tests go through the interface: a guest on board A asking for a Page of board B gets `not_member`; a Page in Trash gets `page_in_trash`; the default rule with Pages dated past, today and future, undated Pages, and ties; the head row's own Page deleted while others live.

### `core/layout.py`: what a new Page starts from

A pure function, with no database, so it is tested with plain lists:

```python
def starting_elements(elements, start_from) -> list
# elements: the source Page's live elements, as model.join gives them.
# start_from: "layout", "copy" or "empty".
# Returns the elements to copy, unchanged (same ids, same z, same Lock).
```

Behind it: the Lock rule and which Arrows to keep. When Phase 2 adds new Element types (images, drawings), they follow the Lock rule with no change here.

`add_page` reads the source rows, calls `starting_elements`, and writes the result. The browser uses the same rule (in `gui/pages.js`) only to show the count.

### Front end

- **`gui/pages.js`** (no DOM, tested under node): the default-Page rule (the same rule as the server, for links), labels ("9 Dec 2026 · Retro", "Page 3"), the Layout count, and which panel actions a role sees.
- **`gui/nav.js`**: `boardSearch` and `pickStart` learn `page`.
- **`gui/ui/pages.js`**: the Pages panel and the "New page" dialog, with Pana design system components only: SideNav and Drag for the panel, Dialog, RadioList for "Start from", DateInput for the date, Selector for the phone view (`docs/pana-platform.md`, section 6).
- **`gui/app.js`**: switching Pages is "close the board, open the board with this `page_id`". It reuses the code path that already exists for opening a board, so sync, presence, undo and voting start clean with no new code.

## 10. Pana

- **`read_board_text`** names the Page it read and lists the board's Pages, so Pana can say "This board has 6 pages; the latest dated one is 9 Dec".
- **`add_page`** is open to Pana like any other call, within the caller's role.
- **`SKILL.md`** gains a short recipe: "Start next week's retro on Team retro" means `add_page` with `start_from: layout` from the default Page, dated the day of the meeting, with the same name.
- **On a schedule.** A person can ask their Pana: "Every Monday at 9, add this week's retro page to Team retro." Pana's routines call `add_page`. Nothing in Pizarra knows about schedules. Routines on the Host already call the Host's own tricks while the owner is offline (`docs/pana-platform.md`, confirmed); whether a Guest's routine can call a shared trick is open question 1.
- **Summaries.** "Summarise the last three retros" reads three Pages with `read_board_text` and `page_id`.

## 11. What changes in the other documents

When Juan agrees:

| Document | Change |
|---|---|
| `GLOSSARY.md` | Page and Layout are in. When Phase 2 is built: change Board, Element, Arrow, Section, Board version and Voting round (section 4). |
| `pizarra-product.md` | Section 3: the Page rows in the roles table. Section 6.7, "Board list": the card's page count. Section 7.1: the "Pages" row gets this behaviour. Section 7.7: a note that a Page's Layout can be saved as a template. Phase 3: rows "Move to page" and "Close page". Section 10 (master list): "Pages, link to page" (Phase 2), "Move to page" (Phase 3). Section 11: risk 10 now also limits Pages. |
| `pizarra-tech.md` | Data model: Pages as `boards` rows. Roles per call: the six new calls. |
| `pizarra-backend.md` | Section 4: migration 005. Section 10: the new and changed calls. Section 11: finding the role through the head row. Section 12: the new errors. Section 13: the new limits. Section 14: housekeeping of Pages. Section 15: the tests in section 12 here. |
| `pizarra-frontend.md` | The Pages panel, the dialog, links, the phone view, the Trash rows and the new strings. |
| `pizarra-plan.md` | A Phase 2 step for Pages, with its "Done when". |
| `docs/mockups/` | The panel and the dialog on the canvas, then copied here. |
| `docs/adr/0001-pages-are-board-rows.md` | Written. |

## 12. Tests

- **`core/layout.py`**: unlocked Elements of every type dropped; locked ones of every type kept, with their Lock; an unlocked Arrow between two locked Elements kept; an Arrow with an end on a dropped Element dropped; a free Arrow kept only if locked, a half-free Arrow kept if its attached end is kept; locked tables keep their cells; "copy" keeps all; "empty" keeps none; ids and z unchanged.
- **`core/pages.py`**: the cases in section 9.
- **Calls**: `add_page` per role (viewer refused); `add_page` at `MAX_PAGES`; `add_page` places the Page after its source; `move_page` to first, middle and last, and renumbering; `delete_page` refuses the last Page and refuses an editor; `restore_page` past `TRASH_DAYS`; `list_boards` shows one card per board with the right count and `updated_at`; `rename_board` changes every row; `duplicate_board` copies every Page in order and refuses above `MAX_DUPLICATE_ELEMENTS`; `page_presence` refuses a non-member.
- **Isolation**: a `sync` on one Page does not change another Page's Board version; a Voting round on one Page does not block a round on another; presence on one Page is not seen in another Page's `pull`; `pages_version` moves on add, rename, move, delete and restore, and not on an Element change.
- **Upgrade and rollback**: migration 005 on a copy of a 0.13.x database keeps every board as one Page; a 0.13.x browser that keeps polling `pull` without `page_id` keeps working on the head row.
- **Housekeeping**: a Page past its days goes, with its elements and rounds; a board deleted for good takes its Pages.
- **Timing on the host**: `duplicate_board` at several sizes, to set `MAX_DUPLICATE_ELEMENTS`.
- **Front end**: `gui/pages.js` rules under node; an end-to-end flow: open a board, add a Page from the Layout, see the unlocked stickies gone and the locked frame kept, reorder by drag, switch back, open a link to a Page.
- **Pana**: a `SKILL.md` contract test for the "next week's retro" recipe.

## 13. Open questions

1. **A Guest's routine.** Can a routine on a Guest's Pana call a trick shared with them (`add_page` on the Host's Pizarra)? Routines on the Host calling the Host's own tricks are confirmed. Ask Pana before Phase 2 starts, and write the answer in `docs/pana-platform.md`.
2. **`MAX_DUPLICATE_ELEMENTS`.** Set from a timing on the host (section 12).
3. **Storage.** Open platform risk 10 decides whether `MAX_PAGES` stays at 100.

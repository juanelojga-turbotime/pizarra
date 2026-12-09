# Meetings inside a board (proposal)

Status: proposal for Juan, 9 Dec 2026. Design only: nothing is built, and no other document has changed yet. When Juan agrees, this proposal goes into `GLOSSARY.md`, `pizarra-product.md`, `pizarra-tech.md`, `pizarra-backend.md`, `pizarra-frontend.md` and `pizarra-plan.md` (section 11 lists what changes where), and then this file is deleted.

Phase: Phase 2. It takes the place of the "Pages" row in `pizarra-product.md`, section 7.1, and of the row in the master list (section 10) ("Pages, move to page, link to page").

Juan's decisions of 9 Dec 2026, from the questions in the session:

- Design it now. Build it later (Phase 2), not before the pilot.
- A new meeting asks each time what to start from. The first choice is the layout of a meeting you pick.
- Owner, admin and editors add and rename meetings. Only the owner and the admin delete one.
- One proposal first, then into the documents.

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

A team holds the same meeting again and again: a retro every week, a planning every two weeks. Each time they want the same layout: the same sections, titles and instructions. They want new stickies, and they want last week's meeting kept next to this one for reference.

Today Pizarra offers two ways, and neither fits:

- **Duplicate board.** It makes a new board each week. The copy has no members, so the owner adds the team again. Last week's stickies come along and must be deleted by hand. The board list fills with "Retro 2 Dec", "Retro 9 Dec" and so on.
- **Copy and paste between boards.** The same, by hand.

What Juan wants: one board, "Team retro", with the meetings inside it.

## 2. How FigJam does it

FigJam has no "meeting" feature. Its help pages give three ways (read on 9 Dec 2026):

- **Pages.** A FigJam file can have many pages. Each page is a separate board. Figma's help suggests one page per recurring meeting, to keep boards small and quick to load. "Duplicate page" copies the page **with all its content**, so last week's stickies come along. Voting sessions, cursor chat and AI stay on the page where they started. Pages need a paid plan.
- **A "template" section in the file.** The meeting guide suggests keeping a clean copy of the core sections in the same file and copying it each week.
- **Publish as a template** (Share, then Publish), for the team or the organisation. A new file starts from it, or it is added to a board that already has content.

So FigJam's answer for recurring meetings is pages plus copying by hand. Pizarra can do better in two ways. "New meeting" leaves out last week's stickies on its own. And your Pana can add the meeting for you on a schedule.

Sources: [Create and manage pages in FigJam](https://help.figma.com/hc/en-us/articles/24005082123159-Create-and-manage-pages-in-FigJam), [Find and use FigJam templates](https://help.figma.com/hc/en-us/articles/1500004414082-Find-and-use-FigJam-templates), [Create your first meeting board in FigJam](https://help.figma.com/hc/en-us/articles/14942424871575-Create-your-first-meeting-board-in-FigJam).

## 3. The idea in one paragraph

A **Board** holds one or more **Meetings**. Each Meeting is its own endless canvas, with its own Elements, Board versions and Voting rounds. Members, Roles, the Owner and the board's name belong to the Board, so they apply to every Meeting. A board with one Meeting looks exactly like a board today: the meeting picker shows only after a second Meeting is added. "New meeting" starts from the layout of a Meeting you pick (default: the latest), from a full copy, or from nothing. Old meetings stay, so the team can look back at them.

## 4. Words

These go into `GLOSSARY.md` when Juan agrees. `GLOSSARY.md` stays the place for words only; the rules are in section 6.

**Meeting** (new):
One dated canvas inside a **Board** that holds its own **Elements**. A Board has one or more Meetings. **Members**, **Roles** and the **Owner** belong to the Board and apply to every Meeting in it.
_Avoid_: Page, version, session, iteration, sprint, instance, copy

**Layout** (new):
The part of a **Meeting** that a new Meeting can start from: every **Element** except stickies, plus stickies that carry a **Lock**.
_Avoid_: Template, skeleton, structure, frame

Changed words:

- **Board**: "One whiteboard: one or more **Meetings** under one name, with one set of **Members**. It lives on its **Host**'s Pana." The avoid list keeps "page".
- **Element**: "One thing placed on a **Meeting** ...".
- **Board version**: counted per **Meeting**: "A number that goes up by one each time a batch of changes is saved to a **Meeting** ...". The name stays "Board version", so the code and the sync documents do not change their word.
- **Voting round**: "A time on one **Meeting** ...". One round at a time per Meeting.
- **Section**, **Lock**, **Selection lock**: no change in meaning. A Section is in one Meeting.

Words to watch:

- **Not "version".** Juan spoke of "versions" of a board for each meeting. "Board version" already means the change counter, and "Release" means a published version of the code. A Meeting is never called a version.
- **Not "session".** "Session" alone is on the Voting round's avoid list.
- **Not "page".** FigJam's word, and already on the Board's avoid list. A Meeting is close to a FigJam page, but it carries a date and copies only the Layout.
- **Boards that are not meetings.** A roadmap or a brainstorm board has no meetings. That is fine: with one Meeting the word never shows. It shows only once someone presses "New meeting". See open question 1.

## 5. What people see and do

### On the board

The board's name menu (top left) shows the open Meeting under the board's name, once the board has two or more:

```
┌───────────────────────────────────┐
│ Team retro                ▾       │
│ 9 Dec 2026 · Retro        ▾       │  ← meeting picker (Selector)
└───────────────────────────────────┘

Meeting picker, open:
  ✓ 9 Dec 2026 · Retro
    2 Dec 2026 · Retro
    25 Nov 2026
  ───────────────
  + New meeting…
  Rename this meeting…
  Delete this meeting…      (owner and admin only)
```

- With one Meeting, the name menu has "New meeting…" and no picker.
- Switching to another Meeting reloads the canvas like opening another board: a fresh `get_board`, an empty undo history, new presence. Changes not yet sent are sent first, as when you leave a board today.
- Others in the same board but another Meeting do not show on your canvas. Phase 2 may add "2 people are in 9 Dec" in the picker (open question 4).

### "New meeting" dialog

```
New meeting
  Date      [ 16 Dec 2026 ]          default: today
  Name      [ Retro        ]          optional; default: the name of the meeting it starts from
  Start from
    (•) The layout of  [ 9 Dec 2026 · Retro ▾ ]   default: the latest meeting
    ( ) A full copy of [ 9 Dec 2026 · Retro ▾ ]
    ( ) An empty board
                                   [ Cancel ]  [ Create ]
```

- "The layout of" copies the Layout of the chosen Meeting (section 6) and nothing else. This is the choice for a retro.
- "A full copy of" copies every live Element, like FigJam's "Duplicate page". Votes never come along.
- After "Create", the new Meeting opens for everyone who clicks it in the picker. People already in another Meeting stay where they are.
- Strings in English and Spanish, as every other dialog.

### The board list

- One card per Board, as today. A board with two or more Meetings shows "6 meetings · latest 9 Dec" on its card.
- "Updated" on the card is the latest change in any of its Meetings.

### Links

A link to a board can name a Meeting: `?board=<id>&meeting=<id>`. Without `meeting`, the board opens on its default Meeting (section 6). A link to a Meeting that is gone opens the default Meeting with a notice "That meeting is not available."

### Phone view

The read-only phone view shows the meeting picker without "New meeting", "Rename" or "Delete".

### Trash

- "Delete this meeting…" asks first: "Delete the meeting of 2 Dec 2026? It goes to Trash for 15 days." Then a toast with "Undo".
- Trash lists deleted Meetings next to deleted Boards: "2 Dec 2026 · Retro, in Team retro". Restore brings it back into its Board. After 15 days housekeeping deletes it for good, as with boards.
- The last live Meeting of a Board cannot be deleted. The menu shows "Delete this meeting…" greyed out with the hint "Delete the board instead."
- A Board in Trash takes all its Meetings with it. Restoring the Board brings back the Meetings that were live when it was deleted.

## 6. Rules

### The Layout

The Layout of a Meeting is every live Element that is not a sticky, plus every sticky that carries a Lock. So:

| Kept | Left out |
|---|---|
| Sections, shapes, text boxes, tables (with their cell text) | Stickies without a Lock |
| Stickies with a Lock (the facilitator's instructions, such as "Rules: one idea per sticky") | Votes and vote results (they belong to Voting rounds, which never copy) |
| Arrows whose two ends are kept, or free | Arrows with an end on a left-out Element |

- **Why the Lock.** In a retro the facilitator locks the frame and the instruction notes so nobody moves them by accident. The Lock already tells "this is part of the frame" apart from "this is what people said". No new mark is needed.
- **Why arrows are dropped, not left with a free end.** Copy and paste gives a free end (product 6.1), because the person picked what to copy. Here the person did not pick: an arrow pointing at nothing would look like a mistake.
- **Locks are kept.** Copied Elements keep their Lock, so next week's frame is locked too. (Copy and paste removes the Lock; this is different on purpose.)
- **Same ids.** Copied Elements keep their ids, as `duplicate_board` does today, so arrows still point at the right Elements. Ids are unique per Meeting, not per Board.
- **Tables keep their text.** An "Action items" table carries over, so the team can review last week's actions. To start a table empty, leave it out and add it again. See open question 2.

### The default Meeting

When a board opens without a `meeting` in the link, it opens on the Meeting with the latest date that is not after today. If every Meeting is dated in the future, it opens on the earliest. Ties go to the Meeting created last.

So a facilitator can prepare next week's Meeting on Friday, and the team still lands on this week's until the day comes.

### Dates and names

- Every Meeting has a date (a day, no time) and an optional name of up to 100 characters (`MAX_NAME`, as board names).
- The picker shows "date · name", or just the date. Dates are shown in the reader's language: "9 Dec 2026", "9 dic 2026".
- Two Meetings may share a date (two workshops on one day). The name tells them apart.
- Existing boards get one Meeting each, dated the day the board was created, with no name.

### Roles

| Action | Admin | Owner | Editor | Viewer |
|---|---|---|---|---|
| See every Meeting and switch between them | yes | yes | yes | yes |
| Add a Meeting | yes | yes | yes | no |
| Rename a Meeting, change its date | yes | yes | yes | no |
| Delete and restore a Meeting | yes | yes | no | no |

- Adding a Meeting is a change to the board's content, not a new board, so it needs no manager mark.
- Members are the Board's: adding a member to "Team retro" adds them to every Meeting in it, past and future.

### Other features, per Meeting

- **Voting rounds** belong to one Meeting. Two Meetings of one board may each run a round at the same time.
- **Element limit.** 5,000 live Elements per Meeting (the limit was per board). See limits in section 7.
- **PNG export** exports the open Meeting. The file name is "Team retro – 9 Dec 2026.png".
- **Undo and redo** belong to the open Meeting. Switching Meetings empties the history, as switching boards does.
- **Copy and paste** between Meetings works as between boards today (same tab, same host).
- **Duplicate board** copies the open Meeting only, as the first Meeting of the new board, with no members. See open question 3.

## 7. Data

### The storage decision

Each Meeting is stored as one row of the `boards` table. The board's first row (the **head row**) also holds the board's name, owner and members. Every other Meeting of that board is a row whose `meeting_of` names the head row.

Why: everything that works on a canvas today is keyed by `boards.id`: elements, Board versions, the floor version, the element count, voting rounds, presence folders, `get_board`, `pull`, `sync`, `read_board_text` and server-side placement. If a Meeting is a `boards` row, all of that works per Meeting with no change. Only three things learn about the head row: finding the caller's role, the board list, and Trash.

Options we did not take:

- **A `meeting_id` column on `elements` and `vote_rounds`.** Every query in `hot.py`, `changes.py`, `votes.py`, `readtext.py` and `place.py` would need a new filter. The Board version would be shared by all Meetings, so one Meeting's changes would wake every other Meeting's polls. And 5,000 elements per board would have to cover a year of retros.
- **A new `meetings` table with its own canvas columns.** `elements.board_id` references `boards(id)` with foreign keys on, so the elements of a new Meeting need a `boards` row anyway. Moving the canvas columns would break the "additive only" rule for migrations.

This is a decision for an ADR (`docs/adr/0001-meetings-are-board-rows.md`) when the proposal is agreed: it is hard to undo, it will surprise a reader ("why is a meeting a row in `boards`?"), and there were real options.

### Migration `005_meetings.sql`

Additive only, like every migration.

```sql
-- Meetings inside a board (docs/proposals/meetings.md). Additive only.
-- A Meeting is a boards row. The head row (meeting_of IS NULL) is the board:
-- name, owner, members and Trash; it is also the board's first Meeting.
ALTER TABLE boards ADD COLUMN meeting_of TEXT REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE boards ADD COLUMN meeting_date TEXT;         -- 'YYYY-MM-DD'; null: the day of created_at
ALTER TABLE boards ADD COLUMN meeting_name TEXT NOT NULL DEFAULT '';
ALTER TABLE boards ADD COLUMN meeting_deleted_at INTEGER; -- this Meeting is in Trash
CREATE INDEX meetings_of_board ON boards (meeting_of);
```

- **Existing boards** need no data change: each is a head row with no other Meetings, dated the day it was created.
- **`name` on a meeting row** is set to the board's name, so the `NOT NULL` column holds something sensible. Renaming a board updates every row's `name`. The board's name is always read from the head row.
- **Members and owner** live on the head row only. Meeting rows have no `members` rows and a null `owner_id`.
- **The head row's own Meeting can be deleted** (`meeting_deleted_at`) while the board stays live, as long as another Meeting is live. `deleted_at` on the head row still means "the whole board is in Trash".
- **Deleting a board for good** deletes its head row; `ON DELETE CASCADE` on `meeting_of` takes the Meeting rows, and their elements, votes and rounds go by their own cascades.

### Rolling back to 0.13.x

The old code does not know `meeting_of`. After a rollback:

- Guests see only head rows, because meeting rows have no `members` rows. They lose sight of the extra Meetings until the new code is back, but nothing is lost.
- The admin sees each extra Meeting as a board of its own, named like the board. Opening and editing it works. That is acceptable for a rollback.

### Limits (`core/limits.py` and `gui/limits.js`)

```
MAX_MEETINGS = 100           # live Meetings per board
```

`MAX_ELEMENTS` stays 5,000, now per Meeting. A board with many Meetings uses more storage. This depends on open platform risk 10 ("How much storage a trick may use"). If storage turns out small, `MAX_MEETINGS` goes down.

## 8. Calls

### Changed calls

All calls that work on a canvas take an optional `meeting_id` next to `board_id`: `get_board`, `pull`, `sync`, `read_board_text`, `start_vote`, `end_vote`, `vote`, `clear_vote_results`, and the Pana placement in `sync`.

- With `meeting_id`, the call works on that Meeting. It must be a live Meeting of that board, else `meeting_not_found`.
- Without it, `get_board` and `read_board_text` use the default Meeting (section 6). `pull`, `sync` and the voting calls use the head row, which is what a 0.13.x browser still open during an upgrade expects.
- `get_board` adds `meetings` to its first page: `[{id, date, name, element_count, updated_at}]`, live ones only, newest date first, and `meeting_id`, the one it opened. The browser needs no separate call to fill the picker.
- `list_boards` lists head rows only. Each board gains `meeting_count`. `updated_at` and `element_count` cover all live Meetings.
- `list_trash` also lists deleted Meetings: `{kind: "meeting", board_id, meeting_id, board_name, date, name, deleted_at, days_left}`. It lists Meetings of live boards only; a board in Trash is listed once, as a board.
- `rename_board` writes the name on every row of the board.
- `duplicate_board` takes an optional `meeting_id` (default: the default Meeting) and copies that Meeting only.

### New calls

| Call | Kind | Input | Minimum role | Does |
|---|---|---|---|---|
| `add_meeting` | event | `board_id`, `date`, `name`, `start_from`: `layout`, `copy` or `empty`, `from_meeting_id` (for `layout` and `copy`) | editor | Adds a Meeting row and copies Elements as `start_from` says, in one write. Returns the new Meeting. |
| `set_meeting` | event | `board_id`, `meeting_id`, `date`, `name` | editor | Changes the date and the name. |
| `delete_meeting` | event | `board_id`, `meeting_id` | owner | Puts the Meeting in Trash. Refuses the last live one (`last_meeting`). |
| `restore_meeting` | event | `board_id`, `meeting_id` | owner | Takes it out of Trash. Refuses past its days, like `restore_board`, and when the board already has `MAX_MEETINGS` live Meetings. |

New errors: `meeting_not_found`, `meeting_in_trash`, `last_meeting`, `too_many_meetings`. Each has an English and a Spanish message in the front end, as every error does.

### Time and size

`add_meeting` copies at most 5,000 Elements with one `INSERT … SELECT` in one write, as `duplicate_board` does today. That fits the 30 s limit with room to spare. The layout rule (section 9) reads the source rows in Python, because it needs each Element's type, Lock and arrow ends. At 5,000 Elements the rows are about 1 to 2 MB, read once.

### Housekeeping

Housekeeping also deletes Meetings whose `meeting_deleted_at` is more than `TRASH_DAYS` old: their elements, rounds and votes, then the row. A head row whose own Meeting was deleted is kept while the board lives; only its elements go.

## 9. Modules

Two deep modules carry almost all of the new behaviour. The calls stay thin.

### `core/meetings.py`: finding the Meeting

The seam is where a call turns `board_id` and `meeting_id` into "the row to work on, and the caller's role". Today `core/caller.board_role` does half of that. The new module takes it over:

```python
def open_meeting(conn, caller, board_id, meeting_id=None, default="head",
                 allow_trash=False, touch=True) -> Meeting
# Meeting(role, board_id, row_id, date, name)
#   board_id: the head row; row_id: the row whose elements, versions and rounds to use.
#   default: "head" (pull, sync, votes) or "today" (get_board, read_board_text).
#   Fails: not_member, not_found, board_in_trash, meeting_not_found, meeting_in_trash.
```

Behind it: finding the head row, the members row and the owner on the head row, the board's Trash, the Meeting's Trash, a Meeting that belongs to another board, and the default-Meeting rule. Every canvas call does `m = meetings.open_meeting(...)` and then uses `m.row_id` where it uses `board_id` today. `board_role` stays for the calls about the board itself (members, rename, Trash), and resolves to the head row.

Deletion test: without this module, each of about twelve calls would repeat the head-row lookup and the two kinds of Trash. A mistake in one would let a guest into a Meeting of a board they are not on.

Tests go through the interface: a guest on board A asking for a Meeting of board B gets `not_member`; a Meeting in Trash gets `meeting_in_trash`; the default rule with Meetings dated past, today and future; the head row's own Meeting deleted while others live.

### `core/layout.py`: what a new Meeting starts from

A pure function, with no database, so it is tested with plain lists:

```python
def starting_elements(elements, start_from) -> list
# elements: the source Meeting's live elements, as model.join gives them.
# start_from: "layout", "copy" or "empty".
# Returns the elements to copy, unchanged (same ids, same z, same Lock).
```

Behind it: what counts as a sticky, the Lock exception, and dropping arrows with an end on a left-out Element. When Phase 2 adds new Element types (images, drawings), only this module decides whether they belong to the Layout.

`add_meeting` reads the source rows, calls `starting_elements`, and writes the result.

### Front end

- **`gui/meetings.js`** (no DOM, tested under node): the default-Meeting rule (the same rule as the server, for the link), the picker's order and labels ("9 Dec 2026 · Retro"), and which picker actions a role sees.
- **`gui/nav.js`**: `boardSearch` and `pickStart` learn `meeting`.
- **`gui/ui/meetings.js`**: the picker in the name menu and the "New meeting" dialog, with Pana design system components only: Selector for the picker, Dialog, RadioList for "Start from", DateInput for the date (`docs/pana-platform.md`, section 6).
- **`gui/app.js`**: switching Meetings is "close the board, open the board with this `meeting_id`". It reuses the code path that already exists for opening a board, so sync, presence, undo and voting start clean with no new code.

## 10. Pana

This is where Pizarra beats FigJam for recurring meetings.

- **`read_board_text`** names the Meeting it read, and lists the board's Meetings, so Pana can say "This board has 6 meetings; the latest is 9 Dec".
- **`add_meeting`** is open to Pana like any other call, within the caller's role.
- **`SKILL.md`** gains a short recipe: "Start next week's retro on Team retro" means `add_meeting` with `start_from: layout` from the latest Meeting, dated the day of the meeting.
- **On a schedule.** A person can ask their Pana: "Every Monday at 9, add this week's retro meeting to Team retro." Pana's scheduled tasks call `add_meeting`. Nothing in Pizarra knows about schedules.
- **Summaries.** "Summarise the last three retros" reads three Meetings with `read_board_text` and `meeting_id`.

Whether Pana's scheduled tasks can call a trick's events is to be checked in `docs/pana-platform.md` before Phase 2 starts (open question 5).

## 11. What changes in the other documents

When Juan agrees:

| Document | Change |
|---|---|
| `GLOSSARY.md` | Add Meeting and Layout; change Board, Element, Board version and Voting round (section 4). |
| `pizarra-product.md` | Section 3: the Meeting rows in the roles table. Section 6.7, "Board list": the card's meeting count. Section 7.1: the "Pages" row becomes "Meetings inside a board", with this behaviour. Section 10 (master list): "Pages, move to page, link to page" becomes "Meetings, link to a meeting" (Phase 2) and "Move to meeting" (Phase 3, until then copy and paste). Section 11: risk 10 now also limits Meetings. |
| `pizarra-tech.md` | Data model: Meetings as `boards` rows. Roles per call: the four new calls. |
| `pizarra-backend.md` | Section 4: migration 005. Section 10: the new and changed calls. Section 11: finding the role through the head row. Section 12: the new errors. Section 13: the new limits. Section 14: housekeeping of Meetings. Section 15: the tests in section 12 here. |
| `pizarra-frontend.md` | The picker, the dialog, links, the phone view, the Trash rows and the new strings. |
| `pizarra-plan.md` | A Phase 2 step for Meetings, with its "Done when". |
| `docs/mockups/` | The picker and the dialog on the canvas, then copied here. |
| `docs/adr/0001-meetings-are-board-rows.md` | The storage decision in section 7. |

## 12. Tests

- **`core/layout.py`**: stickies dropped; locked stickies kept; Locks kept; arrows with an end on a dropped sticky dropped; arrows between kept Elements kept, with their ends; free arrows kept; "copy" keeps all; "empty" keeps none; ids and z unchanged.
- **`core/meetings.py`**: the cases in section 9.
- **Calls**: `add_meeting` per role (viewer refused); `add_meeting` at `MAX_MEETINGS`; `delete_meeting` refuses the last Meeting and refuses an editor; `restore_meeting` past `TRASH_DAYS`; `list_boards` shows one card per board with the right count and `updated_at`; `rename_board` changes every row; `duplicate_board` copies one Meeting.
- **Isolation**: a `sync` in one Meeting does not change another Meeting's Board version; a Voting round in one Meeting does not block a round in another; presence in one Meeting is not seen in another.
- **Upgrade and rollback**: migration 005 on a copy of a 0.13.x database keeps every board as one Meeting; a 0.13.x browser that keeps polling `pull` without `meeting_id` keeps working on the head row.
- **Housekeeping**: a Meeting past its days goes, with its elements and rounds; a board deleted for good takes its Meetings.
- **Front end**: `gui/meetings.js` rules under node; an end-to-end flow: open a board, add a Meeting from the layout, see the stickies gone and the sections kept, switch back, open a link to a Meeting.
- **Pana**: a `SKILL.md` contract test for the "next week's retro" recipe.

## 13. Open questions

1. **The word.** "Meeting" fits retros, plannings and workshops. It fits less well a board that is used for something else and later gains a second canvas, such as "Q1 ideas" and "Q2 ideas". Keep "Meeting", or pick a neutral word ("Round" is close to Voting round; "Edition" or "Sheet" are possible)? This proposal keeps "Meeting" because it is Juan's word and it shows only after "New meeting" is pressed.
2. **Tables in the Layout.** Keep their text (this proposal), or keep the header row and empty the other rows? Emptying fits a "this week's actions" table; keeping fits "actions we carry over".
3. **Duplicate board.** Copy only the open Meeting (this proposal, so a team can hand its retro layout to another team), or copy every Meeting?
4. **Presence across Meetings.** Show in the picker who is in which Meeting ("2 people are in 9 Dec")? It reads the other Meetings' presence folders on each `pull`, which costs time on the call made every second. This proposal leaves it out.
5. **Pana on a schedule.** Can a Pana scheduled task call a trick event (`add_meeting`) for the person who set it up? Not in `docs/pana-platform.md` yet; ask Pana before Phase 2.
6. **Closing a Meeting.** Should an old Meeting become read-only, so nobody changes last week's retro by accident? FigJam has nothing like it. Today "lock all" does the job by hand. This proposal leaves it out.

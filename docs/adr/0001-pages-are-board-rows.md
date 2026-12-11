# A Page is a row of the `boards` table

Decided 9 Dec 2026, for Phase 2 (Pages inside a board). Not built yet.

Each Page of a Board is stored as one row of the `boards` table. The Board's first row, the head row, also holds the Board's name, Owner and Members; every other Page is a row whose `page_of` names the head row, with its own `page_name`, `page_date`, `page_position` and `page_deleted_at`. We did it this way because everything that works on a canvas is keyed by `boards.id`: Elements, Board versions, the floor version, the element count, Voting rounds, presence folders, `get_board`, `pull`, `sync`, `read_board_text` and server-side placement. With a Page as a `boards` row, all of that works per Page unchanged. Only finding the caller's Role, the board list, Trash and Duplicate board need to know about the head row.

## Considered Options

- **A `page_id` column on `elements` and `vote_rounds`.** Every query in `hot.py`, `changes.py`, `votes.py`, `readtext.py` and `place.py` would need a new filter, and the Board version would be shared by every Page, so an edit on one Page would wake the polls of people on every other Page.
- **A new `pages` table holding the canvas columns.** `elements.board_id` references `boards(id)` with foreign keys on, so each Page would need a `boards` row anyway, and moving the canvas columns breaks the "additive only" rule for migrations.

## Consequences

- A `boards` row is not always a Board: code that lists Boards must read head rows only (`page_of IS NULL`).
- After a rollback to code that does not know `page_of`, the Admin sees each extra Page as a separate board; Guests see only head rows. Nothing is lost.

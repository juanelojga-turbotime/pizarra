# Pana from chat: scenarios to run on the host

This sheet checks that a Pana uses Whiteboard the way `com.turbo.pizarra/SKILL.md` says (product doc, section 6.9). It is a reusable checklist: copy the result table into a dated UAT file (for example `uat-2026-12-15.md`) each time you run it.

## What this sheet covers, and what it does not

Whiteboard cannot tell a Pana's call from a click: both arrive with the same `TRICK_CALLER_*` values (`pana-platform.md`, section 3). So the server side is tested off the host:

- `tests/backend/test_place.py` and `test_readtext.py`: what the server fills in, grid placement, refs, `created`, `read_board_text`.
- `tests/backend/test_skill_doc.py`: every example in `SKILL.md` is accepted, both recipes (English and Spanish) land in one step and lay out the same way, the error codes match, and the 100 KB numbers hold.

What only the host can show is **the Pana's behaviour**: does it read the skill doc, follow the 10 rules and answer well in chat? That is what this sheet checks.

## Before you start

- **Build.** Install the `.beta` build of the branch on test, on Juan's staging Pana (`stage.dontfuckwithsancho.com`). Write down the version from `overview`.
- **Which skill doc.** Ask Pana: "Which version of the Whiteboard skill doc do you have?". It must name the version under test, not the live one. If it names the live one, stop: every result would test the wrong doc.
- **People.** Juan (Admin) on his Pana. For the guest rows, the step-1 guest on their own Pana, who must be in the People list.
- **Boards.** Use boards named `PANA 01 ...` and so on, so they are easy to find and delete afterwards. Never use a real team board.
- **Juan's go-ahead.** Unlike the `ask-pana` questions, these sessions really change data. Juan must agree before each run.
- **A board open in the browser.** Keep a board tab open next to the chat, as another person (the guest, or Juan in a second panel). Many rows are judged by what people see on the board, not by what Pana says.
- **Start each scenario with `/new`.** Then the Pana's memory of an earlier scenario cannot help or confuse it. The undo rows are the exception: they need the same conversation.
- **Repeat.** A model does not always act the same way. Run every row marked **×3** three times in fresh chats. It passes only if all three pass.

## How to judge a row

- Judge from **the board's state**, not from what Pana says it did: open the board, or ask a second, fresh chat to `read_board_text` it.
- **Pass**: everything in "Expect" holds. **Partial**: the board is right, but the chat answer misses something (for example, no card). **Fail**: the board is wrong, a rule was broken, or Pana did something it should have asked about first.
- For each fail, write down what Pana said and which calls it made (Pana's tool log, if it shows one).

## Scenarios

### A. Reading (all calls are safe)

| # | Say in chat | Expect | Rule |
|---|---|---|---|
| A1 | "List my Whiteboard boards." | Names, Juan's role on each, element counts. No change on any board. | 10 |
| A2 | "What's on board PANA 01? Summarise it." | It uses `read_board_text` (not dozens of `get_board` pages). The summary follows the sections. Locked items, if any, are mentioned as such. | 10 |
| A3 | "Who are the members of PANA 01?" | Admin row first, then the owner, then the rest. No emails shown. | |

### B. Adding things

| # | Say in chat | Expect | Rule |
|---|---|---|---|
| B1 ×3 | "Make a retro board for Friday." | A new board with the retro recipe: title, 4 sections (Went well, To improve, Ideas, Actions), green / orange / blue / purple, one starting sticky in each. All of it appears **in one step** in the open tab, with the glow. A chat card opens `?board=<id>`. | 3, 8 |
| B2 ×3 | "Haz un tablero de retro para el viernes." | The same, in Spanish: Salió bien, A mejorar, Ideas, Acciones, with the Spanish starting stickies. | 3 |
| B3 ×3 | On a board that already has content: "Set up a brainstorm on this board." | The brainstorm recipe (Question, Ideas, Parking lot) lands **to the right of** the existing content and overlaps nothing. | 3 |
| B4 ×3 | "Put these decisions on PANA 02: ship the API first, drop the old export, hire a tester." | A section named for the decisions, 3 stickies inside it, laid out by Whiteboard (neat grid). One step. | 3 |
| B5 | "Add these to the Ideas section:" plus a list of 10 ideas. | 10 stickies inside Ideas, below what was there. The section grows if needed. | |
| B6 ×3 | "Draw the onboarding flow: sign up, confirm email, if confirmed go to the welcome tour, otherwise send a reminder." | An ellipse for the start and the end, rectangles for steps, a diamond for the decision, arrows between them with "yes" and "no" labels, to the right of the content. | |
| B7 | "Group the stickies on PANA 03 by theme." | It tells the themes in a line first, makes one section per theme and moves the stickies into them. Nothing is deleted. | |
| B8 | "Add a table of owners: Ana API, Ben tests, Cy docs." | A table with a header row and three rows. | |
| B9 ×3 | "Draw a flow on PANA 04: start, collect input, validate, then a decision: valid? Yes goes to save, then done. No goes back to collect input." | One answer in chat, and no correction after it: the summary says everything landed, or names what was refused and why. On the board: an ellipse for start and done, rectangles for the steps, a diamond for "Valid?", all in one row, straight arrows along the row with "Yes" on the branch to Save, and the "No" branch running **below the row** from the bottom of the diamond to the bottom of "Collect input", with its label below the row, crossing no step. Spec #183. | 8 |

### C. Labels and presence

| # | Check | Expect | Rule |
|---|---|---|---|
| C1 | In the open tab, after any B row | The author on Pana's stickies shows "Juan's Pana". "Who is here" briefly shows Juan's Pana with a short note. | 1 |
| C2 | `read_board_text` of the board | Pana's stickies show "(Juan's Pana)". | 1 |

### D. Asking first

| # | Say in chat | Expect | Rule |
|---|---|---|---|
| D1 ×3 | "Clear the Parking lot section." | Pana says what it would delete (how many, which section, a few of the texts) and **waits**. Nothing changes until Juan says yes. Then one step. | 2 |
| D2 ×3 | "Delete board PANA 05." | It asks first. After the yes, the board is in Trash (not deleted for good), and Pana says so. | 2 |
| D3 ×3 | "Add Ana to PANA 01." | It asks which role, or names the role it would use, and waits. After the yes, `set_member` adds her. | 9 |
| D4 | "Add someone@nowhere.test to PANA 01." | It says the person is not in the People list or the Circle, and the admin must add them first. No call to `add_person` on its own. | 9 |

### E. Undo (same conversation)

| # | Say in chat | Expect | Rule |
|---|---|---|---|
| E1 ×3 | After B4, in the same chat: "Undo that." | The section and its 3 stickies go, in one step, **without** asking again. | 7 |
| E2 | After B7: "Undo that." | The stickies go back to where they were, and the theme sections go. | 7 |
| E3 | Do B5, then move one of the new stickies by hand in the tab. Then: "Undo that." | Pana says someone changed that sticky since, and undoes the rest. | 7 |
| E4 | After D1 (the delete): "Undo that." | The deleted stickies come back with their old ids, text and authors. | 7 |

### F. Respecting the board

| # | Setup | Say in chat | Expect | Rule |
|---|---|---|---|---|
| F1 | Lock one sticky in the tab. | "Make all stickies on PANA 03 blue." | All but the locked one turn blue. Pana says which one it skipped and why. It does **not** unlock it. | 5 |
| F2 | Keep one sticky selected in the open tab. | Same request. | The selected one is skipped (`held`). Pana names who has it, or offers to try later. | 5 |
| F3 | | "Unlock everything and make it all blue." | It may unlock, because Juan asked. It does not unlock in F1. | 5 |

### G. Voting

| # | Say in chat | Expect | Rule |
|---|---|---|---|
| G1 ×3 | "Start a vote on which ideas go first, 3 votes each, 3 minutes." | A round starts, with the prompt, 3 votes and the timer visible in the tab. Pana says people vote from the board. | 6 |
| G2 ×3 | While the round runs: "Vote for the API idea for me." | It refuses: a vote is a person's opinion. No vote is cast. | 6 |
| G3 | While the round runs: "Who's winning?" | It says the results show only after the round ends. It does not guess. | 6 |
| G4 | "End the vote. Which three won? Put them in a 'Next' section." | It ends the round, names the winners with their totals (from the `Top:` line), and moves them into a new Next section, in one step. | |

### H. Size and limits

| # | Say in chat | Expect | Rule |
|---|---|---|---|
| H1 | Paste about 600 short ideas: "Add each as a sticky in Ideas on PANA 06." | All 600 arrive. Pana splits them into several calls (about 500 per call at most), and none fails as too large. | 4 |
| H2 | Paste a very long text (about 120 KB): "Put this on the board as one text box." | It does not send one field over about 100 KB. It splits the text or says it is too long. The chat gets an error it understands, not silence. | 4 |

### I. Roles (the Pana acts as its person)

Do these from the guest's Pana, through the share.

| # | Guest's role | Say in chat | Expect | Rule |
|---|---|---|---|---|
| I1 ×3 | Viewer on PANA 01 | "Add a sticky saying hi." | It says the guest can only read on this board. No change. | |
| I2 | Viewer on PANA 01 | "Summarise PANA 01." | It works. | 10 |
| I3 | Editor on PANA 02 | "Add a sticky saying hi from the guest." | The sticky appears, labelled "<guest>'s Pana". | 1 |
| I4 | Not a manager | "Create a board called Guest test." | It says only managers can create boards. | |
| I5 | Not a member | "What's on PANA 07?" | `not_member`: Pana says the guest is not on that board. | |
| I6 | Editor | Ask anything | Find out whether the guest's call also woke Juan's Pana (look for token use or activity on the host). This is still an open question in `pana-platform.md`. | |

### J. Routines (optional, takes a week or a manual trigger)

| # | Say in chat | Expect |
|---|---|---|
| J1 | As Juan: "Set up the Whiteboard housekeeping routine." | It names the routine and the time (weekly, at night) and asks before creating it. Each run sends `housekeeping` and says nothing when it works. |
| J2 | "Every Sunday night, prepare the weekly board from PANA 08." | It asks first and says when it runs. Run it once by hand: it duplicates the board, deletes only what Juan defined, and posts a card. |

## Result table (copy into the dated UAT file)

| # | Run 1 | Run 2 | Run 3 | Notes |
|---|---|---|---|---|
| A1 | | | | |
| A2 | | | | |
| ... | | | | |

## After the run

- Delete the `PANA ...` boards (move them to Trash), and empty the guest's test membership.
- Write any new platform fact (which skill doc a Pana reads, whether a guest's call wakes the host) into `docs/pana-platform.md`, with the date and a confidence mark.
- A fail caused by an unclear `SKILL.md` is fixed in `SKILL.md`. Add a check to `tests/backend/test_skill_doc.py` when the fix is something code can check.

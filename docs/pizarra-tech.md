# Pizarra: technical design for the MVP

Status: draft for Juan, 4 Dec 2026. No code yet.

This file says how the MVP is built. What the MVP does is in `pizarra-product.md`, section 6. If the two disagree about behaviour, the product document wins. The build prompts are not written yet.

It covers the MVP only. Section 11 lists what Phase 2 will add, so the MVP does not block it.

Platform facts come from `pana-platform.md`. Anything marked **unknown** there is marked the same here.

## 1. Build rules

Every build step follows these.

- Start from the Pana trick starter. Plain HTML, vanilla JS modules, the trick SDK. No framework and no build step.
- The board is drawn with Canvas 2D. Draw only what is on screen.
- Every control outside the canvas is a Pana design system component, used with its documented markup. No local restyling. See section 3.
- Every colour, space, radius, font size, shadow and motion value comes from a `--pana-*` token. No raw hex values, on the canvas or off it.
- Icons are Hugeicons only.
- Light and dark themes both work. Every state of every control is designed.
- The Pana app owns the frame. The trick shows no title heading, no back button, no close button and no chat box.
- All interface strings live in the `en` and `es` string files. Nothing is hard-coded.
- Back end: Python with SQLite, except the `sync` handler, which must not start Python.
- Every call checks the caller's email and role first, and refuses what the role does not allow.
- Every payload stays under 2 MB. Every handler finishes well inside 30 seconds.
- Each finished change is saved as a new version through Backstage: it opens a branch and a PR on the private repo, and Juan merges it.
- Excalidraw and FigJam are behaviour references only. Never copy their code or assets.

## 2. Parts of the trick

A trick is a folder:

| Part | What Pizarra puts there |
|---|---|
| Manifest | Name "Pizarra", an icon, and every query and event from section 7 with its field types. |
| Skill doc | How Pana uses Pizarra from chat. See section 9. |
| Install and uninstall scripts | Install creates the SQLite database and runs migrations. Uninstall leaves the data folder alone unless asked. |
| `gui/` | The screens: static HTML, JS modules, CSS, the string files, and `gui/design/` with the design system files. |
| Handlers | One script per query or event. |
| Data folder | `pizarra.db` (SQLite) and `presence/<board_id>.json`. Not versioned by Backstage. |

The GUI runs in an iframe in Pana's panel and talks to the handlers through the trick SDK. The exact SDK calls and the manifest format are **unknown** here; the trick starter is the source.

### GUI modules (suggested split)

- `app.js`: boot, language, theme, routing between the board list and a board. Reads `?board=<id>` on boot, treats it as untrusted, and looks the id up.
- `api.js`: one wrapper per query and event. Handles "refused" and "host offline".
- `store.js`: the board's elements in memory, by id, with versions.
- `sync.js`: the polling loop.
- `canvas/`: renderer, camera (pan and zoom), hit testing, one file per element type.
- `tools/`: one file per tool (select, hand, sticky, text, shape, arrow, pen, section, stamp, laser).
- `history.js`: undo and redo of my own changes.
- `ui/`: toolbar, options popover, context menu, members, voting, timer, templates, export, board list.
- `phone.js`: the participant view.
- `pdf.js`: PDF export.
- `strings/en.js`, `strings/es.js`.

## 3. Design system

- The design system is the Design System trick, id `com.turbo.paco-template`. Its `DESIGN.md` is the rule book and each component's README is its spec.
- A trick carries only the components it uses, in `gui/design/` (`pana.css`, `pana.js`, `fonts/`, `source.json`). They are added with the `studio design` command as `DESIGN.md` describes. Never edit `gui/design/` by hand.
- `studio check` must pass before each version is saved.
- Components the MVP needs: Button, ButtonGroup, IconButton, ToggleButton, ToggleButtonGroup, SegmentedControl, Dropdown, ContextMenu, Switch, TextInput, NumberInput, Selector, RadioList, Checkbox, Avatar, AvatarGroup, Badge, Card, List, Icon, AlertDialog, Dialog, BottomSheet, Popover, Tooltip, InfoTip, Toast, Banner, EmptyState, Skeleton, Spinner.
- Which component goes where is in `pizarra-product.md`, section 5.
- Dialog on wide screens, BottomSheet on narrow ones. AlertDialog for destructive confirmations. ContextMenu always has a matching Dropdown.

### The canvas is the one custom part

The design system has no canvas component, so the board is built new, from tokens.

- On boot, and whenever the theme changes, read the needed `--pana-*` tokens with `getComputedStyle` into a plain object. The renderer uses only that object.
- The sticky, shape and section palette is a fixed list of token names, not colour values. Elements store the token name, so a board looks right in both themes.
- Canvas text uses the design system's font families and sizes from the Type tokens.

## 4. Data model

SQLite in the data folder. Created on install, with numbered migrations.

```
boards(id, name, owner_email, created_at, version)
members(board_id, email, display_name, role)
    role: owner | facilitator | editor | viewer
elements(board_id, id, type, data_json, z, version, updated_by, updated_at, deleted)
templates(id, name, data_json, created_by, created_at, builtin)
voting(board_id, round_id, prompt, votes_per_person, state)
    state: open | revealed | closed
votes(board_id, round_id, element_id, email, n)
timer(board_id, state, ends_at, remaining_ms)
    state: idle | running | paused
```

- `boards.version` is a counter. Every accepted change takes the next number.
- `elements.version` is the board version at which the element last changed.
- `elements.deleted` is a flag, not a row delete, so a deletion can travel through `sync`.
- `elements.z` is a fractional index, so two people inserting between the same neighbours do not collide.
- `votes.n` allows several votes by one person on one element.
- `members.display_name` is typed in the members panel. It is used until the SDK is shown to give names.
- Presence is not in SQLite. It is in `presence/<board_id>.json`, written with a temp file and a rename so a reader never sees half a file.

### Element data

Common fields: `id`, `type`, `x`, `y`, `w`, `h`, `z`, `section_id`, `locked`, `author`.

| Type | Extra fields |
|---|---|
| `sticky` | `color` (token name), `wide` (boolean), `text`, `show_author` |
| `rect`, `ellipse`, `diamond` | `fill` (token name or none), `text` |
| `text` | `text`, `size` (small, medium, large), `fixed_width` |
| `freehand` | `points`, `color`, `thick` |
| `connector` | `from_id`, `to_id`, `from_anchor`, `to_anchor`, `from_point`, `to_point` (for a free end), `style` (straight, elbow), `label` |
| `section` | `name`, `color`, `hidden` |
| `stamp` | `kind` (up, down, star, question, check, initial), `on_id` (the element it sits on, if any) |

`text` is a string plus a list of marks: bold ranges, bullet lines, and links with their address.

## 5. Sync and presence

### One call does everything

`sync(board_id, since_version, changes, presence)`:

1. Check the caller's email and role.
2. Apply `changes` in one transaction. Each change is a full element. Refuse a change the role does not allow. Stamp accepted changes with the next board version.
3. Write the caller's presence into the presence file and drop entries older than 10 seconds.
4. Return the elements changed since `since_version`, the board version, everyone's presence, the timer, and the voting state.

If nothing changed and the caller sends no changes, return "no change" straight away, using only the version number.

### Rules inside sync

- **Last write wins per element.** A change replaces the stored element.
- **Viewers** may send presence only. Any element change from a viewer is refused.
- **Editors** may not change an element whose `locked` is true, or whose section is locked. They may not set `locked` or a section's `hidden`.
- **Hidden sections.** For a caller who is not a facilitator or the owner, elements whose `section_id` points to a hidden section are left out of the response. When a section is revealed, its elements are sent as changed. When it is hidden, the caller is told to drop them.
- **Votes.** While a round is `open`, the response carries only the caller's own votes. Counts are added only when the state is `revealed`.
- **Stamps** are ordinary elements. An editor may delete only stamps they authored.
- **Text lock.** Presence carries `editing: <element id>`. A change to that element's `text` from anyone else is refused while the lock is fresh. A lock is fresh for 5 seconds after its last renewal.

### Polling

| Situation | Interval |
|---|---|
| Normal | 1 second |
| Following a presenter | 500 ms |
| Tab hidden | 3 to 5 seconds |
| Host not reachable | Back off to 5 seconds, show the Banner, keep unsent changes in memory and send them when the host answers |

### Presence file contents

Per person: email, display name, colour, cursor position, `editing`, viewport when presenting, laser points, last seen. Plus one `presenter` field for the board.

### Smooth motion with a slow channel

- **Cursors.** Draw each cursor moving from its last position to the new one over the polling interval.
- **Presenter viewport and laser.** The presenter samples locally at 60 Hz and sends timestamped points with each sync. Followers render about 1.2 seconds behind and interpolate with a spline. The laser fades as a trail.

### The fast handler

`sync` is called about once a second by every open board. Python costs 30 to 50 ms just to start, so `sync` is written in the fastest runtime the host offers. Which runtime that is, is **unknown** and is chosen in the first test step of the build. It needs SQLite access and JSON.

### Undo

Kept in the browser, per person, as a list of inverse changes for that person's own actions. Undo sends the inverse through `sync` like any other change.

## 6. Roles

The full rights table is in `pizarra-product.md`, section 3. In handlers:

| Call | Minimum role |
|---|---|
| `sync` presence, `get_board`, `list_boards`, `list_templates`, `get_template` | viewer |
| `sync` element changes, `cast_vote`, `remove_vote` | editor |
| `sync` setting `locked` or `hidden`, `voting_control`, `timer_control`, `set_member`, `remove_member`, `save_template`, `delete_template` (own), `rename_board`, `duplicate_board` | facilitator |
| `create_board`, `create_board_from_template`, `delete_board` | owner |

- The owner is the email of the Pana the trick is installed on.
- `list_boards` returns only boards where the caller is a member.
- A facilitator cannot remove the owner or change the owner's role.
- PDF export happens in the browser. The button is shown to facilitators and the owner only. Because a member can already read the board, this is a rule of the interface, not a security boundary.

## 7. Queries and events

| Call | Inputs | Returns |
|---|---|---|
| `sync` | board_id, since_version, changes, presence | changes, version, presence, timer, voting |
| `list_boards` | none | boards the caller belongs to, with role and host name |
| `get_board` | board_id, cursor | a page of elements, plus the caller's role; repeated until done so each reply stays under 2 MB |
| `create_board` | name | board |
| `create_board_from_template` | name, template_id | board |
| `rename_board` | board_id, name | ok |
| `duplicate_board` | board_id, name | new board; content only, no members |
| `delete_board` | board_id | ok |
| `set_member` | board_id, email, display_name, role | ok |
| `remove_member` | board_id, email | ok |
| `list_members` | board_id | members |
| `save_template` | name, elements | template |
| `list_templates` | none | built-in and own templates |
| `get_template` | template_id | elements |
| `delete_template` | template_id | ok |
| `voting_control` | board_id, action (start, reveal, reset), votes_per_person, prompt | voting state |
| `cast_vote` | board_id, element_id | votes left |
| `remove_vote` | board_id, element_id | votes left |
| `timer_control` | board_id, action (start, pause, resume, reset, add_minute), duration | timer |

- "Insert template onto a board" is `get_template` followed by ordinary changes through `sync`, with new ids.
- `cast_vote` refuses when the round is not open, when the caller has no votes left, or when the element is not a sticky, shape or text box.
- The timer is stored as an end time. Every screen counts down to that time, so screens do not drift apart.

## 8. Screens and devices

- **Phone or desktop.** Pana gives no flag. Use `pointer: coarse` and `hover: none` plus the panel width. Touch without a mouse gets the participant view. A mouse or trackpad gets the full editor, even in the half-width panel.
- **Participant view.** Look, follow, add and edit stickies, change a sticky's colour, vote, stamp, see timer and laser, undo and redo.
- **Fullscreen.** The browser Fullscreen API on the board container. **Unknown** whether Pana's iframe allows it. Fallback: Pana's own "Expand" button.
- **Shortcuts.** Listen on the canvas container. **Unknown** which keys Pana takes first. Every shortcut also has a button.
- **Clipboard.** Copy and paste inside Pizarra use an in-memory clipboard, so they work even if reading the system clipboard is blocked. Pasting from outside uses the paste event if it arrives.
- **Sound.** One short Web Audio tone at the end of the timer. **Unknown** whether the iframe allows it. Without it the timer only flashes.

## 9. PDF export and the skill doc

### PDF

- Made in the browser with a small vendored PDF library, then downloaded. Browser downloads are confirmed to work.
- One page per section, ordered left to right, then top to bottom. Elements outside sections go on a last page.
- Header on each page: board name and date. Fonts embedded.
- Hidden sections are left out unless the box is ticked.
- Scope: whole board, selection, or one section.

### Skill doc

- Explains the queries and events, the element format and the roles.
- Worked examples: list my boards; create a board from Brainstorm; add these ideas as stickies in a named section; read a board and summarise it by section.
- Pana calls the same handlers, so the same role checks apply.

## 10. Gates and risks

- **Gate: fullscreen.** Tested in the first test step of the build. If it fails and "Expand" is not enough, stop and ask the platform team.
- **Gate: load.** `sync` with about 20 simulated people on the 2 vCPU host, tested in the first test step of the build. If it fails, guests get follow mode only and polling slows.
- **Risk: laser delay.** About 1.2 seconds, so it does not match the presenter's voice in a call. The real fix is a push channel for tricks.
- **Risk: host offline** means its boards are offline.
- **Risk: data is not versioned.** Board data needs its own backup. A simple one: a routine or a button that copies `pizarra.db` to a dated file.
- **Asks to the platform team:** a push channel for tricks; a fullscreen or wide mode if the test shows it is blocked; public guest links, later.

## 11. What Phase 2 will add

Kept in mind now so the MVP does not block it. None of this is built in the MVP.

| Phase 2 feature | What it will need |
|---|---|
| Comments | New tables for threads and replies; viewers get a write path that is not an element change. |
| Pages | A `page_id` on elements and a pages table. |
| Groups | A `group_id` on elements. |
| Tables, mind maps | New element types with their own layout rules. |
| Images | File storage in the data folder and a handler to serve files, if the platform allows it. |
| Version history | Periodic copies of a board's elements. |
| Rotate | A `rotation` field. |
| More shapes | More values of `type`, or one `shape` type with a `kind`. |
| Mentions | A way to notify a person, which is unknown on Pana. |

The `elements` table and the one-element-per-change rule in `sync` already allow new element types and new fields without a schema change.

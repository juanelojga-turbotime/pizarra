# Whiteboard: implementation plan for the MVP

Status: agreed with Juan, 7 Dec 2026, in a grill-me session. Updated the same day after Backstage got one repo per trick and Pana's empty shell (0.1.0) was merged as PR #7, and again after the FigJam design review and the move to Pana users (the People list and managers). Step 1 (0.1.1), step 2 (0.2.0) and step 3 (3A 0.2.1, 3B 0.3.0, and the fixes up to 0.3.3) are merged; step 4 (0.4.0) is in review. Step 15 (Groups, 0.14.0) was added on 9 Dec 2026; whether it comes before or after the pilot (step 13) is Juan's call. Step 17 (0.16.0, people, access and Groups redesigned) added on 10 Dec 2026; it supersedes most of step 15.

This file says in what order the MVP is built, and how each step gets from a branch to Juan's Pana. What the MVP does is in `whiteboard-product.md`. How it is built is in `whiteboard-tech.md`, `whiteboard-backend.md` and `whiteboard-frontend.md`. If this plan and those documents disagree about behaviour, they win and this plan is fixed.

## Contents

1. Decisions
2. Where things live
3. The loop for each step
4. Testing on and off the host
5. The steps
6. Every MVP feature and its step
7. Changes to make outside this repo

## 1. Decisions

Agreed with Juan on 7 Dec 2026.

| # | Topic | Decision |
|---|---|---|
| 1 | Who writes the code | Claude Code writes it directly in this repo. There are no build prompts for Pana. Pana runs the code on the host and answers the live checks. |
| 2 | Where the code lives | `com.turbo.pizarra/` at the root of this repo, next to `docs/`. Backstage links the trick to this repo with its per-trick repo link, built by Pana on 7 Dec 2026; keypaste stays on the global repo. One repo per trick, never two tricks in one repo (`pana-platform.md`, section 4). |
| 3 | Branches | Every pull request, docs only or code, goes into `release/next`. `release/next` is the GitHub default branch. `main` moves only by fast-forward from `release/next`, at a Production release. |
| 4 | Running it locally | `dev/server.py` at the repo root runs the real handlers with Pana's environment contract. It never ships. Section 4. |
| 5 | How the steps are cut | Thin vertical slices. Each step goes through back end, front end and tests, and ends as a release Juan can open and use. |
| 6 | The risky parts first | Sync, the load gate and the smoothness gate are proven in step 3, before most features. Both are hard gates: step 4 does not start until they pass. |
| 7 | Step 1 | Ships under the real trick id, `com.turbo.pizarra`, version 0.1.1, as a probe screen. Version 0.1.0 is Pana's empty shell ("Coming soon"), merged as PR #7 and kept as the base. The probe stays reachable later as `?probe=1`. |
| 8 | The step-1 guest | A teammate, named later, gets read access to this repo, links `com.turbo.pizarra` to it in their own Backstage, and installs Whiteboard from `release/next`. |
| 9 | Host checks | A side-by-side `com.turbo.pizarra.beta` install is used for step 1, step 3, and every step after the first real use. Small early steps merge after local tests. |
| 10 | Production | `main` gets its first Whiteboard release only after all MVP steps are done and an internal pilot passes. Client workshops start after that. |
| 11 | Payload cap | About 100 KB per event field or query parameter, not 2 MB per call. Section 4 and the backend design, section 2. |
| 12 | Pana's Notepad | No more syncing docs to the Notepad. The old notes are replaced by one pointer note. Section 7. |
| 13 | Dates | No calendar dates. Each step has a size (S, M or L). The merge date is written in when a step lands. |

## 2. Where things live

| Thing | Where |
|---|---|
| The trick's code | `com.turbo.pizarra/` in this repo. Only this folder reaches installs. |
| The local dev server | `dev/` in this repo, outside the trick folder. |
| The design documents and this plan | `docs/` in this repo. |
| Board data | The trick's data folder on each host's Pana. Never in git. |
| The design system files | `com.turbo.pizarra/gui/design/` (`pana.css`, `pana.js`, `fonts/`, `source.json`), built by `dev/vendor_design.py` from `ultr4nerd/pana-design-system` v0.1.0, taking only the components used. Never edited by hand; a test checks the hashes in `source.json`. |

The trick folder follows `whiteboard-backend.md`, section 3, and `whiteboard-frontend.md`, section 3. `SKILL.md` exists from step 1 and grows with each step; it is complete in step 11.

The manifest `version` follows the steps: `0.<step>.0`, with the patch number for fixes. Step 1 is the one exception: it is `0.1.1`, because `0.1.0` is the shell. Step 3 ships in two parts: the catch-up as `0.2.1`, then stickies and sync as `0.3.0`. Step 3b, if it happens, is `0.3.1`. The first Production release is `1.0.0`.

## 3. The loop for each step

1. Claude Code writes the step on a feature branch off `release/next`, in this repo.
2. The unit and integration tests pass locally (`bash com.turbo.pizarra/tests/run.sh`), and the step works in the browser against `dev/server.py`.
3. Claude Code opens a pull request into `release/next`. It holds the code, the tests, `SKILL.md`, and any doc change the step needs. GitHub Actions runs the same tests.
4. When the step needs a host check (decision 9): Juan installs the branch side by side as `com.turbo.pizarra.beta` in Backstage. Then Juan pastes a short message into Pana's chat, written by Claude Code in the pull request, that asks Pana to run the tests and the flows against `.beta` and report the output, changing nothing. Any platform fact that comes back goes into `pana-platform.md` with the date and a mark.
5. Juan reads the pull request and merges it. His Pana tracks `release/next` and installs it within 30 minutes.
6. The step's merge date is written into section 5.

Rules:

- Pull requests leave `version` in `manifest.json` alone. After a merge into `release/next` that changes `com.turbo.pizarra/`, GitHub Actions raises the patch number and pushes the commit (`.github/workflows/version-bump.yml`, `dev/bump_version.py`). Backstage shows the version. A merge that changes only docs, `dev/` or CI gets no new version. A step that opens a new minor version (for example 0.13.0) may set `version` by hand in its pull request; CI then leaves it as it is. `main` gets the version by fast-forward. So each merge that changes the trick makes two commits on `release/next`: the merge, then "Version X.Y.Z" about a minute later. Pana may install the merge before the version commit lands; for that short time the host runs the new code under the old version number. The "Version" commit is the release that counts. The same commit rewrites `GUI_VERSION` in `com.turbo.pizarra/gui/version.js`, which the board list's footer shows; a step that sets `version` by hand sets `GUI_VERSION` too (a test checks they agree).
- Every migration is additive and numbered. A pull request that adds one says whether a rollback to the release before stays safe.
- Do not merge while a session is running on a board that matters. Autoupdate could change the trick mid-session.
- A doc change that changes behaviour updates `whiteboard-product.md` and the tech, backend or frontend design in the same pull request.

## 4. Testing on and off the host

| Where | What runs | What it proves |
|---|---|---|
| Claude Code's machine | `node --test` for the GUI logic, Python `unittest` for the back end, the handlers through `scripts/run.sh` | Logic, rules, retries, migrations, limits |
| Claude Code's machine, `dev/server.py` | The real GUI and the real handlers, several fake people in several tabs, `agent-browser` flows | Screens, sync between people, selection lock, voting, offline, roles |
| GitHub Actions | The same unit and integration tests, Python 3.12 and Node 22 to match the host | Nothing breaks before merge |
| The host, `.beta` install | `tests/run.sh`, the flows, the speed script, `tests/load.py` | The real gateway, SDK, caller values, speed and load |
| The host, live install | Juan and the step-1 guest, by hand | Real use |

### `dev/server.py`

Python standard library only. It:

- serves `com.turbo.pizarra/gui/` at `/tricks/com.turbo.pizarra/`, and rewrites `{{CP_BASE_URL}}/sdk/trick.v3.js` to a small local SDK stand-in with the same `query`, `sendEvent` and `notify`;
- answers `_api/queries/<name>` and `_api/events/<name>` by running `bash scripts/run.sh` with `TRICK_QUERY` or `TRICK_EVENT`, `TRICK_PARAM_*`, `TRICK_PAYLOAD_*` (each JSON-encoded, as Pana does) and `TRICK_APP_SUPPORT` pointing at a local data folder;
- refuses any single variable over 128 KiB and a whole environment over 2 MiB, the way Linux and Pana do, and gives the same status codes (400, 404, 413, 500, 504 after 30 seconds);
- fakes the caller per tab: `?as=admin` gives `TRICK_CALLER_ROLE=owner` (the platform's word for the admin); `?as=ana@example.com` gives a guest with that email and a fixed id, so the admin, an owner, an editor and a viewer can be open side by side;
- posts the `mano-trick-data-changed` message to open tabs after each successful event, as Pana does.

It is a stand-in, not a copy of Pana. Anything it cannot prove (the real token, the frame, the real SDK) is checked on `.beta`.

### The payload cap

Every event field and every query parameter arrives as its own environment variable. Linux refuses to start a program when one variable is over 128 KiB, so the handler never runs and Pana answers with an error. The whole environment is capped at about 2 MB. Whiteboard therefore keeps every field under about 100 KB once encoded:

- `sync.js` splits a batch so its `changes` stay under 100 KB, as well as under 2,000 changes.
- The server refuses any change that makes one element pass 90 KB encoded (`too_large`). A table full of long text is the case this catches.
- `SKILL.md` tells a Pana to send at most about 100 KB of changes per call, so a batch of 500 stickies goes in several calls.
- Replies come back on stdout, which has no such cap. They stay under about 1.5 MB.

Step 1 measures the real cap on the host.

## 5. The steps

Each step lists what it builds, the gates or checks it settles, its size, and "Done when". Every "Done when" also includes: `tests/run.sh` passes locally and in GitHub Actions; `SKILL.md` describes what the step added; the strings exist in English and Spanish (and Portuguese, from 0.15.5); both themes work; any platform fact found is written into `pana-platform.md`.

### Step 1. Probe (0.1.1, S)

The first release built from this plan. It replaces the shell's "Coming soon" screen and proves the platform before Whiteboard is built on it.

- **Back end.** `manifest.json`, `install.sh` (data folder, `whiteboard.db` in WAL mode, the migration runner, `001_init.sql` with the full schema of `whiteboard-backend.md` section 4), `uninstall.sh` (leaves the data alone), `scripts/run.sh`, `backend/app.py` with `overview` and two probe calls. `scripts/run.sh` replaces the shell's `scripts/query_overview.sh`, and `overview` answers from the database as `whiteboard-backend.md`, section 10, says, instead of the shell's fixed zeros. A first `core/db.py` (open, migrate, copy before a migration) and `core/errors.py` start here, because `install.sh` and every handler need them; step 2 extends them. The manifest drops the shell's `app_support_dir`, so the data folder follows the trick id and a `.beta` install gets its own. The probe calls are a `probe` query that returns the `TRICK_CALLER_*` values and the environment sizes, and a `probe_echo` event that takes one string field and answers its length.
- **Front end.** `gui/index.html` with the SDK, `app.js`, `api.js`, the design system files, and a probe screen built from design system components. The probe has a "Copy the report" button, so the answers can be written into `pana-platform.md`.
- **Tooling.** `dev/server.py`, `tests/run.sh`, the GitHub Actions workflow.
- **Manifest links.** `board` and `probe`.
- **Checks on the host**, written into `pana-platform.md` with the date:
  - the `TRICK_CALLER_*` values for the host, and for the teammate as a guest who also has Whiteboard installed; checked again over several days;
  - the largest `probe_echo` field that gets through, and the error above it;
  - how a trick reads Pana's language setting, and how it hears about a theme change;
  - whether the `paste` event arrives with text;
  - which shortcut keys reach the frame (Space, Delete, the letters, Shift+1, Ctrl or Cmd with Z, C, V, D, A, B, Shift+L);
  - whether `beforeunload` warns inside the frame;
  - whether `mano-trick-data-changed` reaches the host's frame and the guest's frame;
  - whether `install.sh` gets `TRICK_APP_SUPPORT`, and that running it twice changes nothing;
  - that the server rewrites the SDK URL in the inline script;
  - that the linked trick switches to the Development channel and autoupdates from this repo's `release/next`.
- **Before it.** Done on 7 Dec 2026: Juan linked `com.turbo.pizarra` to this repo in Backstage. Still to do: the teammate gets read access to this repo; Juan switches the trick from Production to Development, tracking `release/next` (decision 3).
- **Done when.** Backstage installs `com.turbo.pizarra` 0.1.1 by autoupdate from `release/next` on Juan's Pana, on the Development channel, and Backstage's health check passes. The teammate opens it through a share and through their own install. Every check above has an answer in `pana-platform.md`, and `whiteboard-tech.md` and `whiteboard-frontend.md` are updated where an answer changes the design.
- **Merged:** 7 Dec 2026 (PR #9). The checks on the host are still to run; step 2 started before them (Juan's choice) and keeps the fallbacks for language, theme and keys until the answers come in.

### Step 2. Skeleton, roles and members (0.2.0, L)

An empty Whiteboard you can move around in, with the rules on who can do what.

- **Back end.** `core/db.py`, `caller.py`, `errors.py`, `limits.py`; identity binding and the minimum role for every call (`whiteboard-backend.md`, section 11). Calls: `list_boards`, `create_board`, `rename_board`, `set_host_name`, `get_board` with paging, `list_members`, `set_member`, `remove_member`.
- **Front end.** Boot, language, theme, routing, Back. `strings/`, `limits.js`, `canvas/view.js`, `camera.js`, `grid.js`, `tokens.js`, `scene.js` (empty), `tools/hand.js`; `ui/list.js`, `newboard.js` (blank board only), `toolbar.js` (shell), `zoom.js`, `members.js`, `notices.js`.
- **Product features.** Infinite canvas, pan, zoom and zoom to fit, back to content, board list, members panel, the error texts for every code.
- **Done when.** The host creates and renames a board, adds the teammate as editor and another person as viewer, and each of them sees the board in their list with the right role. Someone not added gets `not_member`. Every row of the role table has a test as host and as a guest.
- **Merged:** 7 Dec 2026 (PR #10). The flow images in `docs/flows/` came in PR #11. It was built with two roles and host-only board creation; step 3 brings it in line with the new roles and the People list.

### Step 3. Stickies and live sync (0.3.0, L), with the two gates

The heart of Whiteboard: people work on one board together.

- **Catch-up from 7 Dec 2026.** Step 2 was built with two roles and host-only board creation. The FigJam design review changed both (`whiteboard-product.md`, section 3). Later the same day, access moved to Pana users: the People list and managers. This step first brings step 2's code in line: migration `002_roles_and_votes.sql` (`boards.owner_email`, the `people` table filled from step 2's bound members, and the vote tables that step 10 uses); the admin and owner roles, managers and their minimums, with identity bound in `people` (`whiteboard-backend.md`, section 11); `create_board` for managers and the admin, with only a name; `set_member` from the People list, without email typing; `set_owner` to managers only; `set_my_name`, `list_people`, `set_person`, `remove_person` and `read_circle`; `set_host_name` renamed `set_admin_name`, `is_host` and `host_name` renamed `is_admin` and `admin_name`, and the fixed caller id `host` renamed `admin`; the members panel with the People picker and "Make owner", the "Your name" dialog, the admin's People screen with "Add from Circle", and the "New board" dialog without templates (`whiteboard-frontend.md`, section 15).
- **Two pull requests (Juan, 7 Dec 2026).** **3A (0.2.1)** is the catch-up alone. It merges after the local tests, without a `.beta` check. **3B (0.3.0)** is everything else in this step, with the `.beta` check and the two gates. The "Add from Circle" check on the host moves to 3B's run.
- **How 3A was built, where it differs from the documents.**
  - Migration 002 also copies step 2's members who never opened Whiteboard into `people`, as `circle` rows without a Pana user id. Their names are kept, and they are linked on their first visit.
  - `list_people` is open to managers and also to a person who owns a live board but lost the manager mark, so they can still add members to it.
  - `read_circle` reaches the Circle trick on `http://127.0.0.1:<WEBHOOK_PORT>`, with 8443 as the fallback; Pana confirmed the variable from code on 7 Dec 2026. `WHITEBOARD_CIRCLE_URL` overrides it in tests and the dev server. 3B's host check confirms it live.
- **3A follow-up: people by Pana user (0.2.2, issue #14).** 3A still keyed every person by email. Juan decided on 7 Dec 2026 that the email stays only as a hidden key that matches a person added from the Circle on their first visit; after that a person is their Pana user (`TRICK_CALLER_ID`). Migration `003_person_ids.sql` gives every person a Whiteboard person id and adds `members.person_id` and `boards.owner_id`, keeping the email columns in step for a rollback. `set_member`, `remove_member`, `set_owner`, `set_person` and `remove_person` take a person id; `list_members` and `list_people` return it, and only the admin's `list_people` returns the email. "Add from Circle" uses a new `add_person` event. The members panel shows names only and searches by name; the admin's People list shows the email as a second line. The `identity_mismatch` text no longer says "email". Merges after the local tests, without a `.beta` check. Flow image `flow-03` is retaken later.
- **How 3B was built, where it differs from or adds to the documents** (all written back into them, 7 Dec 2026).
  - Sticky sizes: 200 square, 400 wide, at least 200 high, padding 16, quick-add gap 40; a new sticky is yellow and shows its author. z keys are base-62 fractional keys, the same in Python and JS, with shared test vectors (`whiteboard-backend.md`, section 6).
  - Replies carry `me` and `holding` (the caller's own holds with their first times), and others' `holding` keeps its times, so each browser decides a two-person race the way the server does.
  - `since_version` 0 is not a reload by itself, since a new board has version 0; a `since_version` above the board's version is. More than 2,000 changes in one `sync` is `limit_reached`. `vote` is `null` until step 10.
  - The design system's v0.1.0 already had Popover, SegmentedControl, ContextMenu and AvatarGroup, so they are vendored, not rebuilt. The options bar is a floating bar made of those parts. The delete Toast has no "Undo" until step 8.
  - The browser tests read the canvas through a read-only `window.whiteboardDebug`. The flows add four: a saved sticky, live changes between two sessions, the selection lock, and offline. `tests/load.py` runs `scripts/run.sh` in its own fresh data folder; `tests/e2e/speed.mjs` seeds through `run.sh` and reads a `whiteboard:open` mark and the draw time of each frame.
  - On Juan's computer (not the gate, which counts only on the host): `pull` p95 23 ms and `sync` p95 24 ms with 20 people; a 500-element board opens in about 120 ms; at 1,000 elements every frame drew in under 16 ms (p95 3 ms).
- **Follow-up: the Circle in the members panel (0.3.3, issue #21).** On the host, Juan opened Members, typed a name from his Circle and found nobody: the picker searched only the People list, which was empty, and its hint was covered by the suggestions. Juan decided on 7 Dec 2026 that the members panel offers the host's Circle too. `list_people` also returns the Circle people not on the list (an opaque key and a name; the email for the admin only) and `circle_ok`; a new event `add_circle_member` adds a picked one to `people` and to the board in one step. The hint moves above the field. Merges after the local tests; checked on the host after the merge.
- **Back end.** `hot.py` with `pull` and `sync`; `core/model.py`, `changes.py` (`create`, `set`, `delete`), `zkey.py`, `presence.py` and the selection lock; board versions, tombstones and `reload`. The 90 KB element cap and the 100 KB field cap.
- **Front end.** `store.js`, `sync.js` (polling, batching, splitting, back-off), `ids.js`; `text/model.js`, `layout.js`, `editor.js`, `dom.js` for plain text; `canvas/overlay.js`, `draw/sticky.js`, far zoom, the Pana glow; `tools/select.js` (sending the selection as `holding`, the borders of what others hold), `tools/sticky.js`; `ui/who.js`, `ui/options.js` (sticky colours and widths, and the right-click menu with bring to front, send to back and delete; later steps add their items to it).
- **Product features.** Sticky note, colours, two widths and growing height, author name, quick-add a neighbour sticky, select, move and nudge, resize, delete, layer order, live changes, who is here, selection lock, autosave, "Not saved, retrying". The catch-up above covers the roles, managers and the People list of the product's section 3, and the People list feature of 6.7.
- **Tests.** The flows 1 to 4, 6 and 10 of `whiteboard-frontend.md`, section 22 (flow 5 needs the lock, so it comes in step 6; flow 9 is voting, step 10), against `dev/server.py` and on `.beta`. `tests/load.py` and the speed script, on `.beta`.
- **Gate: load.** With about 20 fake people for 5 minutes: 95th percentile of `pull` under 250 ms and of `sync` under 500 ms, no errors, Whiteboard's handlers under half of the host's CPU. Also measured: what the data-changed signal costs.
- **Gate: smoothness.** A board with 500 elements opens in under 2 seconds; 95% of frames under 16 ms while panning and zooming with 1,000 elements. Other people's changes show within about 1 second.
- **Done when.** Juan and the teammate work on one board from two Panas: each sees the other's stickies within about a second, the selection lock holds (a sticky one of them has selected shows their border and cannot be touched by the other), an offline host shows the Banner and nothing is lost. The teammate opens Whiteboard once and appears in the admin's People list, linked to their Pana user; the admin marks them as a manager; they create a board, own it, add a third person picked from the People list, and hand the board to another manager. A guest who is not a manager cannot create a board. "Add from Circle" lists the host's Circle on `.beta` and adds a person who is then linked on their first visit; if `get_circle` fails, the "Add from Circle" step says so and the answer is written into `pana-platform.md`. Every row of the new role table has a test as the admin and as a guest in each role. Both gates pass, with the numbers written into `pana-platform.md`.
- **Merged:** 7 Dec 2026: 3A (PR #13), its follow-up (PR #15), 3B (PR #16), and the fixes 0.3.1 (PR #19), 0.3.2 (PR #20) and 0.3.3 (PR #22). The host checks of 3B and the two gates are still to run on `.beta`.

### Step 3b. Fast `pull` and `sync` (0.3.1, M), only if the load gate fails

- `pull` and `sync` move to the static Go binary of `whiteboard-backend.md`, section 16, built in GitHub Actions and committed. Only `run.sh` changes.
- **Done when.** The same integration tests pass against the binary, and the load gate passes.
- **Merged:** not needed so far.

### Step 4. Shapes, text boxes and rich text (0.4.0, M)

- **Front end.** `draw/shape.js`, `draw/text.js`, `tools/shape.js`, `tools/text.js`; the formatting bar; bold, lists and links in `text/`.
- **Back end.** The shape and text types and their checks in `core/model.py`.
- **Product features.** Shapes, text inside a shape, fill, text box, bold, lists and links.
- **Done when.** Every shape can be drawn, filled, resized and written in. Bold, lists and links survive a reload and show the same for another person. Links open in a new tab, for viewers too. The line-breaking tests pass.
- **Started before the gates (Juan, 7 Dec 2026).** Decision 6 says step 4 waits for the two gates on the host. They have only run on Juan's computer so far. Juan chose to start step 4 anyway, as step 2 started before step 1's host checks. The gates still run on `.beta`, at the latest in step 4's `.beta` check, and step 3b still follows if the load gate fails.
- **How it was built, where it differs from or adds to the documents** (written back into them, 7 Dec 2026).
  - Juan's decisions: a viewer's click opens a link, and for an editor Ctrl or Cmd plus click does (a click selects); a new shape takes the last fill picked for a shape, blue at first.
  - Proposed sizes: a shape by click is 200 by 200, at least 20 a side; text boxes 16, 24 and 40; list indent 24 per level at the 16 size. In `core/limits.py` and `gui/limits.js`.
  - `canvas/draw/frame.js` is new: where each element's text sits, the text area of each shape, the size of a text box, the link under the pointer and the resize maths, shared by the canvas, the editor and the tools, and tested under `node --test`.
  - The formatting bar is a floating toolbar of IconButtons with a link row inside it, not a Popover, so the editor keeps its focus. The editor reads the DOM back into the text object after every input and draws itself again from the model.
  - The browser flows add flow 15 (shapes, fill, resize, a text box with bold, a three-level list and a link, after a reload, for a second person, and a viewer opening the link). The speed script seeds half stickies and half shapes and text boxes, some with marks: on Juan's computer a 500-element board opens in about 130 ms and every frame at 1,000 elements drew in under 16 ms.
  - The seven new icons (square, circle, diamond, text, numbered list, indent, outdent) are copied into `gui/icons.js` from `@hugeicons/core-free-icons` 4.4.0, as step 3's were.
- **Merged:** not yet.

### Step 5. Arrows (0.5.0, M)

- **Front end.** `canvas/route.js`, `draw/arrow.js`, `tools/arrow.js`.
- **Back end.** The arrow type, its ends, and what happens to an arrow when an end's element is deleted.
- **Product features.** Arrow tool, straight or elbow, label.
- **Done when.** Arrows stay attached while either end moves, for both people. Labels can be edited. Deleting an end leaves a free end.
- **Started before the gates (Juan, 8 Dec 2026).** As for step 4: the host checks and the two gates still run on `.beta`.
- **How it was built, where it differs from or adds to the documents** (written back into them, 8 Dec 2026).
  - An end let go on a dot takes that side; let go anywhere else on an element it attaches with no side (`*_anchor` null), so it takes the side facing the other end and turns as the elements move. A press inside an element starts an arrow from it the same way. The server and `canvas/route.js` share the rule for that side.
  - A selected arrow shows a handle on each end; dragging one moves that end. Dragging or nudging an arrow moves its free ends only. Enter or "Edit label" in the menu also opens the label. The label has the same bold, lists and links as other text. A new arrow is straight, or takes the style last picked.
  - The server refuses an arrow whose ends are on the same element, on another arrow, or on an element that is gone. It frees the ends of locked and held arrows too, with the `via` of the delete. An arrow's `x`, `y`, `w`, `h` are only the box around it when last written.
  - The line uses the secondary text token: the strong border token was too faint on the dark theme. Proposed sizes in `gui/limits.js`: elbow gap 24, line 2, arrowhead 12, label 14 with 4 of padding; attach within 12 screen pixels of an element, a dot's side within 16, no arrow for a drag under 8.
  - `canvas/draw/arrow.js` gives each arrow's route, label and box to drawing, hit testing and the grid; the board keeps an index of the arrows on each element, so they move in the grid with it. Tests are in `tests/gui/arrows.test.js` and `tests/backend/test_arrows.py`; the browser flows add flow 16 (an arrow drawn by Ana, both ends moved by Ana and Mia, elbow, a label by double-click and by Enter, and a free end after a delete, for both and after a reload).
  - The arrow tool's icon (arrow up right) is copied into `gui/icons.js` from `@hugeicons/core-free-icons` 4.4.0, as step 4's were.
  - The speed script now makes one element in five an arrow between neighbours (straight, elbow, elbow with a label, one free end). On Juan's computer a 500-element board with 100 arrows opens in about 140 ms and every frame at 1,000 elements with 200 arrows drew in under 16 ms (p95 3.4 ms).
- **Merged:** not yet.

### Step 6. Sections and lock (0.7.0, M)

- **Front end.** `draw/section.js`, `tools/section.js`; moving a section moves what is inside its frame; the lock option.
- **Back end.** The section type; the `locked` rule in `sync`.
- **Product features.** Section, section colour, lock and unlock.
- **Done when.** Moving a section moves its contents for everyone. A locked element refuses changes from everyone except unlocking, and flow 5 (refused change) passes.
- **Version.** 0.7.0, not 0.6.0: step 9 took 0.6.0 first, and steps 7 and 10 are built at the same time (8 Dec 2026). The version never goes backwards.
- **Started before the gates (8 Dec 2026).** As for steps 4 and 5: the host checks and the two gates still run on `.beta`.
- **How it was built, where it differs from or adds to the documents** (written back into them, 8 Dec 2026).
  - The `locked` rule was already in `core/changes.py` from step 3. This step adds the section type (`name`, `color`) and its checks: the name is a plain string of at most 100 characters, counted as board names are, with no control characters (so one line), and it may be empty. No migration.
  - An element's centre decides what moves with a section: the drawn box's centre, worked out when the drag or nudge starts. The browser sends one `set` for the section and one for each element inside, in one call, so everyone gets the move at once. Locked elements and elements someone else holds stay where they are. Another section is never part of the contents, since sections do not sit inside each other in the MVP. Free arrow ends inside the frame move; an arrow's ends outside it stay. Nudging a section with the arrow keys carries its contents too.
  - A section is hit on its border (6 screen pixels either side) or on its name. The name is drawn at 13 screen pixels at every zoom, cut with "…" at the frame's width. A section with no name shows "Section", faded, and stores an empty name, so no language is stored.
  - The section tool's drag draws the frame; a click places one 600 by 400 (at least 100 a side). The new section takes the last colour picked for a section, blue at first, and its name field opens. "Create section" in the menu frames the selection with 40 of room around it. The name field is a small design system TextInput over the name: a double-click on the name or border, or Enter, opens it; Enter or leaving it keeps the name; Escape puts the old one back. An arrow attaches to a section only when let go near its border, so arrows can still be drawn inside it; the server accepts arrows on sections.
  - Lock and unlock: Ctrl or Cmd plus Shift plus L, or "Lock" in the menu. If the whole selection is locked, it unlocks, and the menu then holds only "Unlock"; a selection with any locked element shows no options but "More". A click still selects a locked element, so it can be unlocked; box select and select all skip it. A selected locked element shows the design system's lock icon on its top-right corner, and has no handles.
  - Proposed sizes in `core/limits.py` and `gui/limits.js` (`SECTION_W`, `SECTION_H`, `SECTION_MIN`), and in `gui/limits.js` only: the name's size, gap and padding, the 40 of room, the 16-pixel lock. The section tool's icon (frame) is copied into `gui/icons.js` from `@hugeicons/core-free-icons` 4.4.0, as the earlier ones were.
  - Tests are in `tests/backend/test_sections.py` and `tests/gui/sections.test.js`. The browser flows add flow 17: a section drawn around two stickies and named, dragged by its name with what is inside for both people; flow 5 of `whiteboard-frontend.md` (Mia, offline, nudges a sticky that Ana then locks; back online, her move is refused and undone with a Toast); unlocking and moving it; a locked section that does not move; all after a reload.
- **Merged:** not yet.

### Step 7. Tables (0.8.0, M)

- **Back end.** The `table` change (insert, delete and move rows and columns) and cell changes, last write wins per cell; the table size limit.
- **Front end.** `draw/table.js`, `tools/table.js`, cell editing with the text editor.
- **Product features.** Basic table.
- **Done when.** Two people add rows at the same spot and both rows survive. Typing in two different cells at once loses nothing. A table that would pass 90 KB is refused with a clear message.
- **Version.** Built as `0.8.0`, not `0.7.0`: steps 6 (sections, `0.7.0`) and 10 (voting, `0.9.0`) were built at the same time (8 Dec 2026), each with its own minor version.
- **How it was built, where it differs from or adds to the documents** (written back into them, 8 Dec 2026).
  - No migration: a table is one element in `elements.data`. The server checks the table fields (`core/model.py`), merges `cells` per cell and applies the `table` change (`core/changes.py`). A cell of a row someone deleted is dropped, not refused; the last row or column cannot be deleted.
  - The selection lock still holds the whole table, so in the browser one person works on a table at a time. "Two people at the same spot" and "two cells at once" are proved where they can happen: two calls from the same board version (a lapsed hold, a Pana, an offline queue) in `tests/backend/test_tables.py`, and the same rules in the store in `tests/gui/tables.test.js`. Flow 17 shows the two people one after the other in the browser.
  - The interaction (`tools/table.js`, `attachTable`): handles above the columns and beside the rows of a selected table; a plus on the nearest edge while the pointer is near them; a column line to drag; a click on a cell of the selected table, or a double-click on any table, opens the editor; Tab past the last cell adds a row. The product document's "column headers" are these handles.
  - `canvas/draw/table.js` gives the rows, columns, cell frames and handles. The layout cache keeps each cell as `<table id>|<row id>:<col id>`.
  - Proposed sizes: a new table 3 by 3, columns 160 (at least 40), rows at least 36, cell padding 8, cell text 14; handles 12 screen pixels, 4 from the table; pluses 8 in radius (11 since 0.12.10, issue #43); a column line within 5. In `core/limits.py` and `gui/limits.js`.
  - The table tool's icon is the design system's own `table`. The NumberInput component is added to `dev/vendor_design.py` (step 10 needs it too).
  - A refused table shows "This table is too big to save. Shorten some cells or remove rows." The browser flows add flow 18 (tables, two people, too big).
- **Merged:** not yet.

### Step 8. Undo and clipboard (0.10.0, M)

Undo comes after every element type exists, so it covers them all at once.

- **Front end.** `history.js` and the inverse of each change; copy, paste (through the `paste` event, or the fallback step 1 found), duplicate.
- **Product features.** Undo and redo, copy, paste and duplicate. Templates left the MVP on 7 Dec 2026 (`whiteboard-product.md`, section 6.8), so this step no longer builds them.
- **Done when.** Undo and redo work for every kind of change, including when someone else changed the element since. A paste of 200 stickies is split into calls under 100 KB and lands whole.
- **Version.** 0.10.0, not 0.8.0: tables took 0.8.0 and voting 0.9.0 (8 Dec 2026). The version never goes backwards.
- **Started before the gates (8 Dec 2026).** As for steps 4 to 7: the host checks and the two gates still run on `.beta`. Whether the `paste` event reaches Pana's frame is still to see there (step 1's host check); the fallback below works either way.
- **How it was built, where it differs from or adds to the documents** (written back into them, 8 Dec 2026).
  - Front end only. The server already brought a tombstone back on `create`, keeping its first author (step 3B), so undo of a delete needed no back-end change. `SKILL.md` now says so in "Changing a board".
  - `history.js` keeps the element before and after each step, not a list of inverse changes. Undo works the inverse out against the board as it is now, field by field, table cell by cell and column width by width, and skips what someone else changed since, what someone holds, what is locked (but an unlock), and what someone deleted. Redo is the inverse of the undo, with the same rules. Typing in one editor is one step; arrow-key nudges less than a second apart are one step; a paste is one step.
  - Steps refused by the server lose the refused elements; a call refused as a whole loses all of its elements (`sync.js` passes them to `onError`). A text box left empty when its editor closes leaves no step.
  - The delete Toast has "Undo", which undoes that delete even after other steps. Undo and redo are also two IconButtons left of the toolbar (product 6.1), with Hugeicons' `undo` and `redo` copied into `gui/icons.js` from `@hugeicons/core-free-icons` 4.4.0.
  - `clipboard.js` holds the logic without the DOM; `app.js` holds the in-memory clipboard and passes it to each board. Ctrl or Cmd plus C and V use the `copy` and `paste` events, and fall back after 150 ms (`PASTE_WAIT_MS`) to the in-memory clipboard and `navigator.clipboard.writeText`. Duplicate (Ctrl or Cmd plus D) moves the copy one grid step (24); Alt-drag lands it at the drop point. Copies land unlocked. Arrows to an element left out of a copy get a free end at copy time.
  - Proposed in `gui/limits.js`: `MAX_UNDO` (100), `NUDGE_JOIN_MS` (1,000), `PASTE_WAIT_MS` (150).
  - Tests: `tests/gui/history.test.js` (every element type, the "changed since" rules, tables) and `tests/gui/clipboard.test.js` (a paste of 200 stickies of about 2 KB each splits into calls under 100 KB and lands whole, then one undo takes it away). On `dev/server.py` in the browser: 206 long stickies copied and pasted in 5 `sync` calls (largest 97.5 KB), all saved, one Ctrl+Z removed them and a reload showed it; the delete Toast's Undo brought a sticky back. No new browser flow yet.
- **Merged:** not yet.

### Step 9. Board menu, Trash and housekeeping (0.9.0, S)

- **Back end.** `duplicate_board`, `delete_board`, `restore_board`, `list_trash`, `housekeeping`; housekeeping inside normal calls.
- **Front end.** `ui/menu.js` (the board menu: rename, export, members), `ui/trash.js`; duplicate and delete in the board list card's menu (`ui/list.js`), as `whiteboard-frontend.md`, section 15, says.
- **Product features.** Trash; duplicate and delete a board. Rename came in step 2.
- **Done when.** A deleted board shows in Trash with its days left and can be restored. Housekeeping removes old Trash, old tombstones and old presence, and a client that is too far behind reloads cleanly.
- **Built ahead of steps 5 to 8** (8 Dec 2026), because it touches none of the element types. No migration: `deleted_at`, `floor_version` and `meta` were in migration 001. Until step 12 builds PNG export, the board menu shows "Export as PNG (coming soon)", disabled. It takes version 0.6.0, after step 5 (0.5.0, PR #26), so the version never goes backwards (Juan, 8 Dec 2026).
- **Merged:** not yet.

### Step 10. Voting (0.10.0, M)

Added on 7 Dec 2026, after the FigJam design review moved voting into the MVP (`whiteboard-product.md`, section 6.14).

- **Back end.** `core/votes.py`, using the vote tables that migration 002 added in step 3. Calls: `start_vote`, `end_vote`, `vote` and `clear_vote_results`, and the `vote` object in `pull` and `sync` (`whiteboard-backend.md`, section 10, "Voting"). A round per board: start, end, vote, take a vote back and clear results, each checked against the caller's role. Votes are stored with their voter, but no call returns who voted for what. While a round runs, each person gets only their own votes; totals are returned only after it ends. A deleted element gives its votes back.
- **Front end.** The "Vote" tool and its dialog, the voting bar, voting mode (a click votes instead of selecting), the private dots, and the results with the top ones highlighted.
- **Product features.** Voting round, voting mode, results.
- **Done when.** A round runs with two people on the dev server and on a `.beta` host. Votes stay hidden until the end, then the totals and the top ones show, and no screen or call shows who voted for what. A viewer can vote. A Pana's vote is refused. `tests/backend/test_votes.py` covers rounds, hidden totals, votes given back on delete and the refused Pana. Flow 9 of `whiteboard-frontend.md`, section 22, passes.
- **Built ahead of steps 6 to 8** (8 Dec 2026), at the same time as steps 6 and 7 in other branches. It takes version 0.9.0 (the numbering set for the parallel steps: 6 is 0.7.0, 7 is 0.8.0), or the next free minor version if a higher one is merged first. No migration: migration 002 already had `vote_rounds` and `votes`, so a rollback to 0.6.0 stays safe (the old code ignores both tables).
- **How it was built, where it differs from or adds to the documents** (written back into them, 8 Dec 2026).
  - `core/votes.py` holds every rule; the four events are in `app.py`; `hot.py` adds the `vote` object to `pull` and `sync`. While a round runs, `sync` deletes its votes on the elements it deletes, so an undo that brings an element back does not bring its votes back over the voter's number (`whiteboard-backend.md`, section 10, "Voting").
  - `clear_vote_results` with nothing to clear answers `ok` and changes nothing. A round's starter is named by their display name, else the part of their email before the `@`.
  - Front end: `ui/vote.js` (dialog, bar, voting mode, the calls) and `canvas/draw/vote.js` (dots, totals, the top ones, my tint, no DOM). The Vote button sits next to the toolbar. Voting mode turns the hand tool on, so a drag on empty board still pans; picking a tool or Escape leaves it. A click on an arrow shows a Toast, as the errors table says, not a Tooltip. "The top ones" are the elements among the three highest totals, ties included. Since 0.15.5 (#135) only the winners (the single highest total, ties included) are marked, and dots use people colours instead of the tint; see "Retro follow-ups" below. Details in `whiteboard-frontend.md`, section 10, "Voting mode".
  - Proposed sizes: vote prompt 200 characters (already in backend section 13), 3 votes each by default, 1 to 20; dots of radius 5 with a gap of 4 screen pixels. In `core/limits.py` and `gui/limits.js`.
  - Tests: `tests/backend/test_votes.py` (26 tests), four new rows in `test_rules.MinimumRoleTest`, `tests/gui/vote.test.js`, and flow 19 in `tests/e2e/flows.mjs` (frontend flow 9: Ana starts a round, Ana and Mia vote, a vote taken back by its dot, no votes left, the hint on an arrow, Ben as a late viewer, the same totals for all with no names, results cleared). The flows also needed a fix from step 9: flow 1 now finds the People button by its text, because Trash comes first.
  - The Vote icon (checkmark circle) is the design system's own; no icon was copied.
- **Merged:** not yet.

### Step 11. Pana from chat (0.11.0, M)

- **Back end.** `read_board_text`; creates from a Pana, where the server fills in what the Pana leaves out (`core/place.py`, grid placement inside a section).
- **Skill doc.** `SKILL.md` complete: every call, the 100 KB rule, asking before deleting, remembering what it added so "undo that" works, starting, ending and reading a vote (never voting), the two board recipes (retro and brainstorm, in English and Spanish), the worked examples of `whiteboard-product.md` section 6.9, and the weekly housekeeping routine.
- **Product features.** Pana from chat.
- **Done when.** On `.beta`, Juan's Pana makes a retro board with members, laid out as the retro recipe says, adds ideas as stickies in a named section, groups them by theme, draws a flow from a description, summarises the board, and undoes its last change in one step. The teammate's Pana does the same as an editor on Juan's board.
- **Built** on 8 Dec 2026, at the same time as step 8 (undo and clipboard, front end) in another branch. It takes version 0.11.0 whether or not step 8 (0.10.0) is merged first, so versions never go backwards. Back end and `SKILL.md` only; no front-end change, no migration, so a rollback to 0.9.0 stays safe.
- **How it was built, where it differs from or adds to the documents** (written back into them, 8 Dec 2026).
  - `core/place.py` runs over a `sync` call's changes before any is applied: new ids and refs, the defaults, z above everything, grid placement, arrow boxes. `core/readtext.py` builds `read_board_text`. Details in `whiteboard-backend.md`, sections 7 and 10.
  - Only fields left out are filled in; a wrong value is still refused. Text, labels, section names and arrow ends also have defaults, and a table can be given as `rows` of plain strings.
  - Inside a section, the grid has as many columns as fit the section's width, starts below what is already inside, and grows the section down. A new section without a size is sized to fit first. A locked or held section is not grown.
  - A `set` with `in_section` and no `x` or `y` moves an element into a section's grid. This is how a Pana groups stickies.
  - `sync` also answers `created` (for undo) and a `detail` on each refusal. A create without an id is not safe to repeat; `SKILL.md` says so.
  - `read_board_text` lists arrows in their own group at the end, and also answers `version`.
  - `SKILL.md`: rules, every call, what can be left out, placement, undo, voting, the retro and brainstorm recipes (English and Spanish), the worked examples of `whiteboard-product.md`, section 6.9, and the admin's weekly housekeeping routine. A test checks it names every call in the manifest and that its JSON example is accepted.
  - Tests: `tests/backend/test_place.py` and `tests/backend/test_readtext.py`, plus a row in `test_rules.MinimumRoleTest`. Four checks that a create with a field left out is refused now leave out a field the server cannot fill.
- **0.11.1** (8 Dec 2026), from a second build of this step compared against PR #33. A create with its own id that leaves fields out is safe to send twice again, as `SKILL.md` promises (it was refused as "already used" the second time). `read_board_text` answers `bounds`, and the recipes in `SKILL.md` use it instead of paging through `get_board`. A ref used twice is named in its refusal; moving a missing element into a section is `not_found`. Tests in `test_place.py` and `test_readtext.py`.
- **Merged:** not yet.

#### Refused changes and branches back (spec #183, 10 Dec 2026)

Found in the live check of #178 on the host (10 Dec 2026, 0.15.8): a Pana asked to draw a flowchart said "Done" while every step box had been refused, and its "No" arrow ran straight back through a step. Documented in the spec and in these docs; built on 10 Dec 2026 (part E of #178). One pull request into `release/next`, a patch version from CI.

- **Back end.** Filling in a create refuses an unknown `type` first, with the list of types, so it never gets the size check's detail (`whiteboard-backend.md`, section 7). No change to `sync` or the change format: `refused` already lists each refused change with its `code`, `detail` and `ref`.
- **Skill doc.** `SKILL.md` changes three places:
  - Rule 8 becomes "Check `refused`, then answer in chat": `"ok": true` covers the call, not each change; after every `sync`, read `refused`; fix your own `bad_input` mistakes and send only those again, with the same refs, in one more `sync` (an arrow refused because its end was refused goes with it); never resend `held` or `locked` refusals; never say a request is done while anything is still refused; then answer with what landed and what was still refused, and why. The rule keeps number 8, so rule 10 (the reading calls) keeps its number and its test.
  - The arrow type adds `from_anchor` and `to_anchor` (`top`, `right`, `bottom`, `left`; left out, the side facing the other end), says the label is drawn half way along, and that an elbow arrow steers round its own two elements only, so an arrow back past other elements needs its anchors.
  - "Draw the onboarding flow" names the types (`ellipse` for start and end, `rect` per step, `diamond` per decision), puts the steps 280 apart at one `y`, straight arrows along the row with a `label` on "yes", and a branch back as `style: "elbow"`, `from_anchor: "bottom"`, `to_anchor: "bottom"` with its `label`. It ends with a ```json block of the whole flow on an empty board (Start, Collect input, Validate, Valid?, Save, Done, and a "No" back to Collect input), which the existing JSON-block test then runs.
- **Front end.** No change. The elbow route already runs below a row with bottom anchors (`whiteboard-frontend.md`, section 9).
- **Product features.** Pana from chat (6.9): "Done" means done, and flows read left to right; Straight or elbow (6.4).
- **Done when.**
  - `test_skill_doc.py`: the flow example lands in one `sync` with nothing refused, in English and in Spanish, on an empty board and beside existing content; its shapes are in one row; the branch back is stored as an elbow arrow with bottom anchors and its label.
  - `test_skill_doc.py`: a create of an unknown type and an arrow to it are both refused, with their refs, `bad_input` and a detail naming the shape types; the other creates in the call land.
  - `test_skill_doc.py`: rule 8 names `refused`, says never to call a request done while anything is still refused, and not to resend `held`.
  - `gui/arrows.test.js`: in a row of three (rectangles, a diamond, a shorter last element), an elbow arrow from the bottom of the last to the bottom of the first crosses none of them and its label's point is below the row; without anchors it runs through the middle one.
  - On the `.beta`, scenario B9 of `docs/uat/pana-from-chat-scenarios.md` passes: one answer in chat with no correction afterwards, every Element on the board, the "No" branch below the row.
- **Out of scope.** Making `sync` fail as a whole when a change is refused, or adding a field to its answer (a short English `note` when anything was refused is a follow-up if B9 still fails after the doc change); Whiteboard choosing anchors for a Pana; elbow routes that steer round elements other than their two ends.

### Step 12. Export, phone and finishing (0.12.0, M)

- **Front end.** `png.js`, `ui/export.js`; `phone.js`; `ui/help.js` (shortcuts panel), `ui/tips.js`, the hint on an empty board; `ui/mirror.js` (the hidden list); keyboard use of the toolbar and every dialog; the contrast check of every preset colour.
- **Product features.** PNG export, phones, languages, themes and access for everyone, hint on an empty board, shortcuts panel, first-use tips.
- **Done when.** Flows 7 and 8 pass. Every screen matches its mockup in both themes and at each window size. The speed script still passes at 500 and 1,000 elements.
- **Decisions (Juan, 8 Dec 2026).** The phone view follows `(pointer: coarse) and (hover: none)` alone, whatever the width, as `whiteboard-frontend.md`, section 4, says; `whiteboard-tech.md` and `pana-platform.md` now agree. Export lives in the board menu only; the header "Export" button of the mockups is not built. The contrast check is a test at WCAG AA (4.5:1); a failure would go to the design system, not be fixed in Whiteboard.
- **How it was built** (written back into `whiteboard-frontend.md`, sections 4, 10 and 15 to 22).
  - No back-end change and no migration: export happens in the browser. The manifest declares a new link, `?phone=1`, which forces the phone view so it can be checked on a computer (`agent-browser` cannot make a touch-only pointer).
  - `ui/help.js` holds the shortcut table: it gives the toolbar its letters and fills the panel. The other keys stay where steps 3 to 8 bound them, and a test checks that each is a row of the table.
  - `png.js` draws each element with the scene's `drawElement` at zoom 1 (full detail), with the pixel scale in the transform; margin 32, room for section names, an ended round's results. Limits in `gui/limits.js` (`EXPORT_MARGIN`, `EXPORT_MAX_SIDE`, `EXPORT_MAX_PIXELS`, `MIRROR_MAX`, `MIRROR_MS`). RadioList is added to the vendored design system.
  - The phone view keeps the person's role but offers nothing that changes the board: the viewer's toolbar (hand), a read-only vote bar, no tips or shortcuts panel. Two fingers pinch in `tools/hand.js`.
  - Tips are Popovers that do not take the focus, so the board keys keep working; the wording of tips 2 and 3, the viewer's and the phone's empty-board text and every Spanish string were written in this step for Juan to check.
  - The hidden list sits after the toolbar in the tab order; focusing an item selects it for those who can edit and rings it on the canvas.
  - Contrast: all nine tints pass in both themes; the lowest is 5.41:1 (blue, dark theme).
  - Tests: `tests/gui/finishing.test.js` and `tests/gui/contrast.test.js`; flows 20 (doc flow 7), 21 (doc flow 8) and 22 (export, shortcuts, tips, empty-board hint, hidden list) in `tests/e2e/flows.mjs`.
  - Speed script on Juan's computer: a 500-element board opens in about 163 ms; at 1,000 elements every frame drew in under 16 ms (p95 3.7 ms).
  - Still to check on the host (`.beta`): the download inside Pana's frame, and the phone view on a real phone.
- **0.12.6** (8 Dec 2026), issue #44 from the UAT on the host. On a phone a board opens at 50% or closer, on its top-left part when the fit would go lower (it went to about 24%, where labels draw as lines); "Fit" still fits it all. The board list on a phone offers no changes: no New board, Trash or People, no card menu. Product 6.11 and `whiteboard-frontend.md`, section 16, say so; flow 7 covers both. Tests in `tests/gui/phone.test.js`.
- **0.12.7** (8 Dec 2026), issue #42 from the UAT on the host. Voting is easier to see and use: my dots are 14 pixels across at any zoom and easier to click to take back (5 pixels more around each); the Vote button always reads "Vote", with a small dot while a round runs, so the toolbar does not move; the bar is shorter, with how to vote on its own line; the top results get a dashed success-colour frame and a star, so they cannot be taken for a selection. Product 6.14 and `whiteboard-frontend.md`, section 10, say so; the voting flow in `tests/e2e/flows.mjs` checks the button. Tests in `tests/gui/vote.test.js`.
- **0.12.8** (8 Dec 2026), follow-up to 0.12.7 from its review. A click outside an element never takes a vote back, and the extra 5 pixels around a dot apply only on an element at least three dots wide and tall, so a click on a small element (zoomed out) adds a vote. On a very small element the dot itself spills past the edge, and a click on it still takes the vote back. The Vote button says "Click to vote" only while I am not voting. Product 6.14 names the "You have no votes left." message. Tests in `tests/gui/vote.test.js`.
- **Issue #36** (8 Dec 2026) from the UAT on the host. After a click on a button (a tool, a zoom button, the options bar, a tip's "Got it" or "Next") the board's keys did nothing until the board was clicked again. The board now listens for keys on the document; `ui/keys.js` gives it the keys of the board area, of the page when nothing has the focus, and of its own chrome buttons (not Enter, Space or Tab), never those of text fields, the editor, dialogs, menus or the hidden list, and the focus goes back to the board area. Tests: `tests/gui/keys.test.js` and flow 23 in `tests/e2e/flows.mjs`. Still to check on the host: the same inside Pana's frame.
- **Issue #45** (8 Dec 2026), six usability ideas from the UAT on the host; Juan accepted all six. One Escape in a sticky's editor also leaves the sticky tool. Duplicate and Copy are in the element's right-click and "More" menus, with their keys; a right-click on empty board offers Paste. "All boards" in the board menu goes back to the list (no back button: product section 5 stays). Dragging a locked element says "Locked. Unlock it to move it." Key caps are bigger and bold, so the hint's capital S no longer reads as "s", and the first tip shows S in a key cap too. A table's first row is drawn as a header (drawing only; the off switch goes to Phase 2). Product 6.1, 6.2, 6.5, 6.6, 6.7, 6.13, 7.8 and `whiteboard-frontend.md`, sections 9, 10, 15 and 19, say so. Tests in `tests/gui/usability.test.js`.
- **Merged:** not yet.

#### Canvas behaviour (spec #178, part B, 10 Dec 2026)

From Camila's FigJam review and Milton's beta test (#148, #149, #158, #159). One branch merged into PR #182 with parts A, C, D and E; a patch version from CI.

- **Front end.**
  - Nearest plus: the overlay draws only the Quick-add plus of the side nearest the pointer, and only that plus takes a press (`nearestSide` and `plusHit` in `canvas/overlay.js`, used by `tools/select.js`). Same reach as before, in screen pixels; none on an element someone else holds. Table pluses unchanged.
  - Preview: `tools/quickadd.js` (`quickAddParts`) gives the click and its see-through preview the same new element and arrow; the preview draws the arrow with `drawArrow`, and the plus gives way to the preview. The arrow was not missing before: the old preview drew its own short line exactly under the plus button, which hid it at 50% and showed only its ends at 100% (`whiteboard-frontend.md`, section 9, "Arrows").
  - Alt-drag: Alt is read at the start of the drag; the originals stay, a see-through copy (the items Duplicate will create) follows the pointer on the overlay, nothing is sent; release creates it through Duplicate; Escape cancels. The element drawing keeps the caller's alpha, so the copy stays see-through.
  - Alt + resize: `resizeBox` takes `fromCentre`; shapes and sections only; with Shift too; Alt read on every move; one `set` on release. A row in the shortcuts panel (`resizeCentre`, "Option" on a Mac), in English, Spanish and Portuguese.
- **Back end.** No change.
- **Product features.** Quick-add (6.2, now also on shapes, joined by an arrow: moved from Phase 2 into the MVP as built), Resize (6.1), Copy, paste and duplicate (6.1), shortcuts panel (6.13).
- **Done when.**
  - `tests/gui/canvasbehaviour.test.js`: the nearest side and the plus a press takes, at 50%, 100% and 200%; Quick-add makes the same kind joined by a bound arrow, and the preview's arrow always has a route; Alt keeps the centre on every handle, with and without Shift, and keeps the minimum size; without Alt the opposite edge stays; the shortcuts row in three languages, "Option" on a Mac; a see-through shape stays see-through.
  - `tests/e2e/canvas.mjs` (its own file: `flows.mjs` stops at its flow 2 since step 15): only the nearest plus shows and takes a click at 50%, 100% and 200%, on a sticky and a rectangle; the preview shows the arrow; a shape's plus adds the same shape joined by an arrow; Alt-drag keeps the original, creates one copy on release, which a second session sees only then, Undo removes it in one step, Escape cancels, and an arrow between two copied elements is copied; Alt + resize keeps a rectangle's and a section's centre, with and without Shift, and letting go of Alt returns to the opposite edge.
- **Merged:** not yet.

### Step 14. Voting timer (0.13.0, S)

Added on 8 Dec 2026: Juan asked for a time limit on voting rounds, 3 minutes by default and changeable, as in FigJam. Only the round's time limit moves into the MVP; the shared board timer stays in Phase 2 (`whiteboard-product.md`, 7.6). It comes before step 13, so the pilot uses it. It opens a new minor version, so its pull request sets `version` to 0.13.0 by hand.

- **Back end.** Migration `004_vote_timer.sql` adds `vote_rounds.ends_at` (null: no time limit). `start_vote` takes `minutes` (0 for none, or 1 to 60). `core/votes.py` counts a round whose `ends_at` has passed as ended, without writing, and answers `ends_in` in the `vote` object while a timed round runs. `read_board_text` says when a timed round ends. Limits `VOTE_MINUTES` and `MAX_VOTE_MINUTES` (`whiteboard-backend.md`, sections 4, 5, 10 and 13).
- **Front end.** The time limit and "No time limit" in the vote dialog; `votetimer.js` (the deadline from `ends_in`, `m:ss`, the warning phase); the countdown in the voting bar, warning style in the last 10 seconds, "Time is up" and a pull at zero (`whiteboard-frontend.md`, section 10).
- **Product features.** Voting time limit (6.14).
- **Done when.** A 1-minute round counts down for two people on the dev server and on a `.beta` host, turns to the warning colour at the end and ends by itself with the same totals for both; "End vote" still ends a timed round early; a round with no time limit works as before. `tests/backend/test_votes.py` (`TimerTest`) covers the end by time, `no_vote` after it, `bad_input` minutes and a `pull` that writes nothing; `tests/backend/test_migrations.py` covers migration 004; `tests/gui/vote.test.js` covers the clock text, the warning and the deadline; flow 19 covers the round that ends by itself.
- **Rollback.** Migration 004 only adds a column. 0.12.x ignores it, so a timed round then runs until someone ends it.
- **Issue #66** (9 Dec 2026), from Camila's first visit as a guest: she tried to make a board and got `not_manager`, and nothing on the board list said whom to ask. The board list now tells someone who is neither the admin nor a manager "Want to make boards? Ask <admin's name> to make you a manager.", from `admin_name`, which `list_boards` already returned. This first part needed no back-end change and no migration; the request flow below adds both. Product 6.7 (board list) and `whiteboard-frontend.md`, section 15 (screens), say so. Tests in `tests/gui/askadmin.test.js`.
  - Then, the same day, Juan asked for the request flow too: "Ask to make boards" in that hint sends `request_manager`, which sets `people.manager_requested_at` (migration `005_manager_request.sql`, additive: 0.13.x ignores it). The admin sees "People · n asking" on the board list and a Badge "Asks to make boards" on the row, listed first; turning on Manager says yes and clears it, and "Dismiss request" (`dismiss_manager_request`, admin only) says no. `list_boards` gains `manager_requested` and `manager_requests`, `list_people` gains `manager_requested_at` for the admin. Product 3 and 6.7 (People list), `GLOSSARY.md` (Manager request), `SKILL.md`, and the backend, tech and frontend docs say so. Tests: `ManagerRequestTest` in `tests/backend/test_rules.py`, `Migration005Test`, and `tests/gui/askadmin.test.js`. **Done when.** A guest asks on the dev server, the admin sees the request in People, and turning on Manager gives the guest New board on their next list load; checked on the dev server, 9 Dec 2026.
- **Merged:** not yet.

### Step 15. Groups and asking for access (0.14.0, L)

**Superseded on 10 Dec 2026 by step 17 (0.16.0).** Group managers, access requests, several admins who keep People and Groups, and handing a board over are gone; Groups now give access to the boards that pick them. What follows is kept as the record of what 0.14.x and 0.15.x built.

Added on 9 Dec 2026 (tracking issue #73; proposal and its six decisions: "Whiteboard: groups and access proposal" on claude.ai). Groups replace the host-wide manager mark: every Group member creates boards in their Group, and a Group's managers see and manage every board in it. The admin stays above everything. Owners still invite people to a board as Editor or Viewer. Issue #62 (a new guest cannot create boards) was closed in favour of this. A person in no Group is told how to get in and can ask for access, which replaces issue #66's "Ask to make boards". Building started on 9 Dec 2026. It opens a new minor version, so the pull request that first changes `com.turbo.pizarra/` sets `version` to 0.14.0 by hand; the later parts get patch numbers from CI.

**Where it sits.** Juan has not decided yet. Either way the step is the same, and the migration puts everyone into one starting Group, so nobody loses a board on the day it ships.
- *After the pilot* (the proposal's recommendation): the pilot tests the MVP as agreed and tells us how many boards and people a Group needs. Step 15 is then the first step after step 13, and its release goes to `release/next` and to Production by the normal loop.
- *Before the pilot*: only if the team that runs the pilot already needs separate client and internal spaces. Step 13 then waits for it, and the pilot uses Groups.

The parts are sub-issues of #73, except part 7 (#122). Each waits for the one before it; parts 4 and 5 run side by side, part 6 follows parts 2 and 4, and part 7 was added after part 6.

| Part | Issue | Waits for | What |
|---|---|---|---|
| 1 | #74 | none | `GLOSSARY.md` (Group, Group member, Group manager, Access request) and the docs: product 3 and 6.7, tech 4 and 6, backend 4, 5, 10 to 13 and 15, frontend 3, 4, 15, 16, 18, 20 and 22, this step. No code. |
| 2 | #75 | 1 | Data and the calls that keep Groups. |
| 3 | #76 | 2 | Access rules: `board_role`, `list_boards`, creating, duplicating and handing over, owners who leave. |
| 4 | #77 | 2 | Groups in the People dialog. |
| 5 | #78 | 3 | Board list by Group, New board picker, members panel. |
| 6 | #81 | 2 and 4 | Asking for access when you join. |
| 7 | #122 | 2 and 4 | Several admins: the Host owner and the admins they mark. |
| later | #80 | Groups in use | Add a whole Group to a board in one step. Not in this step. |

- **Back end.** Migration `006_groups.sql`: `groups`, `group_people`, `boards.group_id`, `people.access_requested_at` and `access_note`; the starting Group "Pana team", every board in it, the old managers as its managers, everyone else on the People list as its members, waiting manager requests not copied (everyone is in a Group now); a repair step at the end of `install.sh` puts boards with no `group_id` (made by 0.13.x after a rollback) into "Pana team". New calls `create_group`, `rename_group`, `delete_group`, `set_group_manager` (admin only), `add_group_person`, `remove_group_person` (the admin or that Group's managers), `list_groups`, `request_access` and `dismiss_access_request`; `request_manager` and `dismiss_manager_request` stay one Release. `board_role` in `core/caller.py` gives `group_manager`, ranked like owner; `list_boards` adds the boards of the Groups a person manages and each board's Group; `create_board` and `duplicate_board` take `group_id` and check Group membership; `set_owner` hands to any member; removing a person from a Group or the People list gives their boards to the admin. New limits (50 Groups, 200 people per Group, a 60-character Group name, a 200-character note) and errors (`not_in_group`, `group_not_empty`, `name_taken`). Pana's calls follow the same `board_role`; `SKILL.md` says Pana can create a board in a Group (`whiteboard-backend.md`, sections 4, 5 and 10 to 13; `whiteboard-tech.md`, sections 4, 6 and 7).
- **Front end.** `ui/groups.js` (the Groups view inside People, for the admin and Group managers); `ui/people.js` (Group Badges per person, the "{n} asking" section, People for Group managers); `ui/newboard.js` (the Group Selector); `ui/list.js` (boards by Group, "Can manage", New board for every Group member); `ui/members.js` (the fixed "Can manage (Group)" rows, Make owner on any member); `ui/access.js` (the access message, the note, "Ask for access" and the ready message with Copy). Strings in English and Spanish. Pana design system components only (`whiteboard-frontend.md`, sections 3, 4, 15, 16, 18 and 20).
- **Mockups.** The "Whiteboard mockups" canvas gets a People artboard (the Groups view and the access requests), the board list by Group with the access message, the New board Group picker and the Group manager row in Members; then the files are copied into `docs/mockups/`.
- **Product features.** Groups (3, 6.7); asking for access (3, 6.7); the board list, members panel and People list as changed by Groups (6.7).
- **Done when.**
  - *Part 2.* Migration 006 runs on a copy of a 0.13.x database and keeps every board, member and owner; every board is in "Pana team", every old manager manages it, everyone else is in it, and no access request is open. A board with no `group_id` is in "Pana team" after `install.sh` runs again. Each Group call and each refusal has a test (a Group member trying to add people, a Group manager trying to create a Group, pick a manager or take another manager out of the Group, `delete_group` on a Group with boards). `whiteboard-backend.md` matches what was built.
  - *Part 3.* Every row of the rights table in `whiteboard-product.md`, section 3, is a back-end test, as the admin, a Group manager, a Group member and a guest outside the Group. A Group manager opens and changes a Group board without a `members` row and gets `not_member` on another Group's board. An owner taken out of a Group leaves their boards to the admin, still in the Group. A Group manager sees the Group's boards in Trash and restores them. `set_owner` hands to any member. The `SKILL.md` contract tests pass with `group_id`. Checked on the dev server with those four people.
  - *Part 3, as built (9 Dec 2026).* `tests/backend/test_access.py`: one test per row of the proposal's rights table, each for the admin, a Group manager, a Group member and the board's owner, editor and viewer, with a guest outside the Group and the manager of another Group refused on every row; plus the `group_id` choices, Trash, Pana's calls, owners who leave, and the old manager mark giving nothing. Nothing reads `people.manager`; `request_manager` now asks to join a Group. The members panel's Group manager rows wait for part 5, because the 0.13.x panel cannot show them; until part 5, the 0.13.x GUI also opens a Group board read-only for a Group manager who is not on it (it knows only `owner`, `editor` and `viewer`).
  - *Part 4.* The admin creates, renames and deletes a Group, marks and unmarks a Group manager, adds and removes people; a Group manager sees only their Groups and adds and removes people there, with no New Group and no manager items. Front-end tests cover both views. Checked on the dev server in English and Spanish. The mockups and `whiteboard-frontend.md` match the screens.
  - *Part 5.* The board list groups boards by Group, and a Group manager sees every board of their Groups; every Group member sees "New board" and picks the Group when in more than one; a person in no Group does not see it; the members panel shows Group managers as fixed rows; the phone view stays read-only. Front-end tests and flows 10 and 11 (`whiteboard-frontend.md`, section 22) cover a Group manager, a Group member and a person in no Group. A `.beta` check on the host with a real guest before Juan merges.
  - *Part 6.* A guest in no Group sees the message, asks once with a note, and the admin and a Group manager both see the request in People; adding the person to a Group clears the request and shows them "New board"; the ready message holds the admin's name, or "your admin" when there is none. Back-end and front-end tests; issue #66's tests (`ManagerRequestTest`, `tests/gui/askadmin.test.js`) moved to the new call.
  - *Part 6, as built (9 Dec 2026).* `request_access` (with `note`, at most 200 characters) and `dismiss_access_request` (the admin or any Group manager, since either could answer by adding the person to a Group); `request_manager` and `dismiss_manager_request` stay one Release as aliases. `ui/access.js` draws the message, the note, "Ask for access" and the ready message with Copy; `ui/people.js` has the "{n} asking" section with "Add to Group" (the Groups view's "Add people" step with the person ticked) and "Dismiss request", for the admin and for Group managers, whose People opens on it; "People" on the board list shows for Group managers too. #66's "Want to make boards?" hint, its strings and the admin-only Dismiss are gone. Tests: `AccessRequestTest` (`tests/backend/test_rules.py`), `DismissAccessRequestTest` (`tests/backend/test_access.py`), `tests/gui/access.test.js`. The open questions took the proposed answers: no Pana notify, and no asking to become a Group manager. The mockups do not show Groups yet (parts 4 to 6): the canvas still needs a People artboard and the access message.
  - *Part 7 (issue #122, added 9 Dec 2026).* Juan asked for several admins. The Host owner (the person who runs the host's Pana) is always an admin and cannot be unmarked or removed; the Host owner or any admin marks people on the People list as admins and unmarks or removes any other admin. Migration `007_admins.sql` adds `people.admin`; `set_admin` marks and unmarks; `core/caller.py` splits `is_host_owner` (no `people` row, boards owned as null) from `is_admin` (every admin right), and `mark_admin` sets the flag on every call, `hot.py` included. People shows the Host owner row, an "Admin" Badge and "Make admin" or "Remove admin". **Done when.** A guest marked admin passes every admin-only call, sees every board and all of Trash, manages every Group and owns the boards they create; any admin unmarks and removes another; a non-admin gets `admin_only` from `set_admin`; unmarking takes effect on the next call. Back-end tests (`tests/backend/test_admins.py`) and front-end tests; checked on the dev server in English and Spanish; a `.beta` check on the host with a real guest before Juan merges. Rollback: 007 only adds a column; 0.15.1 and earlier ignore it, and marked admins lose their rights until the code comes back.
  - *Whole step.* Every file named in part 1 still agrees with what was built.
- **Rollback.** Migration 006 only adds tables and columns and leaves `people.manager` as it was, so 0.13.x can still read the data: it ignores Groups and the old managers keep working. Boards created in 0.14.0 by a person who was not an old manager are then still theirs, but they cannot create more until the code comes back. Boards made by 0.13.x during the rollback have no Group; when 0.14.0 comes back, a repair step at the end of `install.sh` puts them in "Pana team" (made again if it was deleted). Manager marks and requests that 0.13.x makes during the rollback are not carried over: such a person is in no Group until the admin adds them.
- **Open.** Whether an access request should later also wake the host's Pana (`/_api/notify`; product document, section 11, item 12); off in 0.14.x (part 6). A Group member cannot ask to become a Group manager through Whiteboard; they ask the admin directly (part 6 took the proposed answer).
- **Merged:** not yet.

### Step 16. Board cards: thumbnails and Members (0.15.0, M)

Added on 9 Dec 2026 from the Whiteboard retro (issues #100 and #105; joint spec #109, decided by Juan in a grilling session the same day). Each card in the board list gets a small picture of the board and a row of the board's other Members, so people can tell boards apart without opening them. It comes after Groups part 5 (#78), which changes the same board list. It opened 0.15.0.

The parts are sub-issues of #109. Each waits for the one before it, except part 1, which stands alone.

| Part | Issue | Waits for | What | State |
|---|---|---|---|---|
| 1 | #115 | none | The Member row on the board card: `list_boards`' `members`, the AvatarGroup, the "shared with" label. | Merged (PR #123) |
| 2 | #116 | none | Draw a board into a small fitted picture, always in the light theme (`renderThumbnail`, `encodeThumbnail`, `readLightTokens`). | Merged (PR #121); token test follow-up PR #126 |
| 3 | #117 | 2 | Thumbnails on the card, through "Refresh thumbnail": migration 008, `save_thumbnail`, `get_thumbnails`, `thumb_version`, `thumbs.js`. | Merged (PR #125) |
| 4 | #118 | 3 | Redraw the thumbnail by itself when an Editor who changed the board leaves it or is idle for 2 minutes. | Merged (PR #129) |
| 5 | #119 | 3 | The thumbnail through Trash, the final delete and Duplicate (the copy starts with the original's picture). | Merged (PR #127) |
| 6 | #120 | 4 and 5 | The mockups and the host check. | Mockups done (canvas version `1796915750-661c`); host check open |

- **Back end.** Migration `008_thumbnails.sql` (one picture per board, WebP or JPEG, at most 32 KB, with the Board version it shows; `ON DELETE CASCADE`). `save_thumbnail` (editor; an older Board version is ignored, an empty image clears the picture), `get_thumbnails` (up to 20 ids, filtered to what the caller sees), and `list_boards`' `thumb_version` and `members` (`whiteboard-backend.md`, sections 4, 5 and 10; `whiteboard-tech.md`, sections 4 and 7).
- **Front end.** `png.js` shares its scene drawing with `renderThumbnail`; `canvas/tokens.js` gains `readLightTokens`; `thumbs.js` loads pictures in batches of 20, caches them by board id and `thumb_version`, and runs "Refresh thumbnail"; `ui/list.js` draws the tile and the Member row (`whiteboard-frontend.md`, sections 3, 15 and 17).
- **Product features.** Board cards (6.7).
- **Done when.**
  - *Parts 1 to 3.* `list_boards` returns `members` in the agreed order without the caller, the admin or Group managers who are not Members, and `thumb_version`; `save_thumbnail` lets an Editor save and refuses a Viewer and the manager of another Group, refuses an image over 32 KB or not WebP or JPEG, ignores an older Board version and clears on an empty image; `get_thumbnails` leaves out boards the caller may not see; migration 008 has a test. Front-end tests cover the tile's three states, the batches and the cache, "Refresh thumbnail" in the card menu (never on a phone), the Member row and its capped "+N" Tooltip, and a thumbnail drawn with light tokens in the dark theme (`tests/gui/thumbnail.test.js`, `tests/gui/cardthumbs.test.js`).
  - *Part 4.* An Editor who changed a board and leaves it, or stays idle for 2 minutes, sends a new picture; looking only, a Viewer and a phone send none; nothing is sent when the Board version has not moved since the stored picture.
  - *Part 5.* Trash keeps the picture, the final delete removes it, and Duplicate copies it.
  - *Part 6.* The "Whiteboard mockups" canvas shows the new cards, copied into `docs/mockups/`; a `.beta` check on the host with a real guest before Juan merges.
- **Rollback.** Migration 008 only adds a table. 0.14.x ignores it; the final delete still removes a board's picture through the cascade.
- **Merged:** parts 1 to 5. Part 6: the mockups are on the canvas and in `docs/mockups/` (10 Dec 2026, `Main.dc.html` and the new `PhoneList.dc.html`); the `.beta` check on the host with a real guest is still to run.

#### Board list grid: big Thumbnails that stay fresh (spec #171, 10 Dec 2026)

From Camila's design review (FigJam Take 2) and Juan's grill on #160, 10 Dec 2026. The board list becomes a grid of Board cards with big Thumbnails that stay fresh. The five parts are sub-issues of #171 and land in one pull request into `release/next`; CI raises the patch number as usual.

| Part | Issue | Waits for | What | State |
|---|---|---|---|---|
| 1 | #172 | none | Card details follow the design system: avatars in each person's colour with a centred white initial (also in "Who is here"), one "Shared with …" tooltip on the avatar row, the More button as tall as "New board", no shadow at rest. | Built (branch `claude/board-list-grid-cards-530be9`) |
| 2 | #173 | none | Sharper Thumbnails: 480×270, quality steps, a 320×180 fallback for busy boards; `board_version` from `list_boards`, `duplicate_board` and `restore_board`. | Built on its own branch |
| 3 | #174 | 1 | The grid of Board cards: about 260 px per card (3, 2, 1 a row), the list about 960 px, the Thumbnail on top, the name with "…" and ⋯, "Edited …", the placeholder and "Empty board", no "Hosted by". | Built (branch `claude/board-list-grid-cards-530be9`) |
| 4 | #175 | 2 | Thumbnails that stay fresh: drawn after 15 s idle; the list heals up to 3 out-of-date ones, latest first, with a Skeleton. | Built on its own branch |
| 5 | #176 | 3 | The mockups (canvas version `1796924574-afec`), the product doc and the glossary (**Board card**, **Thumbnail**). | Built (branch `claude/board-list-grid-cards-530be9`) |

- **Product features.** Board cards (6.7), as revised by spec #171.
- **Done when.**
  - *Parts 1 and 3.* The card's avatars show each person's colour with a white initial, light and dark; one tooltip on the row says "Shared with …" in English, Spanish and Portuguese; the More button and "New board" are the same height; cards have no shadow at rest. The list is a grid at 3, 2 and 1 cards a row as the width shrinks; a long name ends in "…" and shows in full on hover; an empty board's card says "Empty board"; no card says "Hosted by"; the empty state and the access message stay narrow. The e2e card run checks all of it in three languages, light and dark, on a computer and a phone.
  - *Parts 2 and 4.* Thumbnails are 480×270 (320×180 for a busy board); a changed board is drawn after 15 s idle; an Editor's list on a computer heals up to 3 out-of-date Thumbnails with a Skeleton, never a Viewer's or a phone's; a board built by Pana from chat gets its Thumbnail the next time an Editor opens the list.
  - *Part 5.* The canvas shows the grid (computer and phone, light and dark), copied into `docs/mockups/`; the product, frontend and backend docs and this plan agree.

### Retro follow-ups: voting, people colours, language (#135, 0.15.5)

Merged on 9 Dec 2026 as one pull request marked WIP, so parts may still change. Ported from changes made by hand on the installed 0.13.10 copy, and from Mau's retro notes. Not a numbered step: it changes features of steps 3, 10, 12 and 14.

- **Voting.** The winners (the single highest total, ties included) get a green wash, a solid green frame and a star; the dashed frame on the top three is gone. My dots carry a small X. The round closes 10 seconds after everyone on the board has used all their votes (`vote_rounds.all_voted_at`, `closing_in`, `VOTE_GRACE_SECONDS`); the phone view does not count. The bar shows "Winner: …" and a big clock.
- **People colours.** Ten colours of their own (`core/presence.py` `PALETTE`, `gui/colors.js`), from the person's email, moved to the next free one on a board when taken, kept for the whole visit. A Pana in a light shade of its person's colour with a dashed edge. One name per person over several elements. `list_members`, `list_people`, `list_boards`' `members` and the `pull` and `sync` replies (`my_color`) carry the colour.
- **Language.** Portuguese strings. Each person's screen language, set by their Pana with `set_language` and read with `get_language` (migration `009_languages.sql`), cached in the browser; with none, the browser, then English. `SKILL.md` tells every Pana to set it on first use.
- **Board list and toolbar.** "People" and "Trash" move into a "More" menu beside "New board". On narrow windows the toolbar scrolls sideways and the zoom control keeps its place.
- **Product features.** Voting results and closing (6.14); people colours (6.7, who is here); languages (6.12); board list (6.7).
- **Done when.** Back-end tests (`tests/backend/test_votes.py`, `test_language.py`, `test_presence_colors.py`, `test_migrations.py` for 009) and front-end tests (`tests/gui/closing.test.js`, `votefixes.test.js`, `strings.test.js` for Portuguese, `presence.test.js`) pass; the docs say what was built (10 Dec 2026). Still to do: a `.beta` check on the host with at least three people (colours, closing when everyone has voted) and a Pana that sets the language; PNG export does not draw the green winner marks yet.
- **Left out on purpose.** A lock on editing while a vote runs, and a Pana voting as its own participant.
- **Rollback.** Migration 009 only adds a table and a column. 0.15.4 and earlier ignore both: screens follow the browser again, and rounds no longer close when everyone has voted.

### Step 17. People, access and Groups, redesigned (0.16.0, M)

Added on 10 Dec 2026, after the second FigJam design review with Camila, Adolfo and Juan Ramírez (Granola, "(Hold) UnSaaScribe design review 2: FigJam") and Juan's decisions in a question-by-question session the same day (`whiteboard-product.md`, section 3). It replaces most of step 15, and the earlier design for this step from issue #163 (Admins keep Groups, every Group member views every Group board, Private boards, a People page of its own), which reached the docs the same day with spec #171 and was never built. There are two levels: the whole trick (the Host, Admins the Host marks, and Collaborators) and each board (one Owner for good, Editors and Viewers). A board belongs to one Group at most, and the Group gives everyone in it access to that board, "can view" unless the Owner changes it. Group managers, access requests and handing a board over are gone. It opens a new minor version, so the pull request that first changes `com.turbo.pizarra/` sets `version` to 0.16.0 by hand.

**Where it sits.** The design review set the goal of inviting the whole team and leaving FigJam on 11 Dec 2026, so this step comes before the pilot, and before the trick moves to the Official Tricks repo. Juan decides the order of those last two.

- **Back end.** Migration `010_access.sql`: `boards.group_role` (`viewer` by default) and `group_id` set to null on every existing board, so nobody gains access they did not have; Groups and their people stay. The repair step in `install.sh` that put boards with no Group into "Pana team" is removed. `board_role` in `core/caller.py` works out the Role in this order: Host, Admin, Owner, own `members` row, the board's Group with `group_role`, else `not_member`. `group_manager` is gone. New call `set_board_group` (owner). `create_board` takes an empty `group_id` as "No group" and any Group; `duplicate_board` gives the copy "No group". `list_boards` adds the boards of the caller's Groups and every Group for the filter. `list_people` and `list_groups` answer anyone, with emails only for the Host. Host only: `set_admin`, `add_person`, `set_person`, `remove_person`, `read_circle`, `set_admin_name`, the Group calls, `overview` and `housekeeping`. `add_group_person` takes Circle keys too. `delete_group` works at any time and clears the Group from its boards. `remove_person` makes the Host the Owner of the person's boards. Removed, answering `unknown_call`: `set_owner`, `set_group_manager`, `request_access`, `dismiss_access_request`, `request_manager`, `dismiss_manager_request`. `SKILL.md`: a Pana creates a board with "No group" unless its person names a Group (`whiteboard-backend.md`; `whiteboard-tech.md`, sections 4, 6 and 7).
- **Front end.** `ui/list.js` (one list, newest first, the filter All, Mine, Shared with me, one Group; "People" in the More menu for the Host only; no access message); `ui/newboard.js` (the Group picker, "No group" first, every Group); `ui/members.js` becomes "Who has access" (the board's Group and its Role at the top with the Group's people, the Host and Owner rows, own rows; no "Make owner", no "Can manage" rows); `ui/people.js` (the Host's dialog: Admin switch and "Remove from Whiteboard"; no "Add from Circle" step, no requests); `ui/groups.js` (Host only, AvatarGroup per Group, Circle people in "Add people", the delete warning); `ui/access.js` and its strings are removed. Strings in English, Spanish and Portuguese (`whiteboard-frontend.md`).
- **Mockups.** The "Whiteboard mockups" canvas gets "Who has access" with a Group, the board list filter and the New board Group picker, and the Host's People and Groups; then the files are copied into `docs/mockups/`.
- **Product features.** People, access and roles (3); board list, board cards, Trash, Who has access, People and Groups (6.7).
- **Done when.**
  - Every row of the rights table in `whiteboard-product.md`, section 3, is a back-end test, as the Host, an Admin, the Owner, an Editor, a Viewer, a person in the board's Group, and a Collaborator with no access.
  - A person in the board's Group gets the Group's Role without a `members` row, loses it on the next call after the Host takes them out of the Group, and a person's own row beats the Group's Role both up and down. The Owner always edits.
  - An Admin gets `host_only` from every Host-only call. `set_admin` by an Admin is refused.
  - `delete_group` leaves its boards with "No group", Trash included. `remove_person` makes the Host the Owner of the person's boards and takes them out of every Group.
  - Migration 010 runs on a copy of a 0.15.x database: every board keeps its Owner, Members and Roles, has no Group, and nobody can open a board they could not open before. Groups, their people and Admins are kept.
  - The removed calls answer `unknown_call`. The `SKILL.md` contract tests pass.
  - Front-end tests cover the filter, the New board picker, "Who has access" for the Owner and read-only for an Editor, and the Host-only People and Groups. Checked on the dev server in English, Spanish and Portuguese with the Host, an Admin and two Collaborators.
  - A `.beta` check on the host with a real Collaborator before Juan merges.
  - `GLOSSARY.md`, the product, tech, backend and frontend docs and the mockups agree with what was built.
- **Rollback.** Migration 010 only adds a column and clears `group_id`. 0.15.x reads the data again, but its repair step puts every board without a Group into "Pana team" and its Group managers come back from `group_people.manager`, so a rollback should be short. When 0.16.0 comes back, migration 010 does not run again, so every board in "Pana team" would open to everyone in it: the Host clears "Pana team" from those boards, or deletes it, before moving forward again (proposed).
- **Changed 11 Dec 2026 (Juan decided).** A board's Group always gets "can edit": there is no "can view" for a Group and no Group's Role picker. Migration `011_group_edits.sql` sets every `group_role` to `editor`; `create_board`, `duplicate_board` and `set_board_group` only store `editor`, and `set_board_group` refuses `viewer`. In "Who has access", "Add a person" comes first, and the Group's people show only as its AvatarGroup. The text above about the Group's Role "can view" describes 0.16.0 as first built. Done when: migration 011 runs on a 0.16.x database and every board's Group can edit; a person in the Group with a Viewer row of their own only views.
- **Merged:** not yet.

### Step 17b. UAT ideas: people, access and Groups made clearer (0.16.x, S; proposed)

Added on 10 Dec 2026 from the UAT of 0.16.0 on the staging host (issue #185; report `docs/uat/uat-2026-12-10.md`, "Usability ideas"). Seven small changes that make people, access and Groups clearer. It comes after the UAT bug fixes (issue #184), which touch the same files, and before the pilot. It does not open a new minor version: CI raises the patch number after the merge, as for any pull request (proposed).

- **Back end.** `list_people` gives the Host each person's `owned`, the boards they own, Trash included (`whiteboard-backend.md`, section 10; `whiteboard-tech.md`, section 7). `list_groups` already answers each Group's `boards`. No new call.
- **Front end.** `ui/members.js`: the direct Role takes precedence (see #199 below). Removing a row has Undo in the Toast, with no AlertDialog; `openMembers` also opens from the board card. `ui/list.js`: "Who has access" in the card's menu for the Owner, the Host and Admins, not on a phone. `ui/people.js`: "Remove from Whiteboard" says how many boards move to the Host. `ui/groups.js`: "2 people · 4 boards" per Group, "Add 2" in "Add people", and a new Group opens at once with "Add people" focused. Strings in English, Spanish and Portuguese (`whiteboard-frontend.md`, sections 15 and 18).
- **Product features.** Who has access, People, Groups and the board list (6.7).
- **Done when.**
  - A person with both a direct Role and Group access appears once under Direct access. The row explains which Role applies (#199).
  - Removing a person's row shows a Toast with Undo; Undo gives the row back with the same Role. No Dialog opens on top of "Who has access".
  - "Remove from Whiteboard" says "They own 3 boards; you become their Owner." (and the forms for 1 and 0), and the number equals what `remove_person` answers, Trash included. A back-end test covers `owned`, and that only the Host gets it.
  - The Groups list shows "{n} people · {b} boards" per Group, with the same b as the delete warning.
  - The board card's menu has "Who has access" for the Owner, the Host and Admins, not for Editors or Viewers and not on a phone; a change made there shows on the card when the list reloads.
  - "Add people" in a Group says "Add 2" when two are ticked and is disabled at zero.
  - "New Group" opens the new Group with focus on "Add people".
  - Front-end tests cover each idea; `strings.test.js` passes in all three languages. Checked on the dev server, wide, narrow and phone, and on the host.
  - The product, frontend, backend and tech docs agree with what was built.
- **Rollback.** Nothing is stored: `owned` is a count, and older GUIs ignore the field.
- **Merged:** not yet.

### Board sharing (#199, 0.16.x)

- **Scope.** Update “Who has access” (6.7) in all three languages. This replaces step 17's avatar preview and step 17b's proposed duplicate row. Keep the existing access rules and events.
- **Done when.** The Owner comes first. Direct access starts open and Group access starts closed. Each section can collapse, preview five people or show all. Search finds people in a closed section. Adding a person, changing a Role and confirming a Group change all stay in one panel. A direct Role wins and Undo restores it after removal. Check large and small boards, a narrow screen and read-only access.

### Alignment guides (#208, 0.16.x, S)

- **Scope.** Snapping and guides while moving and resizing (6.1 "Alignment guides"): `gui/canvas/snap.js` (pure functions), the guides drawn on the overlay, the limits `SNAP_PX`, `SNAP_TOUCH_PX`, `SNAP_STICK_PX` and `SNAP_MAX_CANDIDATES`. Front end only: no new call, no migration.
- **Done when.** `tests/gui/snap.test.js` covers edges, centres, equal gaps, the held snap, resize edges and sizes, and one guide per axis. On the dev server: a moved sticky snaps to a neighbour's edge and centre, and to an equal gap, with one guide per axis; Ctrl or Cmd turns snapping off; a resized shape snaps its dragged edge or its width, with no guide where its text height or minimum size keeps it from the line; an Alt-drag copy snaps to its original; nothing is sent until the pointer is let go.

### Voting review fixes (#169, 0.16.x, S)

Agreed on 10 Dec 2026, from Camila's second design review ("FigJam Take 2") and Juan's decisions in a question-by-question session. One pull request. Not a numbered step: it changes features of steps 10 and 14 and of #135.

- **Back end.** While a round runs, `sync` with element changes, `rename_board`, `delete_board`, `set_member`, `add_circle_member`, `remove_member` and `set_board_group` are refused with `vote_running`, for everyone, the Host and Panas included; `sync` still takes element changes in the first 5 seconds (`VOTE_START_GRACE_SECONDS`). `SKILL.md`: on `vote_running`, a Pana tells its person a vote is running and offers to do it once the vote ends. No migration.
- **Front end.** The board read-only during a round (tools and board menu disabled in place, with a tooltip; changing keys do nothing); the open text edit and unsent changes sent when a round is first seen, then nothing; no "Leave vote"; the bar with only the prompt, votes left and "End vote"; a clock pill at the top right, also for "Everyone has voted"; a "Time limit" Switch that hides the minutes; hearts in my colour instead of dots with an X, and a heart cursor over what I can vote on; the hint as a first-use tip; winners with a thin green border and a "★ 5" pill, no wash; "Vote ended. Most votes: …" in the bar. New strings in English, Spanish and Portuguese.
- **Product features.** Voting round, voting mode and results (6.14).
- **Done when.**
  - Back-end tests show every listed call refused during a round for an Editor, the Owner, an Admin, the Host and a call with `via: pana`; a `sync` in the first 5 seconds accepted, and one after refused; `vote`, `end_vote`, `pull`, a presence-only `sync`, `save_thumbnail` and `duplicate_board` still working.
  - On the dev server with two people: someone typing in a sticky when the other starts a round keeps their text; nobody can change the board until the round ends, and everything works again after it; Escape does not leave voting mode.
  - The clock pill counts down a 1-minute round at the top right, turns to the warning colour, and shows "Everyone has voted · 0:10" in a timed and an untimed round; the bar holds only the prompt, votes left and "End vote".
  - Hearts in my colour, no X, "Click to take back" on hover; the heart cursor only over a sticky, shape or text box while I have votes left; the first-use tip once per device.
  - Winners readable on every sticky colour, light and dark: a 2-pixel green border and a "★ n" pill, other ideas a grey pill; the bar says "Vote ended. Most votes: … (n)", and "Most votes, tied: …" on a tie; the PNG export unchanged.
  - Turning "Time limit" off hides the minutes and starts an untimed round.
  - A Pana asked to add stickies during a round says a vote is running and does nothing; after the round it can.
  - The product, tech, back-end and front-end docs, `SKILL.md` and the mockups agree.

### Voting dialogs, one timer and past votes (#209–#212, #214–#216, 0.16.x, M)

From Camila and Adolfo's voting test on 15 Dec 2026 (issues #209 to #219; this entry covers the voting dialogs, the timer and the history; the vote marks are #213 and undo #218 and #219, in their own pull requests). Mockups: the "Retro 15 Dec: proposals" page of the Whiteboard mockups canvas (`R1215StartVote`, `R1215EndForAll`, `R1215VoteBar`, `R1215Results`, `R1215PastVotes`, `R1215Timer`). Juan decided on 15 Dec 2026: past votes move from Phase 2 into the MVP; only the starter ends a round, and the Owner, the Host or an Admin only when the starter has left the board. Not a numbered step.

- **Back end.** Migration `013_vote_history.sql` (`vote_rounds.end_reason`, index `vote_rounds_board`). `start_vote` keeps older rounds (up to `MAX_PAST_VOTES`, 50) instead of deleting them, closes a round that ended by itself, and takes an empty `prompt`. `end_vote` for the starter, and for an `owner` check only while the starter is not on the board; the `vote` object gains `here` and `waiting` for whoever can end, and `people`, `votes`, `ended_at`, `end_reason` and `votes_each` once ended. New calls `list_votes` (query) and `show_vote_results` (event). `clear_vote_results` keeps the round. `read_board_text` handles a round with no question. `SKILL.md` names the two calls.
- **Front end.** `ui/timepicker.js`, one time picker (a clock with − and +, preset ToggleButtons) for the board timer and the vote dialog, and one clock pill (`.timer-pill`) for both. "Start a vote" redesigned: optional question, a votes stepper, the time picker, one hint line, "Past votes (n)". The vote bar holds the question, my votes left as hearts, the clock and "End for all" (or "Started by …"); the top-right clock pill is gone. "End for all" asks first and names who still has votes left. `ui/voteresults.js`: the "Vote results" dialog with "This vote" and "Past votes", opened for everyone when a round ends, and the read-only past round with "Show on board". New strings in English, Spanish and Portuguese.
- **Product features.** Voting round, voting mode, results and past votes (6.14); shared timer (7.6).
- **Done when.**
  - `tests/backend/test_votes.py` covers: older rounds kept, newest first, capped at 50 with their votes; an empty question; `end_vote` refused to the Owner while the starter is here and allowed once they left; `here` and `waiting` only for whoever can end; `end_reason` for each way a round ends, also before it is written; `show_vote_results` and `clear_vote_results` with past rounds; `list_votes` writes nothing. `test_migrations.py` covers 013.
  - `tests/gui` covers the time picker's steps and presets, the vote bar's hearts and starter-only button, and the ranked results with ties and "Show all".
  - On the dev server with two people: one starts a vote by clicking "Start vote" without a question; the other sees "Started by …" and no "End for all"; the starter's confirm names who has votes left; both see the results dialog when it ends; a second vote leaves the first in "Past votes", and "Show on board" brings its totals back. The board timer and the vote dialog show the same picker; the vote clock sits in the bar.
  - The product, front-end, back-end and tech docs agree with the build.
- **Rollback.** Migration 013 only adds a column and an index. 0.16.12 and earlier ignore both: they show only the newest round, and their next `start_vote` deletes the past rounds.

### Step 13. Pilot and first Production release (1.0.0)

- An internal team session on Juan's Pana, run from `release/next`, with at least three people and their Panas.
- Fixes from the pilot go through the normal loop as `0.12.x`.
- **Done when.** The pilot runs without data loss and every MVP feature in section 6 has been used. Then `release/next` is fast-forwarded into `main` as `1.0.0`, and teammates may install Production. Client workshops start after this.
- **Merged:** not yet.

## 6. Every MVP feature and its step

From `whiteboard-product.md`, section 6. A feature added there needs a row here.

| Product section | Feature | Step |
|---|---|---|
| 6.1 | Infinite canvas; pan; zoom and zoom to fit; back to content | 2 |
| 6.1 | Select; move and nudge; resize; delete; layer order | 3; Alt + resize from the centre, spec #178 part B |
| 6.1 | Alignment guides (snapping on move and resize) | #208 (0.16.x) |
| 6.1 | Copy, paste and duplicate; undo and redo | 8; Alt-drag keeps the original and shows its copy, spec #178 part B |
| 6.1 | Toolbar and shortcuts | 2 (shell), each step adds its tool, 12 (shortcuts panel); small, quiet controls, spec #178 part C |
| 6.2 | Sticky note; colours; two widths and growing height; author name; Quick-add | 3; joined by an arrow and on shapes too (as built since 0.13.x), the nearest plus only and its preview, spec #178 part B |
| 6.3 | Shapes; text inside a shape; fill; text box; bold, lists and links | 4; text size in the formatting bar only (spec #178 part C; not in the options bar, 10 Dec 2026) |
| 6.4 | Arrow tool; straight or elbow; label | 5; open head and style as icon buttons, spec #178 part C |
| 6.5 | Basic table | 7 |
| 6.6 | Section; section colour; lock and unlock | 6 |
| 6.7 | Live changes; who is here; selection lock; autosave | 3 |
| 6.7 | People colours (ten colours from the email, one per person on a board; a Pana's light shade) | #135 (0.15.5) |
| 6.7 | Board list and Who has access | 2, 3, 15, 17 (roles and Groups), 17b (Undo and card menu), #199 (inline sharing, direct and Group access, search and previews) |
| 6.7 | People (the Host's dialog: Admins, Remove from Whiteboard) | 3; Groups in 15; Host only in 17; the board count in Remove from Whiteboard in 17b |
| 3, 6.7 | Admins (marked by the Host; manage every board) | 15, part 7; narrowed in 17 |
| 3 | Host, Collaborators, one Owner for good, removing a person gives their boards to the Host | 17 |
| 3, 6.7 | Groups (made by the Host; a board belongs to one Group at most, which gives its people access with one Role; Groups view in People) | 15; redesigned in 17; board count, "Add 2" and opening a new Group in 17b |
| 6.7 | Board cards (thumbnail, Member row, Refresh thumbnail; the grid, big Thumbnails that stay fresh, spec #171) | 16 |
| 6.7 | Trash | 9 |
| 6.8 | PNG export | 12 |
| 6.9 | Pana from chat | 11; refused changes and branches back, spec #183 |
| 6.10 | Smooth to use | 3 (gate), checked again in 12 |
| 6.11 | Phones | 12 |
| 6.12 | Languages and themes | 2, then every step; each person's saved language and Portuguese in #135 (0.15.5) |
| 6.12 | Keyboard and contrast | 12 |
| 6.13 | Hint on an empty board; shortcuts panel; first-use tips | 12; each tip once, seen when it shows, spec #178 part D |
| 6.14 | Voting round; voting mode; results | 10 |
| 6.14 | Voting time limit (countdown, ends by itself) | 14 |
| 6.14 | Winners in green; closing when everyone has voted; X on my dots | #135 (0.15.5) |
| 6.14 | Optional question, votes stepper, one time picker; vote clock in the vote bar; "End for all" for the starter only; results dialog; past votes | #209–#212, #214–#216 (0.16.x) |

## 7. Changes to make outside this repo

Juan does these; Claude Code only prepares them.

- **Backstage.** Done on 7 Dec 2026: `com.turbo.pizarra` is linked to this repo with Backstage's per-trick repo link. Before step 1: switch the trick from Production to Development, so it tracks `release/next`. The teammate links their own install the same way.
- **GitHub.** Give the step-1 teammate read access to this repo.
- **Pana's Notepad.** Replace `notes/pizarra-spec.md` and `notes/pizarra-prompts.md` with one note, `notes/pizarra.md`:

  > Whiteboard is built from the GitHub repo juanelojga-turbotime/pizarra (trick folder `com.turbo.pizarra/`). The old spec and build prompts are obsolete. How to use Whiteboard from chat is in the trick's skill doc.

# Whiteboard

Whiteboard is a whiteboard trick for Pana, meant to replace the team's FigJam subscription for internal work and client workshops. It aims at the full range of FigJam, reached in phases: MVP, Phase 2, Phase 3.

It was called Pizarra until 9 Dec 2026. The trick id stays `com.turbo.pizarra` (folder, manifest `id`, Backstage link), and so do the GitHub repo `juanelojga-turbotime/pizarra` and old notes on Pana. Everything else says Whiteboard; the Spanish interface calls a board a _tablero_. The data file was `pizarra.db` and the tips key `pizarra.tips.v1`: the code takes both over once.

Status: building. The plan is agreed (7 Dec 2026). Step 1 (probe, 0.1.1, PR #9) and step 2 (skeleton, roles and members, 0.2.0, PR #10) are merged. Step 3 is split in two pull requests: 3A (0.2.1) brings step 2's code in line with the new roles, managers and the People list, and its follow-up (0.2.2, issue #14) knows people by their Pana user, not by email; 3B (0.3.0) adds stickies, live sync and the two gates; issue #17 (0.3.2) makes the quick-add pluses clickable and leaves the side handle as the only width switch. Issue #21 (0.3.3) makes the members panel offer the host's Circle. Step 4 (0.4.0) adds shapes, text boxes and bold, lists and links; Juan started it before the two gates ran on the host. Issue #24 (0.4.1) makes People clearer: the admin as the first row, "Add from Circle" as a second step in the same Dialog, and the sharing steps at the top. Step 5 (0.5.0) adds arrows, also before the gates. Step 9 (0.6.0) adds the board menu, Trash and housekeeping. Step 6 (0.7.0) adds sections and lock and unlock. Step 7 (0.8.0) adds tables. Step 10 (0.9.0) adds voting. Steps 6, 7 and 10 (voting) were built at the same time, each with its own minor version. Step 8 (0.10.0) adds undo and redo, copy, paste and duplicate. Step 11 (0.11.0) adds Pana from chat (`read_board_text`, server-side placement, the complete `SKILL.md`), built at the same time as step 8. Steps 4 to 11 are merged (PRs #23, #26, #28 to #33). Step 12 (0.12.0) adds PNG export, the read-only phone view, the shortcuts panel, first-use tips, the empty-board hint, the hidden list and the contrast check; step 14 (0.13.0, 8 Dec 2026) adds a time limit to voting rounds, 3 minutes by default, and comes before the pilot; step 13 (the pilot) comes after them. Step 15 (0.14.0, tracking issue #73, started 9 Dec 2026) adds Groups: every Group member creates boards, a Group's managers see every board in it, and a person in no Group can ask for access; it replaces the host-wide manager mark. Juan has not decided whether it comes before or after the pilot. Its part 7 (issue #122, 9 Dec 2026) adds several admins: the Host owner, who runs the host's Pana, marks people on the People list as admins, and any admin has every power except sharing Whiteboard in Pana. Step 1's checks on the host, 3B's host checks and the two gates are still to run.

## What is where

- `GLOSSARY.md`: the domain words every document uses (Element, Arrow, Section, Lock, Selection lock, Board version, Release, Host, Host owner, Admin, Guest, People, Group, Group member, Group manager, Access request, Member, roles including Owner, Voting round, Vote), with the words to avoid. Use these words in every doc and in the code; change the glossary first if a term changes.
- `docs/whiteboard-product.md`: what Whiteboard will do, feature by feature: people and roles, the Pana design system, the MVP in detail, Phase 2, Phase 3, what is not planned, the master list of FigJam features with their phase, and the open platform risks. The source of truth for scope.
- `docs/whiteboard-backend.md`: the MVP back end in full, standalone: handlers, database, change format, sync and presence, every call, errors, limits, housekeeping and tests. Written 5 Dec 2026. It must agree with `whiteboard-tech.md`.
- `docs/whiteboard-frontend.md`: the MVP front end in full, standalone: modules, drawing, text editing, the sync loop, undo, screens, strings, errors shown and tests. Written 7 Dec 2026. It must agree with `whiteboard-tech.md` and `whiteboard-backend.md`.
- The old spec, build prompts and features overview were removed on 4 Dec 2026. They are in git history (commit `0e01ff9`). 
- `docs/whiteboard-tech.md`: how the MVP is built: build rules, data model, sync, roles per call, queries and events, gates, and how development and versions go through Backstage and GitHub. If it disagrees with the product document about behaviour, the product document wins.
- `docs/whiteboard-plan.md`: the implementation plan for the MVP: the decisions on how it is built, the loop for each step, testing on and off the host, the steps in order with their "Done when", and which step builds each MVP feature. Agreed 7 Dec 2026.
- `com.turbo.pizarra/`: the trick itself. Only this folder reaches installs.
- `dev/` (from step 1): the local dev server that runs the real handlers with Pana's environment contract. Never ships.
- `docs/pana-platform.md`: everything known about Pana and its trick platform, with a confidence mark on each fact, plus the open questions and the project context.
- `docs/mockups/`: a copy of the "Whiteboard mockups" Design canvas on claude.ai, which shows the six MVP screens. Edit the canvas, not these files, and then copy the files here again. Keep the mockups in step with the product document.
- `docs/flows/`: one PNG per flow of the built trick (0.2.0, step 2): screenshots of the dev server with the queries and events each step makes. Sample data only. Taken 7 Dec 2026; they show the trick as built, not the plan, and still carry the old name Pizarra. `docs/flows/groups/` holds dev-server screenshots of the Groups view in People (issue #77), of the board list by Group, the New board Group picker and the members panel (issue #78), and of asking for access (`access-*`, issue #81), 9 Dec 2026, in English and Spanish.
- `docs/research/figjam-videos/`: transcripts of six FigJam tutorial videos (five English, one Spanish). The raw material behind the feature list. Reference only: do not edit them.
- `docs/research/figjam-docs.md`: links to Figma's official FigJam docs (the Help Center guide and category, and the plugin API's FigJam page). Reference only, for how a FigJam feature behaves.

## How Whiteboard gets built

- Pana is a personal AI agent; a trick is a small app living on one Pana. Claude Code writes Whiteboard's code directly in this repo; there are no build prompts (decided 7 Dec 2026). Pana runs the code on the host and answers the live checks.
- Backstage links `com.turbo.pizarra` to this repo (its per-trick repo link) and installs `com.turbo.pizarra/` from it. Every pull request, docs included, goes into `release/next`, the default branch. `main` is Production and moves only by fast-forward; the first time is after the internal pilot.
- The loop for each step is in `docs/whiteboard-plan.md`, section 3: feature branch, local tests and `dev/server.py`, pull request, a `.beta` check on the host when the step needs one, Juan merges.
- Version in `manifest.json`: pull requests leave `version` alone. After a merge into `release/next` that changes `com.turbo.pizarra/`, GitHub Actions raises the patch number and pushes a commit "Version X.Y.Z" (`.github/workflows/version-bump.yml`, `dev/bump_version.py`). So parallel pull requests never fight over a number. The one exception: a step that opens a new minor version (for example 0.13.0) may set `version` by hand in its pull request, and then CI does not raise it again. `main` gets the version by fast-forward from `release/next`.
- The docs are not synced to Pana's Notepad any more. Juan replaces the old `notes/pizarra-spec.md` and `notes/pizarra-prompts.md` with one pointer note.

## Working rules

- Before asking Pana a platform question, read `docs/pana-platform.md`. Ask only what is missing, and write the answer into that file straight away with the date and a confidence mark (confirmed, stated, unverified, observed).
- Pana's chat is at `https://stage.dontfuckwithsancho.com`. Juan must be signed in. Phrase questions as "questions only, don't build, change or send anything". Use the `ask-pana` skill (`.claude/skills/ask-pana/`): it starts every session with `/new` and waits for it to finish before asking.
- Never press the reply buttons on other pending messages in Pana's chat, and never answer other people through it. Those are Juan's decisions.
- Keep the product document and the technical design in step: a behaviour changed in one must be changed in the other.
- Keep the product document and the plan in step: a feature added to `whiteboard-product.md` section 6 needs a row in `whiteboard-plan.md` section 6, and its step's "Done when" must cover it.
- Respect the phases and the "Not planned" list in `whiteboard-product.md`. If a request conflicts with them, point it out before changing anything.
- The trick's interface uses the Pana design system and its components only (the Design System trick, `com.turbo.paco-template`). Details are in `docs/pana-platform.md` section 6.
- No Figma API connection, no FigJam plugin and no reading of FigJam's `.jam` files. Import from FigJam goes through Pana, from a PDF export plus an optional CSV of stickies and tables (Phase 3). Juan decided this on 4 Dec 2026.
- Platform limits that shape every design choice: one process per call, 30 s timeout, about 100 KB per input field (each field is one environment variable, capped at 128 KiB by Linux), about 2 MB for the whole call, no WebSocket or push (polling only), guests need their own Pana. Details are in `docs/pana-platform.md`.
- Excalidraw and FigJam are behaviour references only. Never copy their code or assets.

## Writing style for the docs

- Plain words and short sentences, as the product document already does. Many readers are not native English speakers.
- The trick's interface is in English and Spanish; the documents are in English.
- Commit only when Juan asks. Pull requests go into `release/next`.

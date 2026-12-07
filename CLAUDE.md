# Pizarra

Pizarra is a whiteboard trick for Pana, meant to replace the team's FigJam subscription for internal work and client workshops. It aims at the full range of FigJam, reached in phases: MVP, Phase 2, Phase 3.

Status: planning. There is no code in this repo yet, only documents.

## What is where

- `GLOSSARY.md`: the domain words every document uses (Element, Arrow, Section, Lock, Text lock, Board version, Release, Host, Guest, Member, roles), with the words to avoid. Use these words in every doc and prompt; change the glossary first if a term changes.
- `docs/pizarra-product.md`: what Pizarra will do, feature by feature: people and roles, the Pana design system, the MVP in detail, Phase 2, Phase 3, what is not planned, the master list of FigJam features with their phase, and the open platform risks. The source of truth for scope.
- `docs/pizarra-backend.md`: the MVP back end in full, standalone: handlers, database, change format, sync and presence, every call, errors, limits, housekeeping and tests. Written 5 Dec 2026. It must agree with `pizarra-tech.md`.
- `docs/pizarra-frontend.md`: the MVP front end in full, standalone: modules, drawing, text editing, the sync loop, undo, screens, strings, errors shown and tests. Written 7 Dec 2026. It must agree with `pizarra-tech.md` and `pizarra-backend.md`.
- The old spec, build prompts and features overview were removed on 4 Dec 2026. They are in git history (commit `0e01ff9`). 
- `docs/pizarra-tech.md`: how the MVP is built: build rules, data model, sync, roles per call, queries and events, gates, and how development and versions go through Backstage and GitHub. If it disagrees with the product document about behaviour, the product document wins.
- The build prompts are not written yet. Juan asked to wait (4 Dec 2026). Do not write them until he asks.
- `docs/pana-platform.md`: everything known about Pana and its trick platform, with a confidence mark on each fact, plus the open questions and the project context.
- `docs/mockups/`: a copy of the "Pizarra mockups" Design canvas on claude.ai, which shows the six MVP screens. Edit the canvas, not these files, and then copy the files here again. Keep the mockups in step with the product document.
- `docs/research/figjam-videos/`: transcripts of six FigJam tutorial videos (five English, one Spanish). The raw material behind the feature list. Reference only: do not edit them.

## How Pizarra gets built

- Pana builds the trick, not this repo. Pana is a personal AI agent; a trick is a small app living on one Pana. Juan pastes each prompt into Pana's chat.
- Pana reads its own Notepad, not this repo. The files in `docs/` are the working copies. A change here is not live until it is synced to Pana's Notepad, so say so whenever you edit them.
- Pana's Notepad still holds the old `notes/pizarra-spec.md` and `notes/pizarra-prompts.md`. They describe the old, smaller scope. `pizarra-product.md` is not in the Notepad yet.
- When new build prompts are written, they refer to `notes/...` paths on purpose. Keep them that way.
- The trick's code will be versioned by Pana's Backstage trick in a separate private GitHub repo, not here.

## Working rules

- Before asking Pana a platform question, read `docs/pana-platform.md`. Ask only what is missing, and write the answer into that file straight away with the date and a confidence mark (confirmed, stated, unverified, observed).
- Pana's chat is at `https://stage.dontfuckwithsancho.com`. Juan must be signed in. Phrase questions as "questions only, don't build, change or send anything".
- Never press the reply buttons on other pending messages in Pana's chat, and never answer other people through it. Those are Juan's decisions.
- Keep the product document and the technical design in step: a behaviour changed in one must be changed in the other.
- Keep the product document and any build prompts in step: a feature added to one needs its counterpart in the other, including the "Done when" line.
- Respect the phases and the "Not planned" list in `pizarra-product.md`. If a request conflicts with them, point it out before changing anything.
- The trick's interface uses the Pana design system and its components only (the Design System trick, `com.turbo.paco-template`). Details are in `docs/pana-platform.md` section 6.
- No Figma API connection, no FigJam plugin and no reading of FigJam's `.jam` files. Import from FigJam goes through Pana, from a PDF export plus an optional CSV of stickies and tables (Phase 3). Juan decided this on 4 Dec 2026.
- Platform limits that shape every design choice: one process per call, 30 s timeout, about 2 MB payload, no WebSocket or push (polling only), guests need their own Pana. Details are in `docs/pana-platform.md`.
- Excalidraw and FigJam are behaviour references only. Never copy their code or assets.

## Writing style for the docs

- Plain words and short sentences, as the product document already does. Many readers are not native English speakers.
- The trick's interface is in English and Spanish; the documents are in English.
- Commit only when Juan asks.

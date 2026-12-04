# Pana platform reference

Everything we know about Pana that matters for building Pizarra. Read this before asking Pana anything. When Pana answers something new, add it here with the date.

Last updated: 4 Dec 2026.

How to read the confidence marks:

- **Confirmed**: Pana checked it against shipped tricks or its own files, or we saw it ourselves.
- **Stated**: Pana said it, without saying how it checked.
- **Unverified**: Pana could not confirm it. Needs a test before the spec relies on it.
- **Observed**: seen in the staging app, not asked.

## 1. What Pana is

- Pana is a personal AI agent. Each person has their own instance ("your Pana"). Staging is at `https://stage.dontfuckwithsancho.com`, opened with `?instance=<id>`. (Observed)
- Sign-in is Google, Apple or email. The agent runs on the person's own Claude Pro or Max subscription; ChatGPT, an API key and OpenRouter are alternatives. (Observed on the onboarding page)
- The main screen is a chat with the Pana. It answers in short messages and often offers reply buttons. `/new` starts a fresh conversation. (Observed)
- A left sidebar lists built-in areas and installed tricks. On Juan's staging Pana: Invite, Routines, Notepad, Circle, Settings, Engineering Loop, Grill Me, Second Brain, Area QA, Claude Connector, Backstage, Claude Login, keypaste, Todo Lists, TuGestion, Turbo Academy, Cert Tracker, Sites Display, Tablero Area, Squad Match, Channels, Design System. (Observed)
- Panas talk to each other. Juan's Pana exchanges messages and files with Spock, the Pana on Ramírez's side. (Observed)
- Routines are scheduled jobs that wake the Pana. Each run costs tokens, so frequent routines are expensive. (Stated)
- Each Pana runs on a host VPS with 2 vCPUs. If it is offline, everything it hosts is offline. (Stated, from the spec)

## 2. Tricks

A trick is a small app that lives on one Pana.

### Anatomy

- A folder with: a manifest (name, icon, queries and events with field types), a short skill doc, install and uninstall scripts, a `gui/` folder, and one handler script per query or event. (Stated)
- State lives in the trick's own data folder. There is no platform database and no locking. (Stated)
- The skill doc is how the Pana learns to use the trick from chat. (Stated)

### GUI

- Plain static files: HTML, JS modules, CSS. No build step. Vendored libraries are fine. No CDN. No bundle size cap. (Stated)
- Runs in an iframe inside Pana's panel and talks to the back end through the trick SDK. (Stated)
- Pana already draws a back arrow and the trick's title above the iframe. (Stated)
- On desktop the panel is about half the screen. (Stated)
- No phone or desktop flag. Detect with `pointer: coarse`, `hover: none` and the panel width. iOS uses WebKit, Android uses Chromium WebView. (Stated)
- Language: tricks follow Pana's language setting (English and Spanish). (Stated)

### What the iframe can do

| Capability | Status | Detail |
|---|---|---|
| Open an external link in a new tab | Confirmed | eng-loop, invites and notepad use `target=_blank` |
| Read a query string on boot, such as `?board=42` | Confirmed | A card sent by the Pana can carry it. Treat it as untrusted and look the id up |
| Download a file made in the browser | Confirmed | Notepad does this for its exports |
| Copy to the clipboard | Confirmed | Panas, invites and eng-loop do it |
| Read the clipboard on paste | Unverified | Test before the build |
| Play a sound with Web Audio | Unverified | No trick does it yet; iframe permissions unknown. Test before the build |
| Fullscreen API | Unverified | Gate for the project. Test before the build |
| Capture keyboard shortcuts before the app does | Unverified | Test before the build |

### Back end

- One process per call. Inputs arrive in environment variables. The handler prints JSON. (Stated)
- 30 s timeout per call. (Stated)
- About 2 MB payload per call, because inputs travel in environment variables. (Stated)
- No long-running process, no WebSocket, no server push. Live features must poll. (Stated)
- Python startup costs 30 to 50 ms per call on the host, so hot paths should not start Python. (Stated)
- Use SQLite transactions and version checks for consistency. (Stated)

### Who is calling

- Every call from a guest arrives with the guest's email attached. (Stated)
- Whether the SDK also gives a display name or avatar is **unverified, likely email only**. Until tested, take names from the trick's own member list.

## 3. Sharing a trick

- Pana has trick sharing: you share a trick with another person who has their own Pana. (Stated)
- The guest's Pana serves the screen; every call goes through the platform to the host's Pana. (Stated)
- Guests use the host's live copy, so they always see whatever version the host has installed, immediately. (Confirmed by Pana, 3 Dec)
- Guests need their own Pana. There is no public route and there are no public links. (Stated)
- A trick shared with you shows in your sidebar with the sharer's email and "Pending invitation". Opening it asks "Join <trick>?" and says the sharer "invited you to view and edit this trick", with Decline and Accept. (Observed, 4 Dec 2026, on the Design System trick shared by Camila)
- Sharing the trick gives access to the trick, not to specific data. Per-board access is the trick's own job.

## 4. Backstage (versions for tricks)

Backstage is a trick that keeps other tricks in a GitHub repo.

- The repo is only storage. Backstage installs from it, saves changes back as pull requests, and rolls back. (Stated)
- One folder per trick at the repo root, named by trick id. (Stated)
- You pick the repo in Backstage's settings. It must already exist and be reachable by your connected GitHub account (personal or org). Backstage does not create it. (Stated)
- Branches are channels: `main` is Production, `release/next` is Development, any other branch is Preview. Both `main` and `release/next` must exist before the first push. (Stated; worked this way for keypaste)
- A version is a merged commit that touches the trick's folder. You see a commit list and "What's new". (Stated)
- Saving ("Push changes") opens a feature branch off `release/next` and a PR. Merging happens on GitHub, not in Backstage. (Confirmed with keypaste, PR #1)
- Shipping to Production means merging `release/next` into `main` on GitHub. (Stated)
- A trick that is not in the repo shows as "unmanaged". First push, merge, then switch the trick's channel to Development and Backstage adopts it. (Confirmed with keypaste, 3 Dec)
- Autoupdate is on by default: anything merged into the tracked branch installs within 30 minutes, without asking. Other Panas that installed from the same repo update on the same 30-minute check. (Stated)
- Side by side mode can keep a Development copy next to the stable one. (Stated)
- Roll back by pinning an earlier commit on the current branch, or through the last 10 local backups (200 MB total per trick). (Stated)
- No diff or compare view; compare on GitHub. (Stated)
- Backstage calls also time out at 30 s, so large repos can fail. (Stated)
- **Data is not versioned.** Only code and settings go to git. The trick's data folder stays on the Pana across version switches and is backed up before each switch, but never pushed. Back it up separately. (Confirmed with keypaste: 1,210 data files unchanged after a switch)
- Juan's Backstage currently points at the private repo for keypaste. No repo is set for Pizarra yet.

## 5. Notepad

- Pana has a Notepad with notes as files. The Pizarra notes are `notes/pizarra-spec.md` and `notes/pizarra-prompts.md`. (Observed) Both are the old versions: their working copies were removed from this repo on 4 Dec 2026 and replaced by `pizarra-product.md`, which is not in the Notepad yet.
- Notes are private to the Pana. There is no share button and no live shared note. (Stated)
- To share a note, the Pana sends it to another Pana as a file. That is a snapshot; later edits do not sync. (Stated)
- The Pana can edit notes by exact text replacement and can run `grep` on them. (Observed)
- Pana builds Pizarra from the Notepad copies, not from this repo. The copies in `docs/` here must be sent to Pana after each change.

## 6. Design

- PACO design kit, copied locally into the trick's `gui/`. Fonts: Zodiak (titles), Inter (body), JetBrains Mono (labels). Light and dark tokens, spacing 4 to 48, pill buttons, 44 px touch targets, Hugeicons. (Stated, from the removed spec)
- The "Design System" trick in Juan's sidebar is the Pana design system. It is shared by Camila; Juan accepted the invitation on 4 Dec 2026. Its trick id is `com.turbo.paco-template`, so it is the same thing as the PACO kit. (Observed, 4 Dec 2026)
- It is a gallery with tabs: Foundations, Controls, Inputs, Content, Feedback, Templates. It also holds `DESIGN.md`, `README.md`, `CHANGELOG.md` and one README per component. (Observed)
- Foundations: Color (colour and tint tokens, light and dark), Type, Spacing, Radius, Elevation, Motion. (Observed)
- Controls: Button, ButtonGroup, ContextMenu, Drag, Dropdown (with checkbox items, radio groups, dividers, groups and submenus), FilterOverflow, IconButton, Pagination, SegmentedControl, SideNav, Tabs, ToggleButton, ToggleButtonGroup. (Observed)
- Inputs: Calendar, Checkbox, CheckboxList, CommandPalette, DateInput, FileInput, MultiSelector, NumberInput, RadioList, Selector, Slider, Switch, TextArea, TextInput, TimeInput, Tokenizer, Typeahead. (Observed)
- Content: Avatar, AvatarGroup, Badge, Card, Chat, Collapsible, Group, Icon, List, Markdown, OverflowList, StatusDot, Table, Token. (Observed)
- Feedback: AlertDialog, Banner, BottomSheet, Dialog, EmptyState, InfoTip, Popover, ProgressBar, Skeleton, Spinner, Toast, Tooltip. (Observed)
- Templates (whole screens for reference): Inbox, Sprint Board (a board with drag), Service jobs (a filterable table). (Observed)
- Rules from its `DESIGN.md` (Observed, read on screen, not copied in full):
  - Prefer native HTML elements. Reuse a component when one does the job. Every colour, space, radius, font size, shadow and motion value comes from a `--pana-*` token; no raw hex values.
  - Keep components intact: no local restyling. A different look is a new variant proposed to the design system.
  - The system is a starting point, not a ceiling: a part it does not cover may be built new, from tokens.
  - Icons are Hugeicons only.
  - In a trick: the Pana app owns the chrome, so no trick-name heading, no back or close button and no chat box. Both themes and every state must be designed. Chat and SideNav are not for trick screens.
  - A trick carries only the components it uses, in `gui/design/` (`pana.css`, `pana.js`, `fonts/`, `source.json`), added with the `studio design` command and never edited by hand.
  - Dialog on wide screens, BottomSheet on narrow ones. AlertDialog to confirm a destructive action. Popover for small content anchored to a button. Tooltip for the name of an icon-only control. Toast to confirm something just done, with Undo. Banner for a lasting notice.
- The design system gallery only loads inside the Pana app. Its address opened on its own answers "Unauthorized". (Observed)
- Pana's trick frame has its own buttons above the trick: tricks home, back within the trick, share trick, refresh, expand, close. "Expand" makes the trick fill the window width. (Observed, 4 Dec 2026)

## 7. Not known yet

Ask Pana or test, then move the answer into the sections above.

- Fullscreen from a trick iframe (project gate).
- Which keyboard shortcuts reach the iframe.
- Paste from the clipboard.
- Sound with Web Audio.
- Caller's name and avatar from the SDK.
- Whether polling `sync` holds with about 20 guests on a 2 vCPU host (project gate).
- The fastest runtime on the host for a handler that must not start Python.
- The exact trick SDK calls and the manifest format. We have descriptions, not the real files. The Pana trick starter is the source.
- How trick sharing is granted and revoked in the app.
- Whether a trick can store or serve image files, and any size limits. Matters if images come into scope.
- Whether a trick's back end can call outside services such as the Figma API. Matters for a FigJam import.

## 8. Asking Pana

- Check this file first.
- Ask in the chat at the staging URL. Say "questions only, don't build, change or send anything" and ask for yes or no plus one line each.
- Ask Pana to say what it verified and what it could not. It does this well.
- Do not press the reply buttons on other pending messages in the chat. Those are Juan's decisions.
- Write the answers here straight away, with the date and the confidence mark.

## 9. Project context (not platform facts)

- Pizarra is the whiteboard trick meant to replace the team's FigJam subscription. What it will do: `pizarra-product.md`. The old spec, build prompts and features overview were removed on 4 Dec 2026.
- The spec was sent to Spock on 3 Dec as a snapshot. It does not include the 4 Dec additions.
- Ramírez's side was working on the same idea and proposed building it together. They want full FigJam scope: images, comments, templates, tables, stamps and reactions, PNG export as well as PDF, and a board-by-board import from FigJam through the Figma API with a report of what did not transfer. Their argument: without migration nobody cancels Figma. They offered to own the migration piece.
- Decided by Juan on 4 Dec 2026: full FigJam range in phases (images, comments, tables and PNG export in Phase 2), but no Figma API connection and no importer. People move boards by hand. Not yet agreed with Ramírez's side.
- Meeting on 4 Dec, 2:30 to 3pm, with Ramírez. Spock's side researches competitors (Miro, Mural, tldraw, Excalidraw) and the Figma API. Juan's side covers what the team uses in FigJam today and the must-have features.

## Log

- 3 Dec 2026: platform facts collected by Juan from Pana into the spec. Backstage questions answered by Pana. keypaste moved under Backstage, which confirmed the push, PR and adopt flow.
- 4 Dec 2026: Pana answered seven questions on iframe abilities (section 2). This file created.
- 4 Dec 2026: Design System trick read (section 6). Trick invitation flow and the trick frame's buttons observed. Juan decided: full FigJam range in phases, no Figma API connection, no importer. `pizarra-product.md` written; old spec, prompts and features overview removed.

# Pizarra: main specs and features

Status: draft for Juan, 4 Dec 2026. A short overview of what we will build and what matters most. The full detail and the source of truth for scope is `pizarra-spec.md`. If the two disagree, the spec wins.

## What Pizarra is

- A whiteboard trick for Pana. It replaces our FigJam subscription for internal work and client workshops.
- It copies the FigJam features we use most, not all of them.
- Each person hosts their own boards on their own Pana. People with Pana join through their own Pana. Everyone else watches the facilitator's shared screen.
- It is an internal tool. No billing, no signup, no public links.

## Main specs

| Area | Decision |
|---|---|
| Where it runs | A trick on the host's Pana. Boards live in the trick's data folder. If the host's Pana is offline, its boards are offline. |
| Who can join | People with their own Pana, added to a board by email with a role. No public route. |
| Roles, per board | Owner, facilitator, editor, viewer. |
| Live updates | Polling, about once per second. Pana has no WebSocket or push. |
| Conflicts | Last write wins per element. A lock on text while someone types in it. |
| Storage | SQLite, plus a small presence file per board. |
| Front end | Plain HTML and vanilla JS modules, Canvas 2D, no framework, no build step. |
| Back end | One process per call, under 30 s, payload under 2 MB. Python, except the sync call. |
| Devices | Mouse or trackpad: full editor. Touch: participant view (view, follow, stickies, vote, timer). |
| Languages | Interface in English and Spanish, following Pana's setting. |
| Look | PACO design kit, light and dark. Clean and flat, not hand-drawn. |
| Export | PDF only. |
| Versions | Code is versioned by Backstage in a private GitHub repo. Board data is not: back it up separately. |

## Features by value

The order is a judgement, based on two things: what a workshop cannot run without, and how often each feature shows up in the six FigJam tutorial videos. The video counts are rough keyword counts, so read them as a hint, not a measure.

### Tier 1: without these it is not a whiteboard

| Feature | Why it matters | Videos |
|---|---|---|
| Canvas core: pan, zoom, select, move, resize, copy and paste, undo and redo | Everything else sits on it. | all |
| Sticky notes: colours, two widths, grow as you type, author name | The main object in every brainstorm and retro. | 5 of 6 |
| Shapes and text: rectangle, ellipse, diamond, text box | Needed for flows and diagrams. | 6 of 6 |
| Connectors: arrows that stay attached, with labels, plus quick-add | Flowcharts are the second big use after stickies. | 5 of 6 |
| Sections: named frames that move their contents | How every board is organised. Templates and PDF pages depend on them. | 6 of 6 |
| Live collaboration: shared state, named cursors, text lock | Without it Pizarra is a drawing tool for one person. | 4 of 6 |
| Boards and access: board list, members and roles per board | Needed to bring anyone in safely. | n/a |

### Tier 2: what makes it work for workshops

These are the reason to use Pizarra with clients instead of a plain drawing tool.

| Feature | Why it matters | Videos |
|---|---|---|
| Dot voting: N votes each, hidden until revealed | The standard way to pick ideas in a workshop. | 4 of 6 |
| Shared timer | Keeps timed exercises honest for everyone. | 3 of 6 |
| Presenting: follow the presenter, laser pointer | Guests without Pana only see the shared screen, so presenting must be good. | 4 of 6 |
| Templates: built-in (Brainstorm, Meeting agenda, Retro, Four corners, SWOT), save your own, duplicate a board | Saves setup time before every session. | 6 of 6 |
| Stamps: thumbs, star, question, check, your initial | Fast feedback without a voting round. | 5 of 6 |
| Hide and reveal a section, lock items | Lets the facilitator control the pace and protect the layout. | 2 of 6 |

### Tier 3: polish and output

| Feature | Why it matters | Videos |
|---|---|---|
| PDF export: board, selection or one section | The record we send to the client after a session. | 1 of 6 |
| Freehand pen, highlighter, eraser | Useful, but less used than stickies and shapes. | 5 of 6 |
| Text formatting: bold, strikethrough, bullets, links | Small, but makes agendas and notes readable. | n/a |
| Tidy up: align a selection into an even grid | Cleans a messy brainstorm in one click. | 2 of 6 |
| Skill doc: Pana reads and lays out boards from chat | The one thing FigJam cannot do for us. | n/a |

### Later (v2)

- Comments with threads.
- Tables.
- Mind map (add child, add sibling).
- Links that open a board at a section.
- Cursor chat and emoji reactions.

### Left out on purpose

- Images, PDFs and link previews on boards.
- PNG and JSON export.
- AI features inside the trick. Pana is the agent.
- Washi tape, stickers, widgets, plugins, timer music, audio chat.
- Public guest links.

## What could change the plan

- **Fullscreen.** Screen sharing the full board is required. If a trick cannot go fullscreen, we stop and ask the platform team. Tested in prompt 1.
- **Load.** Sync must hold with about 20 guests on a 2 vCPU host. If it does not, guests get follow mode only. Tested in prompt 1.
- **Laser delay.** Viewers see the laser about 1 s late, so it will not match the presenter's voice. The real fix is a push channel for tricks.
- **Scope, not decided.** Ramírez's side wants full FigJam scope: images, comments, tables, PNG export and an import from FigJam through the Figma API. Their point: without migration nobody cancels Figma. This conflicts with the non-goals above.

## Build order

The build follows `pizarra-prompts.md`: setup, the test gate, back end, canvas, objects, connectors, sections, live collaboration, access, workshop tools, presenting, templates, PDF, skill doc, hardening. Tier 1 is done after prompt 8, Tier 2 after prompt 11.

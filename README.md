# Whiteboard

Whiteboard is a collaborative whiteboard trick for Pana. It replaces our FigJam subscription for internal work and client workshops.

It does two things that only work together: a whiteboard that does the basics well, and real collaboration on it. What sets it apart from FigJam is Pana: your Pana can build, fill, tidy and summarise boards for you from chat.

The MVP is being built in steps. `docs/whiteboard-plan.md` lists them, with what "done" means for each one. The version in `com.turbo.pizarra/manifest.json` shows where the build is.

## What is in this repo

| Path | What it is |
| --- | --- |
| `com.turbo.pizarra/` | The trick itself. Only this folder reaches installs. |
| `com.turbo.pizarra/backend/` | The back end: Python standard library and SQLite. |
| `com.turbo.pizarra/gui/` | The front end: plain ES modules and the Pana design system (`gui/design/`). |
| `com.turbo.pizarra/tests/` | Back end, front end and browser tests. |
| `com.turbo.pizarra/SKILL.md` | How Pana works with boards from chat. |
| `dev/` | Local tools: the dev server, the design system import and the version bump. Never ships. |
| `docs/` | Product, technical design, plan and platform notes (see below). |
| `GLOSSARY.md` | The words every document and the code use. |

## Run it locally

You need Python 3.12 and Node 22, the same versions as the Pana host. Nothing is installed: no `pip`, no `npm install`.

```bash
python3 dev/server.py
```

Then open `http://127.0.0.1:8765/tricks/com.turbo.pizarra/?as=admin`.

The dev server runs the real handlers with Pana's environment contract and limits. Use `?as=ana@example.com` in a second tab to see two people on the same board. `dev/README.md` lists every option. Board data goes to `dev/data/`; delete it to start empty.

## Run the tests

```bash
bash com.turbo.pizarra/tests/run.sh
```

```bash
python3 -m unittest discover -s dev -p 'test_*.py'
```

The first runs the back end and front end tests. Add `e2e` to run the browser flows too; they need `agent-browser` and the dev server. The second tests the dev tools. GitHub Actions runs both on every pull request.

## How changes land

1. Work on a feature branch.
2. Test locally with the tests and `dev/server.py`.
3. Open a pull request into `release/next`, the default branch. Docs changes go the same way.
4. If the step needs it, check a `.beta` install on the host.
5. Juan merges.

Backstage installs `com.turbo.pizarra/` from this repo. Pull requests leave `version` alone: after a merge that changes the trick, GitHub Actions raises the patch number. A step that opens a new minor version may set it by hand. `main` is Production and moves only by fast-forward from `release/next`.

The full loop is in `docs/whiteboard-plan.md`, section 3.

## Documents

| Document | What it says |
| --- | --- |
| `docs/whiteboard-product.md` | What Whiteboard does, feature by feature, and in which phase. The source of truth for scope. |
| `docs/whiteboard-tech.md` | How the MVP is built: data model, sync, roles, gates, versions. |
| `docs/whiteboard-backend.md` | The back end in full: handlers, database, every call, errors, limits. |
| `docs/whiteboard-frontend.md` | The front end in full: drawing, text editing, sync loop, undo, screens. |
| `docs/whiteboard-plan.md` | The implementation plan: the steps in order and their "Done when". |
| `docs/pana-platform.md` | What we know about Pana and its trick platform, with a confidence mark on each fact. |
| `docs/flows/` | Screenshots of each flow on the dev server. |
| `docs/mockups/` | A copy of the MVP screen mockups. Edit the Design canvas on claude.ai, then copy here. |
| `docs/research/figjam-videos/` | Transcripts of FigJam tutorials. Reference only. |

If the product document and the technical design disagree about behaviour, the product document wins.

## Working with coding agents

`AGENTS.md` holds the instructions for every coding agent: Codex, ChatGPT, Cursor, Copilot, Gemini and Claude Code. `CLAUDE.md` imports it. The project's skills are in `.claude/skills/`, and `.agents/skills` links to the same folder for Codex.

## Rules worth knowing

- The interface uses the Pana design system and its components only.
- Excalidraw and FigJam are behaviour references only. Never copy their code or assets.
- No Figma API, no FigJam plugin and no reading of `.jam` files.
- The platform shapes every design choice: one process per call, a 30 s timeout, about 100 KB per input field, polling only.
- The interface is in English, Spanish and Portuguese; each person's Pana sets their language. The documents are in English, in plain words and short sentences.

# Pizarra

Pizarra is a whiteboard trick for Pana, meant to replace the team's FigJam subscription for internal work and client workshops. It copies FigJam's most used features, not all of them.

Status: planning. There is no code in this repo yet, only documents.

## What is where

- `docs/pizarra-spec.md`: what Pizarra is, v1 features, roles, sync, data model, build rules, gates and risks. The source of truth for scope.
- `docs/pizarra-prompts.md`: the build prompts, pasted into Pana one at a time, in order.
- `docs/pana-platform.md`: everything known about Pana and its trick platform, with a confidence mark on each fact, plus the open questions and the project context.
- `docs/research/figjam-videos/`: transcripts of six FigJam tutorial videos (five English, one Spanish). The raw material behind the feature list. Reference only: do not edit them.

## How Pizarra gets built

- Pana builds the trick, not this repo. Pana is a personal AI agent; a trick is a small app living on one Pana. Juan pastes each prompt into Pana's chat.
- Pana reads its own Notepad copies, `notes/pizarra-spec.md` and `notes/pizarra-prompts.md`. The files in `docs/` are the working copies. A change here is not live until it is synced to Pana's Notepad, so say so whenever you edit them.
- The prompts refer to `notes/...` paths on purpose. Keep them that way.
- The trick's code will be versioned by Pana's Backstage trick in a separate private GitHub repo, not here.

## Working rules

- Before asking Pana a platform question, read `docs/pana-platform.md`. Ask only what is missing, and write the answer into that file straight away with the date and a confidence mark (confirmed, stated, unverified, observed).
- Pana's chat is at `https://stage.dontfuckwithsancho.com`. Juan must be signed in. Phrase questions as "questions only, don't build, change or send anything".
- Never press the reply buttons on other pending messages in Pana's chat, and never answer other people through it. Those are Juan's decisions.
- Keep the spec and the prompts in step: a feature added to one needs its counterpart in the other, including the "Done when" line.
- Respect the spec's non-goals and build rules. If a request conflicts with them, point it out before changing anything.
- Platform limits that shape every design choice: one process per call, 30 s timeout, about 2 MB payload, no WebSocket or push (polling only), guests need their own Pana. Details are in `docs/pana-platform.md`.
- Excalidraw and FigJam are behaviour references only. Never copy their code or assets.

## Writing style for the docs

- Plain words and short sentences, as the spec already does. Many readers are not native English speakers.
- The trick's interface is in English and Spanish; the documents are in English.
- Commit only when Juan asks.

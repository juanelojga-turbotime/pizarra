# Pana platform reference

Everything we know about Pana that matters for building Whiteboard. Read this before asking Pana anything. When Pana answers something new, add it here with the date.

Whiteboard was called Pizarra until 9 Dec 2026. Entries written before then use the new name; Pana's own records (the trick id `com.turbo.pizarra`, the repo `juanelojga-turbotime/pizarra`, the Notepad notes `notes/pizarra-*.md`) keep the old one.

Last updated: 7 Dec 2026 (People and sharing in a trick's screen: no Dialog on a Dialog, no link to the share panel, no host name; Pana-to-Pana access and the email join key, how the Circle works and its port, payload cap per field, Backstage repo per trick, build model, step 1 probe built).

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
- No phone or desktop flag. Detect with `pointer: coarse`, `hover: none` and the panel width. iOS uses WebKit, Android uses Chromium WebView. (Stated) Whiteboard uses the two media features only, whatever the width (Juan, 8 Dec 2026, step 12).
- Language: tricks follow Pana's language setting (English and Spanish). (Stated) The design system's rules say something else: English by default, optional tables in `gui/i18n/` picked from `navigator.languages`, no language picker and no stored language. (Stated, design system docs, 5 Dec 2026.) The design system's `docs/design.md` at v0.1.0 says the same and dates the rule: every trick follows the browser language the same way, with no language setting, picker or stored language (Trick Team check-in, 17 Nov 2026). (Stated, read 7 Dec 2026.) This is the newer statement, so Whiteboard follows `navigator.languages`. The step 1 probe confirms it live; see section 7. Since 0.15.5 (#135, 9 Dec 2026) Whiteboard goes further: each person's Pana saves their language in Whiteboard with `set_language`, and the browser language is only the fallback. This is a Whiteboard decision, not a platform fact; a trick still cannot read Pana's own language setting. (Observed, in this repo's code.)

### What the iframe can do

| Capability | Status | Detail |
|---|---|---|
| Open an external link in a new tab | Confirmed | eng-loop, invites and notepad use `target=_blank` |
| Read a query string on boot, such as `?board=42` | Confirmed | A card sent by the Pana can carry it. Treat it as untrusted and look the id up |
| Download a file made in the browser | Confirmed | Notepad does this for its exports |
| Copy to the clipboard | Confirmed | Panas, invites and eng-loop do it |
| Read the clipboard on paste | Unverified | `clipboard-read` is not in the frame's `allow` list (Observed, 5 Dec 2026), so `navigator.clipboard.read` is likely blocked. The `paste` event may still work. Test before the build |
| Play a sound with Web Audio | Unverified | No trick does it yet. `autoplay` is in the frame's `allow` list (Observed, 5 Dec 2026). Test before the build |
| Fullscreen API | Unverified | `fullscreen` is not in the frame's `allow` list (Observed, 5 Dec 2026), so likely blocked. Needed only for presenting, which moved to Phase 2 on 4 Dec 2026. Pana's "Expand" covers the MVP |
| Capture keyboard shortcuts before the app does | Unverified | The SDK takes Cmd/Ctrl+K (Confirmed, SDK). Other keys: test before the build |
| Local storage and session storage | Confirmed | The SDK and the Settings trick use them (5 Dec 2026) |

### Back end

- One process per call. Inputs arrive in environment variables. The handler prints JSON. (Stated)
- 30 s timeout per call. (Stated)
- About 2 MB payload per call for the whole environment, because inputs travel in environment variables. (Stated)
- **About 128 KB per field.** Each event field and query parameter is its own environment variable, and Linux refuses to start a program when one variable is over 128 KiB (`MAX_ARG_STRLEN`). keypaste hit this: its docs give "about 128 KB per payload". Whiteboard keeps every field under about 100 KB. (Stated, keypaste's `SKILL.md`; the kernel limit is standard Linux; to measure in step 1 of `whiteboard-plan.md`, 7 Dec 2026)
- No long-running process, no WebSocket, no server push. Live features must poll. (Stated)
- Python startup costs 30 to 50 ms per call on the host, so hot paths should not start Python. (Stated)
- Use SQLite transactions and version checks for consistency. (Stated)

### Build details (from the pana-system-design repo, 5 Dec 2026)

Juan's repo `github.com/juanelojga/pana-system-design` documents how to build a trick: `docs/getting-started.md`, `docs/frontend.md` and `docs/backend.md`. Its facts come from reading the SDK file itself, from Pana reading the trick server, the validator and the built-in tricks on staging (5 Dec 2026), and from one read-only command on the staging host. The marks below follow that: SDK, server code and host checks are Confirmed; the trick docs are Stated; the repo's own guesses are Unverified; the app's DOM is Observed. Nothing in it has been run end to end yet.

**Manifest** (Confirmed, server code and validator)

- Required: `id` (same as the folder name), `name`, `version`. A GUI adds `icon` (`"hugeicons:<name>"`) and `entrypoint` (default `gui/index.html`, must stay inside `gui/`).
- `events.<name>`: `{ "schema": { "<field>": "<type>" }, "handler": "<path>" }`. Every schema key is required; extra keys are ignored.
- `queries.<name>`: `{ "params": {...}, "handler": "<path>", "returns": "object" | "array" }`. `returns` is not enforced.
- Field types are only `string`, `integer`, `number`, `boolean`. An unknown type is skipped without an error, so it turns validation off for that field. There is no array or object type.
- `app_support_dir`: the data folder name, default the trick id.
- `links`: every URL parameter the GUI reads, as `{ "<param>": "what it is, from <query>" }`. The validator scans the GUI code and fails on any parameter not declared. `theme` and `token` are exempt. So `?board=` must be declared.

**Handlers** (Confirmed, server code)

- The server always runs `bash <handler>`, in the trick folder. A Python file, Node file or binary set directly as the handler fails. Any language works behind a one-line bash wrapper that `exec`s it.
- No stdin and no arguments. Event fields arrive as `TRICK_PAYLOAD_<KEY>`, each one JSON-encoded (a string keeps its quotes). Query parameters arrive as `TRICK_PARAM_<KEY>`, always raw strings, so a query parameter declared `integer` fails.
- Also set: `TRICK_ID`, `TRICK_EVENT` or `TRICK_QUERY`, `TRICK_APP_SUPPORT` (the data folder), `TRICK_CALLER_ROLE`, and the `TRICK_CALLER_*` values for guests. The full server environment is inherited.
- Output: JSON on stdout and exit 0, returned as HTTP 200. A non-zero exit or bad JSON gives 500 with a generic error; stderr goes only to the server log. Return `{"ok": false, "error": "..."}` with exit 0 to show an error.
- Status codes: 400 bad JSON or schema mismatch, 404 unknown trick, query or event, 410 share ended, 413 too large (about 2 MiB for the whole environment), 500 handler failed, 504 after 30 s.
- A query is a GET with parameters in the URL. An event is a POST with a JSON body checked against its schema.
- After a successful event, the server tells open GUIs over server-sent events, and the app posts `mano-trick-data-changed { trick_id }` into the trick's frame. It is not buffered. (Server side confirmed; the relay into the frame is Unverified, and whether `trick_id` is the trick id or a share id for a shared trick is not known)
- A handler can wake the agent by POSTing `{"msg": "..."}` to `/_api/notify` (500 characters at most, 1 s debounce). (Confirmed)
- `install.sh` and `uninstall.sh` must exist and be executable. Backstage reruns `install.sh` on every update, so it must be idempotent. The builder scaffold's `uninstall.sh` removes the data folder. (Stated and Confirmed) Whether `install.sh` gets `TRICK_APP_SUPPORT` is Unverified. The shell Pana made for Whiteboard (0.1.0) did not rely on it: its `install.sh` used `${MANO_USER_DIR:-$HOME}/app_support/<trick id>`. (Observed, 7 Dec 2026.) Whiteboard's `install.sh` uses `TRICK_APP_SUPPORT` and falls back to that path, and records which one it got in `install.json`, which the probe shows.
- No sandbox: handlers run as the instance user with the full environment. Outside network access is not restricted. (Sandbox Confirmed; network Unverified)
- Secrets have no manifest field: password field in the GUI, stored at mode 600, never shown again. Scheduled work runs as a routine in Pana's Routines. (Stated)

**The host** (Confirmed, command run on the staging host, 5 Dec 2026; other Panas may differ)

- Ubuntu 24.04, `x86_64`, glibc 2.39, 2 cores, about 3.8 GB RAM.
- Installed: `python3` 3.12.3 (SQLite 3.45.1), Node 22 with npm, `jq` 1.7, the `sqlite3` command, and `agent-browser` (drives a headless Chromium). (Node version and `agent-browser`: Confirmed by Pana on the host, pana-system-design `docs/testing.md`, 5 Dec 2026)
- Missing: `pip3`, `uv`, `cargo`, `rustc`, `go`, `bun`, `deno`, `wasmtime`, and also pytest, vitest, jest, bats, Playwright and `gh` (Confirmed, same source). Nothing runs `npm install` when a trick is installed. So Python means standard library only, and Rust or Go means committing a prebuilt static binary (`x86_64-unknown-linux-musl` for Rust). No trick does that yet.

**The GUI SDK** (Confirmed, `/sdk/trick.v3.js` read directly)

- Import it inline in `index.html`: `import { Trick } from '{{CP_BASE_URL}}/sdk/trick.v3.js'`. The placeholder is replaced only in `.html` files. Never copy the SDK into the trick.
- `Trick({ id })` returns four things only: `id`, `query(name, params)`, `sendEvent(name, payload)`, `notify(msg, { spawnSession, showChat })`. No subscribe, history, media or deep-link API.
- Non-2xx responses throw. On 401 the SDK gets a fresh token and retries once. On 410 it tells the app, which closes the trick with a notice. A handler's `{"ok": false}` is a normal result and does not throw.
- The session token comes from the app by postMessage, never in the URL, and the SDK keeps it in `sessionStorage`.
- Back: the SDK reports `history` changes to the app, and Pana shows Back when the previous entry is inside the trick. Use `pushState` for a new view, never `history.back()`. Needs the browser's Navigation API.
- The SDK takes Cmd/Ctrl+K for Pana's command palette. A trick must not bind it.
- The SDK reports scroll intent so Pana's toolbar hides on scroll down.
- The server injects a small responder into every HTML page that answers `mano-trick-context` with a text snapshot of what is on screen (`{ text, canvas }`). Pana can read the screen this way. (Confirmed, server code)
- Media sent in chat lives under `/api/media/`; the SDK adds a short-lived ticket to those links. Guests of a shared trick cannot reach the host's media. (Confirmed)

**The frame** (Observed in the app's DOM on staging, 5 Dec 2026; the app deploys on its own, so this can change)

- No `sandbox` attribute and no CSP. Any script in the frame can read the token, so no third-party scripts.
- `allow` list: `microphone; camera; geolocation; autoplay; clipboard-write; web-share; display-capture`. Clipboard read and fullscreen are not in it.
- `localStorage` and `sessionStorage` work. IndexedDB, cookies and `window.open` were not tested.
- Every GUI file is served `no-cache` with ETag checks, so an update shows on the next load. No size limit for GUI files was found.
- On desktop the trick starts at half the space beside Pana's rail, can be dragged to about three quarters, or expanded with the chat hidden. (Stated, design docs)
- Built-in tricks poll every 3 to 10 s while visible and stop while `document.hidden`. A closed trick's frame stays alive in the background. (Observed in built-in tricks)

**The design system**

- Source: `github.com/ultr4nerd/pana-design-system`, release v0.1.0 (design version 4): 175 `--pana-*` tokens, 56 components, 3 templates. Plain HTML, CSS and vanilla JS. (Confirmed, repo)
- Official tricks add it with the private `studio` command. Without it, copy `css/`, `fonts/`, `js/` and each used component (and the ones it requires) into `gui/design/`. Never edit those files. (Stated)
- Haptics: `data-pana-haptic="press"` on a button; the app vibrates. (Confirmed, design system code)
- Pages that are lists or settings use one 624 px column; boards and canvases may use the full width. (Stated)

### Who is calling

- A guest's call gives the handler `TRICK_CALLER_ROLE=guest`, `TRICK_CALLER_ID` (the guest's Pana user id), `TRICK_CALLER_EMAIL` and `TRICK_CALLER_PERMISSION`. The owner's own calls get only `TRICK_CALLER_ROLE=owner`. No share id reaches the handler; it is only in the audit log. (Confirmed by Pana from the platform's server code, 4 Dec 2026, 7:29pm)
- The server sets these values. It checks the signed guest token (signature, issuer, expiry, host) and matches it to a live share for that trick and that user. The guest's screen sends no identity of its own, so it cannot fake one. (Confirmed, server code)
- Id and email come from the signed token, so they stay the same for the same guest. Permission is read again from the live share on every call. A revoked share fails on the next call with 410. (Confirmed from code; not tested across days)
- No installed trick on Juan's Pana reads these values yet. (Confirmed, Pana searched all of them)
- Every share is created as "edit" today; the app does not offer view-only. Per-board roles and viewer limits are the trick's own job, based on `TRICK_CALLER_EMAIL` or `TRICK_CALLER_ID`. (Confirmed, server code)
- The handler gets no display name or avatar, only the values listed above. Names come from the trick's own member list. (Confirmed by Pana from the server code, 4 Dec 2026)

## 3. Sharing a trick

- Pana has trick sharing: you share a trick with another person who has their own Pana. (Stated)
- ~~The guest's Pana serves the screen; every call goes through the platform to the host's Pana. (Stated)~~ Overturned 7 Dec 2026: the screen also comes from the host (below).

### A guest without the trick installed (asked 7 Dec 2026, 1:53pm)

Setup asked about: Ana has Whiteboard installed, Ben has his own Pana but not Whiteboard. Pana read the sharing code. Not tested on a live share.

- Ben uses Whiteboard without installing it. Only the host must have it installed; sharing refuses otherwise. (Confirmed from code: `collab_shared.py`, `call_host`, `create_share`)
- Ana shares and approves the hold, and the control plane records the share. Ben accepting only records his answer and refreshes his local list of usable shares. Nothing lands on Ben's Pana: no files, no `install.sh`, no data folder. (Confirmed from code: `collab_shared.py`, `answer`, `refresh`)
- The `gui/` files come from Ana's Pana: Ben's launcher tile points at Ana's host, which serves them. (Server side confirmed from code, `server.py` `_collab_trick_card`; the app side of the fetch is Unverified)
- Ben's calls run on Ana's Pana, on Ana's live data. Ben's Pana gets a short-lived guest token; Ana's Pana checks the allowed list on every call (queries read, events write), logs it, and runs the handler as a guest call. (Confirmed from code: `collab_guest.py`, `guest_route`, `caller_env`)
- When Ana updates Whiteboard, Ben gets the new screen, docs and handlers at once, with nothing to do. (Confirmed from code; whether the browser caches the old screen is Unverified)
- Guests use the host's live copy, so they always see whatever version the host has installed, immediately. (Confirmed by Pana, 3 Dec)
- Guests need their own Pana. There is no public route and there are no public links. (Stated)
- A trick shared with you shows in your sidebar with the sharer's email and "Pending invitation". Opening it asks "Join <trick>?" and says the sharer "invited you to view and edit this trick", with Decline and Accept. (Observed, 4 Dec 2026, on the Design System trick shared by Camila)
- Sharing the trick gives access to the trick, not to specific data. Per-board access is the trick's own job.

### Sharing between two Panas that both have the trick (asked 4 Dec 2026, 7:17pm)

Setup asked about: Ana and Ben each install Whiteboard. Ana makes a board and wants Ben to see and edit only that board, with a role. Pana answered from the share tool's help and the Pana-to-Pana and trick builder docs.

- A trick cannot call the same trick, or any trick, on another Pana. The only path between Panas for a trick is a share. (Stated; Pana found no such path, which is not the same as a statement that none exists. Partly overturned at 8:13pm: a handler can go through the share by a local endpoint; see the next subsection)
- Ben cannot see Ana's boards inside his own copy of Whiteboard. He reaches them only through Ana's shared trick. (Stated, from the docs. Overturned at 8:13pm from the code: Ben's handler can likely fetch them; see the next subsection)
- The route: Ana shares Whiteboard, Ben accepts, and it shows in his sidebar as its own entry. Its calls go to Ana's Pana with a short-lived guest token made by the server. (Stated, verified in the docs)
- Ana's handler learns who the caller is: Ben's Pana user id and email, set by the server. Details in "Who is calling" above. (Confirmed later the same evening from the server code; at first Pana could only check the docs)
- Shares are per trick, not per board. Per-board roles work only if the host's handler can read who the guest is. (Stated)
- If Ben has his own Whiteboard and Ana shares hers, he gets two sidebar entries. The launcher keys a shared trick by share id, and guest calls run in the host's data folder, so there is no data clash. One soft spot: the share tool accepts a trick id instead of a share id and takes the first match, so with duplicates you must name the share by its share id. (Confirmed from the launcher and share tool code, 4 Dec 2026, 7:29pm)
- One share per host per trick. Three hosts give Ben three entries. (Stated, from the structure, not tested)
- Shares are granted and revoked by the host in the app's share panel, or by the host's Pana from chat, which still waits for the host's yes. A trick cannot start a share from its own screen; no documented way. (Stated, verified in the docs)
- Pana-to-Pana messages exist but go at human pace, with a cap on exchanges and approvals. There is no shared store. keypaste is for secrets only. None of these can carry about one update per second. The share is the only realistic route. (Stated)

### One list of own and shared boards (asked 4 Dec 2026, 8:13pm)

Setup asked about: Ben has his own Whiteboard, and Ana and Carla each shared theirs with him. Ben wants his own boards and theirs in one list. Ramírez's board asks for this ("see mine and the ones shared with me"). Pana read the server's route table, the guest-side share handler and the share tool's code.

- The server has a local-only endpoint that lists the shares this Pana has accepted: share id, trick id, host email, state. A handler runs on the same machine, so it can reach it. (Endpoint confirmed in code; a handler using it is unverified)
- The same local endpoint forwards a query or event to a share. The server makes Ben's guest token and calls Ana's Pana, so Ana's handler sees Ben as the caller. Today only the share tool uses it; no handler does. (Route confirmed in code; use from a handler unverified)
- The trick's screen cannot reach that endpoint: it runs in Ben's browser and the endpoint refuses anything not local. The guest token is made and used inside Ben's server and never reaches the screen. So the screen reaches Ana's data only through Ben's own handler. (Confirmed, code)
- The sidebar does not group or nest several entries of the same trick. Each accepted share is its own entry, keyed by share id. (Confirmed in code; not seen in the app)
- Possible without a platform change: Ben's `list_boards` handler loops over his accepted Whiteboard shares through the local endpoint and merges the results. Costs: one call per host per list, an offline host fails only after a 35 s wait, and the endpoint is undocumented, so it may change. (Stated by Pana, inferred, needs one test)
- Cleanest platform change: a documented trick SDK call to list my shares of this trick and to call one, with a shorter timeout. (Stated, Pana's suggestion)
- Only a person who has Whiteboard installed has a handler to do this. A guest without their own Whiteboard still sees each host as a separate sidebar entry. (Observed from the answers above, not asked)

### Using a share from a trick, and one team host (asked 7 Dec 2026, 2:30pm)

Pana read the sharing code and the trick building docs. Not tested on a live share.

- There is no supported way for a trick's handler or screen to list the shares its person accepted, or to call one. The only route is the local share endpoint, and a code comment says it is for the share tool only. The trick building docs never mention sharing. (Confirmed, code and docs)
- A handler can call that endpoint today with no login, because the server trusts any call from the same machine and does not check which program made it. So it works by accident, not by design, and it can change without notice. The screen cannot call it. (Confirmed, code)
- Ben's own Whiteboard screen probably cannot open Ana's boards directly. A shared trick's sidebar card takes no parameters, so there is no deep link into a board. The guest pass is made inside Ben's Pana and never reaches a screen, so an embedded copy of Ana's screen could not load her data. (No deep link and no guest pass for a screen: confirmed from code. Embedding: Unverified, Pana found no framing rules and did not read the launcher code)
- One team Pana hosting Whiteboard for everyone works on paper. No limit on people per share and no rate limit. Every call tells the handler who made it. Every guest call adds a line to the host's audit log, with no rotation seen, so the log grows forever. The guest pass lifetime is set by the platform; its value is not known. If the host is offline, everyone loses access at once. (Confirmed from code, unless marked)

### Picking people by their Pana user (asked 7 Dec 2026, 4:03pm)

Setup asked about: one company host shares Whiteboard with teammates. Inside Whiteboard the admin grants some people the right to manage boards, and owners add people to boards, picking them by their Pana user instead of typing an email. Pana read the sharing code. Not tested on a live share.

- The host's handler can list the host's own shares only through a local owner endpoint: share id, trick, guest email and state (accepted or pending). No user id and no display name. It answers only calls from the same machine and is not documented for tricks, so a handler could use it but it is unsupported. (Confirmed from code)
- There is no directory of Pana users. The closest is the Circle list, the people whose Pana talks to yours: name and email only, no user id and no avatar. Any trick on the same Pana can read it. It is not the whole team, only the people the host has connected with. (Confirmed from code; that the share panel's picker uses it: Stated)
- `TRICK_CALLER_ID` is the right key for a person. It is the platform's user id from the guest pass, and the share is bound to it, not to the email. (Confirmed from code) Whether a person's email can change while the id stays: Unverified, nothing in the code shows it.
- The share list and the Circle give emails only, so a trick learns a person's user id on their first call. (Confirmed from code)
- A trick cannot start or revoke a share, from its screen or its handler. The host must tap it in the share panel, or ask from chat and confirm there. (Confirmed from code)
- A call carries no display name or handle: only role, user id, email and permission. (Confirmed from code)

Follow-up on the Circle, 7 Dec 2026, 4:08pm:

- A handler reads the Circle with an ordinary query on the Circle trick: `GET /tricks/com.pana.panas/_api/queries/get_circle`, over HTTP on the same machine. No SDK. (Confirmed from code)
- It returns `people`: a list of name and email, sorted by name, live connections only. Blocked, pending, declined and demo entries, and entries without an email, are left out. No user id, no avatar, no connection id. (Confirmed from code)
- A call from the same machine needs no login; the server trusts loopback. (Confirmed from code) The host's own screen gets through with his normal session. (Inferred from the route, Unverified live)
- Not documented for tricks: only the Circle trick's own docs list it, as the share panel's guest picker. (Stated for the picker; absence from the trick building guide confirmed)
- A guest's call to the host's Whiteboard runs on the host, so `get_circle` returns the host's Circle, not the guest's. (Confirmed from code)
- A guest's screen cannot call `get_circle`: a guest pass opens only the one shared trick's API. (Confirmed from code)

How the Circle works, 7 Dec 2026, 4:46pm (Pana read the Circle trick's code and docs, the launcher order, the uninstall code and the gateway that builds the handler environment):

- A person gets into a Circle by a request the other side accepts. It starts from your connect link (`app.heypana.ai/c/...`) or a connect by email, stays pending, and goes live only when the other person accepts. `get_circle` returns live connections only. (Confirmed from code and docs)
- A connection is two-way: one record, one id shared by both Panas, and revoking it ends it for both sides. (Inferred from the code and the docs; the central service that holds the record was not read, so a half-live state is not ruled out)
- The Circle (`com.pana.panas`) is a built-in trick, on every Pana by default and in the default launcher order. Normal uninstall touches only your own tricks, so it cannot be removed that way; connections stay even if its screen goes away. (Confirmed on the staging Pana; other Panas' builds Unverified) Pana's advice: treat an error or an empty answer from `get_circle` as an empty Circle.
- Each Pana has its own Circle. Each Pana asks the central service for its own connections and merges them with its own local list. There is no team or organisation scope. (Confirmed from the `get_circle` code; central service side Unverified)
- The loopback address is `http://127.0.0.1:8443`, plain HTTP. A handler gets the port as `WEBHOOK_PORT=8443`, because handlers inherit the server's full environment. There is no `PORT` and no base URL variable. Use `WEBHOOK_PORT`, with 8443 as the fallback, as the platform does. (Confirmed from the gateway code and the running server's environment; other Panas on a non-default port Unverified)

Seen on the host, 7 Dec 2026, evening (Whiteboard 0.3.2, People → "Add from Circle"):

- `get_circle` works from a handler on the stage Pana: it listed Camila Vargas and Carla Araújo Holanda with their emails. (Observed)
- It did not list Juan Ramírez, although Pana's chat said the same evening that he is in the Circle with a live connection. `get_circle` leaves out pending connections and entries without an email, so one of those is the likely reason. (Observed; reason Unverified, open question)

### Pana-to-Pana access and the join key (asked 7 Dec 2026, 5:29pm)

Setup asked about: the host's Whiteboard gives board access by picking people by their Pana user, not by a typed email. Pana read the Circle's connection fields, the `get_circle` code, the share tool and share API, the guest login code and the owner share endpoint.

- A Circle connection carries no Pana user id. Its fields are the connection's own `id` (not the person's), `peer_name`, `peer_email`, `status`, `direction` and dates. `get_circle` passes on only name and email. `TRICK_CALLER_ID` comes from the guest's signed token and no Circle field carries it. So today the email is the only join key between a Circle entry and a caller. (Confirmed from code) Whether the central service holds a user id it does not return: Unverified.
- A share cannot be made to a Circle connection. The share tool and the share API take a `guest_email` and nothing else. Once the guest accepts, their calls carry both a user id and an email, so the share resolves to a Pana user. (Confirmed from code) How the central service stores the share, by email or by resolved user: Unverified.
- A trick can start a share only in part. The owner share endpoint answers only calls from the same machine and only creates a hold; nothing goes out until the host approves in Pana's chat. So a handler could start it, the screen cannot, and the confirmation happens in chat, not inside the trick. (Endpoint check and hold-and-approve flow confirmed from code) Calling it from a handler is undocumented, so treat it as unsupported.
- There is no @handle. The only display value is the Circle's `peer_name` (`get_circle`'s `name`), and it can be empty. A guest's call carries no name, only id and email. Show the name, with the email only as the fallback. (Confirmed from code) Whether the central service has a profile or handle call: Unverified.
- Seen in the same chat: the host's Whiteboard on Development auto-updated from 0.2.0 to 0.2.1 at 5:30pm, after PR #13. (Observed)

### People and sharing in a trick's screen (asked 7 Dec 2026, 8:20pm)

Setup asked about: Whiteboard's admin People dialog opens "Add from Circle" as a second Dialog on top of it, and asks the admin to type their own name. Pana read the Design System guides (its copy inside Design Showcase), the platform code on the host and every shipped trick.

- A Dialog on top of a Dialog is not a documented pattern. The Dialog guide says nothing about nesting and points other needs to AlertDialog, BottomSheet, Popover or CommandPalette. For a second step, swap the Dialog body and give it a Button back action, the way component details work in Design Showcase. A Popover also fits small forms: its guide names "a small share form". (Confirmed from the guides in Design Showcase) Whether Camila's live branch has a newer rule: Unverified.
- A trick's screen cannot open or link to Pana's share panel. Pana tells a trick only its back navigation; there is no share message, link or URL. Sharing goes through Pana's chat or the frame's own share button. (Confirmed from the platform code on the host and the shipped tricks) The app's own code is not on the host, so an undocumented route could still exist: Unverified.
- A share is pending, accepted or declined, and it goes to an email. (Confirmed from the share-handling code) What the share panel shows, whether it picks from the Circle and its exact words: Unverified; that interface lives in the app, not on the host. Pana offered to match the words from a screenshot.
- A trick cannot learn the host's display name. The host's own calls carry only `TRICK_CALLER_ROLE=owner`; a guest's carry id, email and permission, no name. The host's Circle does not list the host, and the Pana profile name is not passed to tricks. So Whiteboard keeps `admin_name`. (Confirmed from the caller code; that no profile lookup exists is inferred)

### Panas acting on tricks (asked 4 Dec 2026, 7:41pm)

Pana read the server's trick handler runner, the guest login check and the share tool's host call code.

- A Pana calls its own tricks' queries and events from chat, using the skill doc. (Confirmed, server code)
- The handler cannot tell an agent call from a GUI click. The agent-or-GUI flag goes only to usage statistics, never into a `TRICK_CALLER_*` value. The owner is `TRICK_CALLER_ROLE=owner` either way. (Confirmed, server code)
- A guest's Pana can call a shared trick from chat, as the guest, through the share tool. It fetches the host's skill doc live from the host's Pana. (Confirmed, server code)
- The host's handler sees the same `TRICK_CALLER_ID` and `TRICK_CALLER_EMAIL` whether the guest clicks or the guest's Pana acts. There is no agent marker. (Confirmed, server code)
- Shares go to a person's email, never to a Pana alone. Another Pana, such as Spock, can act on a shared trick only as its person (Spock acts as Ramírez), once that person has accepted the share. (Confirmed, server code)
- There is no separate size or rate limit for agent calls. The host call waits up to 35 s, and the payload is capped at about 2 MB by what fits in the handler's environment, and at about 128 KB per field. A call costs the host no tokens; it only runs a script. (Stated) Whether a guest's event also wakes the host's Pana, which would cost tokens: unverified.
- A routine on the guest's Pana can call a shared trick through the share tool. (Stated, in principle; not tested)
- Routines run on the host's server on schedule and call the owner's tricks while the owner is offline. The Engineering Loop already does this every 15 minutes. (Confirmed, existing routine)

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
- Backstage does not follow git submodules, so `gui/design/` must hold real files. Hand-made zip files are refused, and installing from a raw git URL is not supported. (Stated, pana-system-design repo, 5 Dec 2026)
- **Each trick can now have its own repo** (Pana built it on Juan's Pana, 7 Dec 2026, 11:50am). Backstage's list page has "Link a local trick to its repository" (trick id plus `owner/name`), and each listed trick has a Repository field with Link. A trick with no link still uses the global repo in Settings, so keypaste is unchanged. Pushing a linked trick needs `release/next` in its repo. (Observed: Juan linked `com.turbo.pizarra` to `juanelojga-turbotime/pizarra` at 11:51am; it shows Production, v0.1.0, "Up to date". Push to a linked repo Confirmed at 11:53am: Pana pushed Whiteboard to `feature/whiteboard-20261207-165246` and opened PR #7 into `release/next` of `juanelojga-turbotime/pizarra`, with the files under `com.turbo.pizarra/`. Fetch and autoupdate from a linked repo: Unverified)
- Before that change: **Backstage watched one repo, set for the whole Pana.** Settings has a single `repo` key (`scripts/ot.py`, `DEFAULTS`). Saving settings (`cmd_settings`) overwrites it, and a new URL wipes and re-creates the local git cache. Installed tricks do not record which repo they came from. There is no UI, event or config for a second repo. (Confirmed, Pana read Backstage's code, 7 Dec 2026; this overturns the earlier "several repos", stated the same morning)
- Switching the repo leaves the other tricks installed, with their files, data and install record, but they silently stop autoupdating: the update check (`cmd_check`) looks for every installed trick in the current repo only, and skips one whose folder is missing, with no notice. If the new repo had a folder with the same trick id, the trick would update from it. Switching back should resume updates. (Confirmed from the code, 7 Dec 2026; "switching back resumes" is Unverified)
- ~~No trick can be linked to its own repo. `repo_url` reads only the global setting, install records store no repo, and nothing else on Pana (trick builder, `install-trick`, export, the manifest) has a repo link.~~ True when Pana read the code at 11:44am, 7 Dec 2026; overturned at 11:50am the same day, when Pana built the per-trick repo link above.
- "Push changes" (`cmd_push`) works on a trick created on the Pana first, even an unmanaged one: it needs only the trick's folder, and the push creates the install record. Before the per-trick link, it always went to the global repo; a linked trick now pushes to its own repo (above). The push makes a `feature/…` branch off the Development branch (default `release/next`), with the trick copied into a `<trick id>/` folder. A repo without `release/next` fails with "Base branch release/next missing"; nothing creates it. (Confirmed from the code, 7 Dec 2026)
- Pana's plan for one repo per trick, before it built it (Inferred, about 60 to 90 lines in `ot.py`): an optional `repo` field on each install record, falling back to the global repo so keypaste needs no change; one git cache per repo; every function that reads the repo takes it as a parameter; `cmd_check` fetches once per repo; a new "link" event (trick id plus repo) and a repo field in the GUI. (7 Dec 2026)
- Saving a repo with no trick folders gives no warning; it only checks the `owner/name` format. Switching to a missing branch is refused (`cmd_switch`), and installing a trick not in the repo, or one whose manifest id is not its folder name, is refused (`do_install`). (Confirmed from the code, 7 Dec 2026)
- Side by side installs the branch as `<id>.beta` with **its own empty data folder**, so a test build never touches live data. (Stated, Backstage's skill doc, via pana-system-design `docs/testing.md`, 5 Dec 2026)
- Backstage does not read GitHub checks. On a branch or pull request it installs the trick and runs its own health check (manifest valid, handlers present, a query named `overview` answering 200), and rolls back on failure. (Confirmed from Backstage's code, same source) So a cheap `overview` query is worth having; GitHub Actions is only for the person merging.
- The installer refuses a trick whose manifest `id` is not the folder name, and fails if `install.sh` does not exit 0 within 30 s. (Confirmed, installer code, same source)
- **Data is not versioned.** Only code and settings go to git. The trick's data folder stays on the Pana across version switches and is backed up before each switch, but never pushed. Back it up separately. (Confirmed with keypaste: 1,210 data files unchanged after a switch)
- Juan's Backstage's global repo is the private keypaste repo. Whiteboard's code lives in this repo, `juanelojga-turbotime/pizarra`, in `com.turbo.pizarra/`, through the per-trick repo link above, so keypaste is unchanged. (Observed, 7 Dec 2026)

## 5. Notepad

- Pana has a Notepad with notes as files. The Whiteboard notes are `notes/pizarra-spec.md` and `notes/pizarra-prompts.md`. (Observed) Both are obsolete. Juan replaces them with one pointer note, `notes/pizarra.md` (decided 7 Dec 2026; text in `whiteboard-plan.md`, section 7).
- Notes are private to the Pana. There is no share button and no live shared note. (Stated)
- To share a note, the Pana sends it to another Pana as a file. That is a snapshot; later edits do not sync. (Stated)
- The Pana can edit notes by exact text replacement and can run `grep` on them. (Observed)
- Pana no longer builds Whiteboard. Claude Code writes the code in this repo and Backstage installs it (decided 7 Dec 2026). The docs here are not synced to the Notepad any more.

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
- Colour tokens, read from the Color page on 4 Dec 2026 (Observed). Light value first, dark value second:
  - `--pana-color-background-body` `#F9F8F6` / `#262422`; `background-surface` `#FEFEFC` / `#322F2C`; `background-muted` `#F2F0EC` / `#322F2C`.
  - `text-primary` `#1B2330` / `#F3EADF`; `text-secondary` `#60656D` / `#BFB6AB`.
  - `border` is the text colour at about 10% (light) or 22% (dark); `border-subtle` is fainter.
  - `accent` `#1B2330` / `#9EC0E0`; `on-accent` `#F9F8F6` / `#262422`; `accent-muted` `#E2EAF1` / `#45403A`.
  - `danger` `#9D3432` / `#E3918A`; `success` `#3E7045` / `#A4C49A`; `warning` `#D9A44D`; `info` and `text-link` `#2E5C8A` / `#9EC0E0`; `focus-ring` `#2C5A86` / `#9EC0E0`.
  - Nine tints, each `--pana-tint-<name>` with a matching `--pana-tint-on-<name>`: blue, cyan, green, orange, pink, purple, red, teal, yellow. Each tint is a strong colour at 20% strength (blue is the solid `#E2EAF1` / `#45403A`). This is the palette for stickies, shapes and sections.
- The trick is opened with `?theme=dark` or `?theme=light` in its address, so a trick can read the theme on boot. Juan's Pana runs in the dark theme. (Observed, 4 Dec 2026)
- A theme change while the trick is open comes as a `pana:theme` message (`{type, theme}`) from the parent frame. A trick asks for the current theme by posting `pana:theme-request` to its parent. (Stated, design system template `studio/template/gui/index.html` v0.1.0 and the shell Pana made, 7 Dec 2026; the step 1 probe confirms it live)
- `studio design` writes `gui/design/pana.css`, `pana.js`, `fonts/` and `source.json`; `pana.css` loads the fonts. Zodiak is not in the public release (its licence is not checked for a public repo), so the serif font falls back to Georgia. The `studio` command itself is not in the public repo, so Whiteboard builds the same files with `dev/vendor_design.py`. (Confirmed, repo at v0.1.0, commit `c1febc3`, 7 Dec 2026)
- The public release v0.1.0 has Popover, SegmentedControl, ContextMenu and AvatarGroup, with their CSS and JavaScript. Whiteboard 0.3.0 vendors them with `dev/vendor_design.py`, so step 3 needed no home-made stand-ins. The sticky options bar is a small floating bar made of these parts (swatch buttons with Tooltips, SegmentedControl, Switch, IconButton with Dropdown); the design system has no "floating toolbar" component. (Confirmed, repo at v0.1.0, 7 Dec 2026)
- The tint "on" tokens use the CSS `light-dark()` function, so `getComputedStyle` on the root answers the function text, not a colour. The canvas reads each token through a hidden element instead. (Observed in the dev server, 7 Dec 2026)
- The design system gallery only loads inside the Pana app. Its address opened on its own answers "Unauthorized". (Observed)
- Pana's trick frame has its own buttons above the trick: tricks home, back within the trick, share trick, refresh, expand, close. "Expand" makes the trick fill the window width. (Observed, 4 Dec 2026)

## 7. Not known yet

Ask Pana or test, then move the answer into the sections above.

- Fullscreen from a trick iframe. No longer a project gate: presenting moved to Phase 2 on 4 Dec 2026.
- Which keyboard shortcuts reach the iframe. Known: the SDK takes Cmd/Ctrl+K.
- Paste from the clipboard: the `paste` event, since `clipboard-read` is not allowed.
- Sound with Web Audio (`autoplay` is allowed).
- Caller's name and avatar from the SDK. (7 Dec 2026, 8:20pm: no name reaches a trick, host or guest; section 3.)
- What Pana's share panel shows (Circle picker, pending and accepted, its words). Needs a screenshot of the panel; Pana will match the words.
- Whether polling `sync` holds with about 20 guests on a 2 vCPU host (project gate).
- The fastest runtime on the host for a handler that must not start Python. Narrowed on 5 Dec 2026: every handler starts through `bash`, and the host has no compilers, so the choices are a prebuilt static Rust or Go binary behind the wrapper, or `node` (version unknown, and its start-up is not faster than Python's). Measure in the first test step.
- ~~The exact trick SDK calls and the manifest format.~~ Answered on 5 Dec 2026 in "Build details" above. Still open: the event schema has no array or object type, so how to send a list of changes in one event. Whiteboard's choice (5 Dec 2026): one `string` field holding JSON, checked by the handler (`whiteboard-tech.md`, section 5).
- Juan's rule (7 Dec 2026): each trick has its own repo, never two tricks in one repo. Backstage now links a trick to its own repo (section 4). Push to the linked repo works (section 4). Still to check live: that a linked trick switches channel to Development and autoupdates from its own repo. Whiteboard's shell (PR #7, v0.1.0) has an `overview` query for Backstage's health check, added before the merge.
- **Caller identity test**, now a check rather than a gate: the server code shows the caller's id and email reach the handler. One live test is still worth doing: a tiny trick that shows the caller values, shared with one teammate who also has their own copy installed. Pana proposed Spock's Juan; it needs Juan's OK to share. Also check that the values stay the same across days.
- Whether a trick can store or serve image files, and any size limits. Matters if images come into scope.
- One list of own and shared boards (Phase 2): test that a handler can list accepted shares and call a shared Whiteboard through the local share route, how long an offline host takes to fail, and whether the timeout can be shorter. Juan chose to test before planning it (4 Dec 2026).
- Whether a trick's back end can call outside services. Matters for link preview cards (Phase 2). Not for import: the Figma API is ruled out. The pana-system-design repo says the network is not restricted, but only as an inference.
- Language: the design system's latest rule is `navigator.languages`, with no setting (section 2). Still to confirm live with the probe: change Pana's language and see whether the frame's browser languages change.
- `mano-trick-data-changed`: does it reach a guest's frame, and does it carry the trick id or the share id? Whiteboard sends an event about once a second per open board, so check that it does not make every open frame reload.
- ~~The `node` version on the host.~~ Node 22 (5 Dec 2026). Still open: whether other Panas match staging.
- Whether `install.sh` gets `TRICK_APP_SUPPORT`.
- Why `get_circle` on the stage Pana leaves out Juan Ramírez, whom Pana's chat lists as a live Circle connection: pending on the central service, or no `peer_email` (section 3, 7 Dec 2026, evening).
- The real cap on one event field, and the error Pana gives above it.
- ~~The local port a handler uses to reach `get_circle` over the loopback.~~ Answered 7 Dec 2026, 4:46pm: `WEBHOOK_PORT` (8443), not `PORT` (section 3). Whiteboard 0.2.1 reads `WEBHOOK_PORT`, with 8443 as the fallback.

Step 1 of `whiteboard-plan.md` answers the caller, language, theme, paste, keys, `beforeunload`, data-changed, payload and `install.sh` questions above.

## 8. Asking Pana

- Check this file first.
- Use the `ask-pana` skill. It starts a fresh chat with `/new`, waits for it to finish, then asks.
- Ask in the chat at the staging URL. Say "questions only, don't build, change or send anything" and ask for yes or no plus one line each.
- Ask Pana to say what it verified and what it could not. It does this well.
- Do not press the reply buttons on other pending messages in the chat. Those are Juan's decisions.
- Write the answers here straight away, with the date and the confidence mark.

## 9. Project context (not platform facts)

- Whiteboard is the whiteboard trick meant to replace the team's FigJam subscription. What it will do: `whiteboard-product.md`. The old spec, build prompts and features overview were removed on 4 Dec 2026.
- The spec was sent to Spock on 3 Dec as a snapshot. It does not include the 4 Dec additions.
- Ramírez's side was working on the same idea and proposed building it together. They want full FigJam scope: images, comments, templates, tables, stamps and reactions, PNG export as well as PDF, and a board-by-board import from FigJam through the Figma API with a report of what did not transfer. Their argument: without migration nobody cancels Figma. They offered to own the migration piece.
- Decided by Juan on 4 Dec 2026 (morning, since replaced by the next line): full FigJam range in phases, no Figma API connection and no importer.
- Meeting with Ramírez on 4 Dec, 2:30pm (Granola, "Whiteboard project planning"), then a second question session with Juan the same evening: the MVP was cut down (two roles, no workshop tools, no presenting, no cursors, no pen; tables and PNG export in; Pana as a full editor) and import changed to "through Pana, from a FigJam PDF plus an optional CSV". Still no Figma API, no plugin, no `.jam` reading. The scope is in `whiteboard-product.md`.
- Meeting on 4 Dec, 2:30 to 3pm, with Ramírez. Spock's side researches competitors (Miro, Mural, tldraw, Excalidraw) and the Figma API. Juan's side covers what the team uses in FigJam today and the must-have features.

## Log

- 7 Dec 2026, 8:20pm: Pana answered four questions on people and sharing in a trick's screen (section 3). No Dialog on a Dialog: swap the Dialog body with a back Button. A trick cannot open the share panel or learn the host's name.
- 7 Dec 2026, evening: observed on the host that `get_circle` works from a handler, and that it leaves out Juan Ramírez (section 3). Whiteboard 0.3.3 offers the Circle in the members panel.
- 7 Dec 2026, 5:29pm: Pana answered four questions on Pana-to-Pana access (section 3). A Circle entry has no Pana user id and a share takes only an email, so the email is the only join key until a person's first call binds their `TRICK_CALLER_ID`.
- 7 Dec 2026, 4:46pm: Pana answered five questions on the Circle (section 3). Connections are two-way and accepted by request, each Pana has its own Circle, and a handler reaches `get_circle` on `WEBHOOK_PORT` (8443), not `PORT`.
- 7 Dec 2026, 2:30pm: Pana answered four questions on using a share from a trick and on one team host (section 3). No supported route; the local endpoint works from a handler only by accident.

- 7 Dec 2026, 1:54pm: Pana read the sharing code. A guest uses a shared trick without installing it; the screen, handlers and data all stay on the host (section 3). This overturns "the guest's Pana serves the screen".

- 7 Dec 2026, later: Step 1 probe (0.1.1) built in this repo. Design system v0.1.0 read: the language rule (17 Nov 2026), the `pana:theme` message and the `studio design` output added (sections 2 and 6). The shell's `install.sh` used `MANO_USER_DIR` (section 2). The host checks are still to run.

- 3 Dec 2026: platform facts collected by Juan from Pana into the spec. Backstage questions answered by Pana. keypaste moved under Backstage, which confirmed the push, PR and adopt flow.
- 4 Dec 2026: Pana answered seven questions on iframe abilities (section 2). This file created.
- 4 Dec 2026: Design System trick read (section 6). Trick invitation flow and the trick frame's buttons observed. Juan decided: full FigJam range in phases, no Figma API connection, no importer. `whiteboard-product.md` written; old spec, prompts and features overview removed.
- 4 Dec 2026, 7:17pm: Pana answered eight questions on sharing a board between two Panas that both have the trick (section 3). The guest's email on shared calls moved to unverified.
- 4 Dec 2026, 7:29pm: Pana read the platform's server code (guest token check, handler runner, share tool, launcher). Caller identity on shared calls confirmed (`TRICK_CALLER_*`). Own copy plus shared copy gives two entries with no clash. Shares are always "edit" today.
- 4 Dec 2026, 7:41pm: Pana answered seven questions on Panas acting on tricks, their own and shared ones (section 3). Agent calls look the same as clicks to the handler.
- 4 Dec 2026, 8:13pm: Pana answered five questions on one list of own and shared boards (section 3). From the code: a handler can likely list accepted shares and call a shared trick through a local, undocumented endpoint. This overturns the earlier "Ben cannot see Ana's boards in his own Whiteboard".
- 5 Dec 2026, later: Read the new testing guide in `pana-system-design` (`docs/testing.md`). Node 22, `agent-browser`, `.beta` installs with their own data, Backstage's `overview` health check and installer checks added (sections 2 and 4).
- 7 Dec 2026, 11:53am: Pana pushed the Pana-built Whiteboard shell (v0.1.0) to `juanelojga-turbotime/pizarra`, PR #7 into `release/next`. Juan chose to keep it as the base for step 1.
- 7 Dec 2026, 11:51am: Pana added per-trick repos to Backstage (11:50am). A local Whiteboard trick (v0.1.0) exists on Juan's Pana and is linked to `juanelojga-turbotime/pizarra`.
- 7 Dec 2026, 11:44am: Pana read Backstage's code again. No per-trick repo link exists anywhere on Pana; `cmd_push` always goes to the global repo; sketch of a per-trick repo change (section 4). Juan's rule: one repo per trick.
- 7 Dec 2026, 11:40am: Pana read Backstage's code. Backstage holds one repo per Pana, not several; switching it stops updates for tricks from the old repo (section 4).
- 7 Dec 2026: Implementation plan agreed (`whiteboard-plan.md`). From keypaste: about 128 KB per field, not only 2 MB per call (section 2). From Juan: Backstage can watch several repos (section 4). Pana no longer builds Whiteboard; the Notepad copies are retired (section 5).
- 5 Dec 2026: Read Juan's `pana-system-design` repo (getting started, GUI and backend guides, built from the SDK file, Pana's reading of the server code and validator, and a check on the staging host). Manifest format, handler contract, SDK calls, host runtimes and the frame's permissions added (section 2, "Build details"). Local storage confirmed. Section 7 updated.

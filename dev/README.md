# dev/

Local tools. Nothing here ships: Backstage installs only `com.turbo.pizarra/`.

## `server.py`: run Whiteboard locally

```bash
python3 dev/server.py
```

Then open `http://127.0.0.1:8765/tricks/com.turbo.pizarra/?as=admin`.

- `?as=admin` calls as the admin (`TRICK_CALLER_ROLE=owner`, the platform's word for the person who runs the host's Pana). `?as=host` still works.
- `?as=nosession` answers every call with 401, as Pana does when the trick is opened outside Pana.
- `?as=ana@example.com` calls as a guest with that email and a fixed id, so the admin, an owner, an editor and a viewer can be open side by side.
- The Circle trick's `get_circle` answers a sample Circle (Ana, Ben, Cy, Dana), so "Add from Circle" works. `--circle-fail` makes it answer 500, to see the `circle_unavailable` text.
- `?theme=dark` or `?theme=light` sets the theme, as Pana does.
- **Two people at once.** Open the same board in two tabs, one as `?as=admin` and one as a member (`?as=ana@example.com`). Each tab polls with `pull` once a second and sends its changes with `sync`, so each sees the other's stickies, presence and selection lock as on the host. After every `sync`, the server also sends `mano-trick-data-changed` to the open tabs, as Pana does, and they pull at once.
- Each tab keeps one call open at a time; the server runs each call in its own thread and process, as Pana does.

It runs the real handlers through `scripts/run.sh`, with Pana's environment contract and limits (128 KiB per variable, about 2 MiB in all, 30 s). Board data goes to `dev/data/`, which git ignores. Delete it to start empty. It is a stand-in: the real token, frame and SDK are checked on a `.beta` install (`docs/whiteboard-plan.md`, section 4).

## `seed.py`: sample data for the dev server

```bash
python3 dev/seed.py
```

Fills a running dev server with sample data, through the real calls: seven people (Ben is an Admin), two Groups (Design and Engineering), five boards with Members, and one board in Trash. The boards show stickies in sections, a flowchart of shapes and arrows, a table and a board Ana owns. "Sprint 42 retro" has a voting round open. It refuses to run when the server already has boards, so it never makes duplicates. To seed again, stop the server, delete `dev/data/`, start the server and run it again. `--port` matches the server's `--port`.

## `vendor_design.py`: the design system files

```bash
python3 dev/vendor_design.py
```

Builds `com.turbo.pizarra/gui/design/` from one tagged release of `github.com/ultr4nerd/pana-design-system`, taking only the components listed in the script. `studio design` does the same inside Pana; it is not available here. Run it again only to add a component or to move to a new release. Never edit `gui/design/` by hand: a test checks it against `source.json`.

## `bump_version.py`: raise the version after a merge

```bash
python3 dev/bump_version.py BEFORE AFTER
```

GitHub Actions runs it after each push to `release/next` that changes `com.turbo.pizarra/` (`.github/workflows/version-bump.yml`). It raises the patch number in `manifest.json` and prints the new version. It compares the checkout with the last commit that changed the version, not only with the push, so a run that GitHub cancelled is still counted by the next one. It does nothing when the trick did not change since the last version, or when the merge already raised the version by hand. Pull requests leave `version` alone (`docs/whiteboard-plan.md`, section 3). Its tests: `python3 -m unittest discover -s dev -p 'test_*.py'`.

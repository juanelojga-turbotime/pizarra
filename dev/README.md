# dev/

Local tools. Nothing here ships: Backstage installs only `com.turbo.pizarra/`.

## `server.py`: run Pizarra locally

```bash
python3 dev/server.py
```

Then open `http://127.0.0.1:8765/tricks/com.turbo.pizarra/?as=host`.

- `?as=host` calls as the host (`TRICK_CALLER_ROLE=owner`).
- `?as=ana@example.com` calls as a guest with that email and a fixed id, so host, editor and viewer can be open side by side.
- `?theme=dark` or `?theme=light` sets the theme, as Pana does.

It runs the real handlers through `scripts/run.sh`, with Pana's environment contract and limits (128 KiB per variable, about 2 MiB in all, 30 s). Board data goes to `dev/data/`, which git ignores. Delete it to start empty. It is a stand-in: the real token, frame and SDK are checked on a `.beta` install (`docs/pizarra-plan.md`, section 4).

## `vendor_design.py`: the design system files

```bash
python3 dev/vendor_design.py
```

Builds `com.turbo.pizarra/gui/design/` from one tagged release of `github.com/ultr4nerd/pana-design-system`, taking only the components listed in the script. `studio design` does the same inside Pana; it is not available here. Run it again only to add a component or to move to a new release. Never edit `gui/design/` by hand: a test checks it against `source.json`.

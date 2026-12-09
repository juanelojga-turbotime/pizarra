#!/usr/bin/env python3
"""Build com.turbo.pizarra/gui/design/ from the Pana design system.

`studio design` is not available outside Pana, so this does the same job by hand:
it takes only the components Whiteboard uses, from one tagged release of
github.com/ultr4nerd/pana-design-system, and writes

  gui/design/pana.css     tokens, fonts, reset, base, then each component's CSS
  gui/design/pana.js      pana-base.js, pana-icons.js (Hugeicons), then each component's JS
  gui/design/fonts/       the font files and their licences
  gui/design/source.json  where it came from, and a sha256 of every file

Never edit gui/design/ by hand: change COMPONENTS or the tag and run this again.
A test (tests/backend/test_design.py) checks the files against source.json.

Usage:
  python3 dev/vendor_design.py                 # clone the tag below
  python3 dev/vendor_design.py --src <checkout>
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

REPO = "ultr4nerd/pana-design-system"
TAG = "v0.1.0"
# The components Whiteboard uses so far. Each later step adds its own.
COMPONENTS = ["group", "button", "badge", "statusdot", "banner", "toast",
              "switch", "textinput", "textarea", "icon",
              # step 2: board list, new board, members, toolbar shell, zoom
              "iconbutton", "tooltip", "infotip", "card", "emptystate", "skeleton",
              "spinner", "dialog", "bottomsheet", "list", "avatar", "selector",
              "dropdown", "buttongroup", "togglebutton", "togglebuttongroup",
              # step 3 catch-up: the People list, "Add from Circle", the members picker
              "alertdialog", "checkbox", "typeahead",
              # step 3: sticky options, the right-click menu, who is here
              "popover", "segmentedcontrol", "contextmenu", "avatargroup",
              # step 7: rows and columns of a new table
              "numberinput",
              # step 12: what PNG export draws
              "radiolist"]

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "com.turbo.pizarra", "gui", "design")
IMPORT = re.compile(r'^\s*@import\s+"([^"]+)";\s*$', re.M)


def css_bundle(design):
    seen, parts = set(), []

    def add(path):
        path = os.path.normpath(path)
        if path in seen:
            return
        seen.add(path)
        with open(path, encoding="utf-8") as f:
            text = f.read()
        for rel in IMPORT.findall(text):
            add(os.path.join(os.path.dirname(path), rel))
        body = IMPORT.sub("", text).strip()
        body = body.replace('url("../fonts/', 'url("fonts/')
        parts.append("/* %s */\n%s\n" % (os.path.relpath(path, design), body))

    for name in ["tokens", "fonts", "reset", "base"]:
        add(os.path.join(design, "css", name + ".css"))
    for comp in COMPONENTS:
        add(os.path.join(design, "components", comp, comp + ".css"))
    return "".join(parts)


def js_bundle(design):
    files = [os.path.join(design, "js", "pana-base.js"),
             os.path.join(design, "js", "pana-icons.js")]
    for comp in COMPONENTS:
        p = os.path.join(design, "components", comp, comp + ".js")
        if os.path.exists(p):
            files.append(p)
    parts = []
    for p in files:
        with open(p, encoding="utf-8") as f:
            parts.append("/* %s */\n%s\n" % (os.path.relpath(p, design), f.read().strip()))
    return "".join(parts)


def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def build(src):
    design = os.path.join(src, "design")
    commit = subprocess.run(["git", "-C", src, "rev-parse", "HEAD"],
                            capture_output=True, text=True).stdout.strip()
    with open(os.path.join(src, "RELEASE.json"), encoding="utf-8") as f:
        release = json.load(f)
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(os.path.join(OUT, "fonts"))
    with open(os.path.join(OUT, "pana.css"), "w", encoding="utf-8") as f:
        f.write("/* Pana design system %s, built by dev/vendor_design.py. Do not edit. */\n"
                % release.get("version"))
        f.write(css_bundle(design))
    with open(os.path.join(OUT, "pana.js"), "w", encoding="utf-8") as f:
        f.write("/* Pana design system %s, built by dev/vendor_design.py. Do not edit. */\n"
                % release.get("version"))
        f.write(js_bundle(design))
    for name in sorted(os.listdir(os.path.join(design, "fonts"))):
        shutil.copy(os.path.join(design, "fonts", name), os.path.join(OUT, "fonts", name))
    files = {}
    for dirpath, _, names in os.walk(OUT):
        for name in names:
            p = os.path.join(dirpath, name)
            files[os.path.relpath(p, OUT)] = sha(p)
    source = {
        "description": "Built from the Pana design system by dev/vendor_design.py. Never edit by hand.",
        "repo": "github.com/" + REPO,
        "tag": TAG,
        "commit": commit,
        "version": release.get("version"),
        "design_version": release.get("design_version"),
        "components": COMPONENTS,
        "sha256": dict(sorted(files.items())),
    }
    with open(os.path.join(OUT, "source.json"), "w", encoding="utf-8") as f:
        json.dump(source, f, indent=2)
        f.write("\n")
    print("wrote %s (%d files) from %s %s" % (OUT, len(files) + 1, TAG, commit[:12]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", help="an existing checkout of the tag")
    args = ap.parse_args()
    if args.src:
        build(args.src)
        return
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["git", "clone", "-q", "--depth", "1", "--branch", TAG,
                        "https://github.com/%s.git" % REPO, tmp], check=True,
                       stderr=subprocess.DEVNULL)
        build(tmp)


if __name__ == "__main__":
    sys.exit(main())

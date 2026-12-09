"""Raise the trick's patch version after a merge into release/next.

Run by .github/workflows/version-bump.yml on a push to release/next, in a
checkout of release/next as it stands when the job starts. Pull requests leave
`version` in com.turbo.pizarra/manifest.json alone, except a step that opens a
new minor version, which may set it by hand (whiteboard-plan.md, section 3).

The decision is made on the checkout's HEAD, not on the push alone:

- BEFORE is all zeros (a new branch): no bump.
- The base is the last commit on HEAD's first-parent line that changed the
  "version" value: the last "Version X.Y.Z" commit, or a merge that set the
  version by hand.
- Nothing in com.turbo.pizarra/ changed between the base and HEAD: no bump,
  because only that folder reaches installs. This also covers a merge that set
  the version by hand, which is then its own base.
- Otherwise the patch number of the manifest at HEAD is raised. Only the
  "version" value is rewritten, so the file's formatting is kept. The GUI's
  own constant, GUI_VERSION in com.turbo.pizarra/gui/version.js, is rewritten
  to the same number, so the footer can tell a cached old bundle from the host
  (issue #67). The workflow commits both files.

So a run that GitHub cancelled, or a merge that landed while another run was
working, is still counted by the next run: it looks at everything since the
last version, not only at its own push. AFTER is not used for the decision.

Prints only the new version on stdout, or nothing when there is no bump.
Messages go to stderr. Exits 1 when git or the manifest cannot be read.

Usage: python3 dev/bump_version.py BEFORE AFTER
"""

import re
import subprocess
import sys
from pathlib import Path

TRICK = "com.turbo.pizarra/"
MANIFEST = TRICK + "manifest.json"
GUI_VERSION_FILE = TRICK + "gui/version.js"
GUI_VERSION = re.compile(r"(export const GUI_VERSION = ')[^']*(')")
VERSION_FIELD = re.compile(r'("version"\s*:\s*")(\d+)\.(\d+)\.(\d+)(")')
# The same field for `git log -G` (POSIX basic regex). It skips other
# "version" keys in the manifest, such as `"version": "integer"`.
VERSION_LINE = (r'"version"[[:space:]]*:[[:space:]]*'
                r'"[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*"')


class Failure(Exception):
    pass


def say(message):
    print(message, file=sys.stderr)


def git(root, *args):
    done = subprocess.run(
        ["git", *args], cwd=root, capture_output=True, text=True,
    )
    if done.returncode != 0:
        raise Failure(f"git {args[0]} failed: {done.stderr.strip()}")
    return done.stdout.strip()


def last_version_commit(root):
    """The last commit on HEAD's first-parent line that changed the version."""
    found = git(
        root, "log", "--first-parent", "--diff-merges=first-parent",
        "--no-patch", "-1", "--format=%H", "-G", VERSION_LINE, "HEAD", "--", MANIFEST,
    )
    if not found:
        raise Failure(f"no commit ever set the version in {MANIFEST}")
    return found


def bump(root, before, after=None):
    """Return the new version string, or None when there is no bump."""
    if re.fullmatch(r"0+", before):
        say("no commit before this push: no bump")
        return None
    base = last_version_commit(root)
    changed = subprocess.run(
        ["git", "diff", "--quiet", base, "HEAD", "--", TRICK], cwd=root,
    )
    if changed.returncode == 0:
        say(f"no change in {TRICK} since the last version ({base[:7]}): no bump")
        return None
    if changed.returncode != 1:
        raise Failure(f"git diff {base} HEAD failed")
    path = Path(root) / MANIFEST
    try:
        text = path.read_text()
    except OSError as error:
        raise Failure(f"cannot read {path}: {error}")
    matches = VERSION_FIELD.findall(text)
    if len(matches) != 1:
        raise Failure(f'expected one "version" field in {MANIFEST}, found {len(matches)}')
    major, minor, patch = (int(part) for part in matches[0][1:4])
    version = f"{major}.{minor}.{patch + 1}"
    path.write_text(VERSION_FIELD.sub(
        lambda m: f"{m.group(1)}{version}{m.group(5)}", text, count=1,
    ))
    gui = Path(root) / GUI_VERSION_FILE
    try:
        gui_text = gui.read_text()
    except OSError as error:
        raise Failure(f"cannot read {gui}: {error}")
    if len(GUI_VERSION.findall(gui_text)) != 1:
        raise Failure(f"expected one GUI_VERSION constant in {GUI_VERSION_FILE}")
    gui.write_text(GUI_VERSION.sub(lambda m: f"{m.group(1)}{version}{m.group(2)}", gui_text, count=1))
    say(f"{major}.{minor}.{patch} -> {version} (changes since {base[:7]})")
    return version


def main(argv):
    if len(argv) != 3:
        say(__doc__.strip().splitlines()[-1])
        return 2
    root = Path(__file__).resolve().parent.parent
    try:
        version = bump(root, argv[1], argv[2])
    except Failure as error:
        say(str(error))
        return 1
    if version:
        print(version)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

"""Raise the trick's patch version after a merge into release/next.

Run by .github/workflows/version-bump.yml on a push to release/next, with the
commit before the push and the commit after it. Pull requests leave `version`
in com.turbo.pizarra/manifest.json alone, except a step that opens a new
minor version, which may set it by hand (pizarra-plan.md, section 3).

- BEFORE is all zeros (a new branch): no bump.
- Nothing in com.turbo.pizarra/ changed between BEFORE and AFTER: no bump,
  because only that folder reaches installs.
- The version at AFTER is higher than at BEFORE (set by hand): no bump.
- Otherwise the patch number of the manifest in the checkout is raised. Only
  the "version" value is rewritten, so the file's formatting is kept.

Prints only the new version on stdout, or nothing when there is no bump.
Messages go to stderr. Exits 1 when git or the manifest cannot be read.

Usage: python3 dev/bump_version.py BEFORE AFTER
"""

import json
import re
import subprocess
import sys
from pathlib import Path

TRICK = "com.turbo.pizarra/"
MANIFEST = TRICK + "manifest.json"
VERSION_FIELD = re.compile(r'("version"\s*:\s*")(\d+)\.(\d+)\.(\d+)(")')


class Failure(Exception):
    pass


def say(message):
    print(message, file=sys.stderr)


def parse(version):
    match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)", str(version))
    if not match:
        raise Failure(f"not a MAJOR.MINOR.PATCH version: {version!r}")
    return tuple(int(part) for part in match.groups())


def version_at(root, ref):
    shown = subprocess.run(
        ["git", "show", f"{ref}:{MANIFEST}"],
        cwd=root, capture_output=True, text=True,
    )
    if shown.returncode != 0:
        raise Failure(f"cannot read {MANIFEST} at {ref}: {shown.stderr.strip()}")
    try:
        return parse(json.loads(shown.stdout)["version"])
    except (ValueError, KeyError) as error:
        raise Failure(f"cannot read the version in {MANIFEST} at {ref}: {error}")


def bump(root, before, after):
    """Return the new version string, or None when there is no bump."""
    if re.fullmatch(r"0+", before):
        say("no commit before this push: no bump")
        return None
    changed = subprocess.run(
        ["git", "diff", "--quiet", before, after, "--", TRICK], cwd=root,
    )
    if changed.returncode == 0:
        say(f"no change in {TRICK}: no bump")
        return None
    if changed.returncode != 1:
        raise Failure(f"git diff {before} {after} failed")
    old, new = version_at(root, before), version_at(root, after)
    if new > old:
        say(f"version raised by hand, {'.'.join(map(str, old))} -> "
            f"{'.'.join(map(str, new))}: no bump")
        return None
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
    say(f"{major}.{minor}.{patch} -> {version}")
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

"""Check that a pull request raises the trick's version.

Compares `version` in com.turbo.pizarra/manifest.json on this checkout with
the same file on a base ref (default origin/release/next). Fails when the
version is not higher, so a forgotten bump, or a version left stale after a
parallel pull request merged first, shows before merge. A pull request that
changes nothing in com.turbo.pizarra/ (docs, dev/, CI) passes without a bump,
because only that folder reaches installs.

Usage: python3 dev/check_version_bump.py [base_ref]
"""

import json
import re
import subprocess
import sys
from pathlib import Path

TRICK = "com.turbo.pizarra/"
MANIFEST = TRICK + "manifest.json"
ROOT = Path(__file__).resolve().parent.parent


def parse(version):
    match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)", version)
    if not match:
        raise ValueError(f"not a MAJOR.MINOR.PATCH version: {version!r}")
    return tuple(int(part) for part in match.groups())


def main(argv):
    base_ref = argv[1] if len(argv) > 1 else "origin/release/next"
    changed = subprocess.run(
        ["git", "diff", "--quiet", f"{base_ref}...HEAD", "--", TRICK], cwd=ROOT,
    )
    if changed.returncode == 0:
        print(f"no change in {TRICK} since {base_ref}: no bump needed")
        return 0
    if changed.returncode != 1:
        print(f"git diff against {base_ref} failed")
        return 1
    head = json.loads((ROOT / MANIFEST).read_text())["version"]
    shown = subprocess.run(
        ["git", "show", f"{base_ref}:{MANIFEST}"],
        cwd=ROOT, capture_output=True, text=True,
    )
    if shown.returncode != 0:
        print(f"Cannot read {MANIFEST} on {base_ref}: {shown.stderr.strip()}")
        return 1
    base = json.loads(shown.stdout)["version"]
    if parse(head) <= parse(base):
        print(
            f"manifest version {head} is not higher than {base} on {base_ref}. "
            "Bump `version` in manifest.json (pizarra-plan.md, section 3). "
            "If another pull request merged first, rebase and pick the next number."
        )
        return 1
    print(f"manifest version {base} -> {head}: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

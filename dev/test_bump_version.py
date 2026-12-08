"""Tests for dev/bump_version.py, each in a throwaway git repo.

Run: python3 -m unittest discover -s dev -p 'test_*.py'
"""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bump_version  # noqa: E402

MANIFEST = """{
  "id": "com.turbo.pizarra",
  "name": "Pizarra",
  "version": "%s",
  "queries": {
    "pull": {"output": {"version": "integer"}}
  }
}
"""


class BumpVersionTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.git("init", "-q", "-b", "release/next")
        self.git("config", "user.email", "test@example.com")
        self.git("config", "user.name", "Test")
        (self.root / "com.turbo.pizarra").mkdir()
        (self.root / "docs").mkdir()
        self.write("com.turbo.pizarra/manifest.json", MANIFEST % "0.12.9")
        self.write("com.turbo.pizarra/gui.js", "one\n")
        self.write("docs/plan.md", "plan\n")
        self.before = self.commit("start")

    def tearDown(self):
        self.tmp.cleanup()

    def git(self, *args):
        return subprocess.run(
            ["git", *args], cwd=self.root, check=True,
            capture_output=True, text=True,
        ).stdout.strip()

    def write(self, name, text):
        (self.root / name).write_text(text)

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", message)
        return self.git("rev-parse", "HEAD")

    def manifest(self):
        return (self.root / "com.turbo.pizarra/manifest.json").read_text()

    def test_no_bump_when_trick_unchanged(self):
        self.write("docs/plan.md", "plan, changed\n")
        after = self.commit("docs")
        self.assertIsNone(bump_version.bump(self.root, self.before, after))
        self.assertEqual(self.manifest(), MANIFEST % "0.12.9")

    def test_no_bump_when_version_raised_by_hand(self):
        self.write("com.turbo.pizarra/gui.js", "two\n")
        self.write("com.turbo.pizarra/manifest.json", MANIFEST % "0.13.0")
        after = self.commit("new minor")
        self.assertIsNone(bump_version.bump(self.root, self.before, after))
        self.assertEqual(self.manifest(), MANIFEST % "0.13.0")

    def test_patch_bump_when_trick_changed(self):
        self.write("com.turbo.pizarra/gui.js", "two\n")
        after = self.commit("fix")
        self.assertEqual(bump_version.bump(self.root, self.before, after), "0.12.10")
        self.assertEqual(self.manifest(), MANIFEST % "0.12.10")

    def test_bump_keeps_formatting(self):
        odd = MANIFEST.replace('"version": "%s"', '"version" :  "%s"')
        self.write("com.turbo.pizarra/manifest.json", odd % "1.2.3")
        start = self.commit("odd spacing")
        self.write("com.turbo.pizarra/gui.js", "two\n")
        after = self.commit("fix")
        self.assertEqual(bump_version.bump(self.root, start, after), "1.2.4")
        self.assertEqual(self.manifest(), odd % "1.2.4")

    def test_no_bump_for_a_new_branch(self):
        self.assertIsNone(bump_version.bump(self.root, "0" * 40, self.before))

    def test_failure_when_before_is_unknown(self):
        with self.assertRaises(bump_version.Failure):
            bump_version.bump(self.root, "f" * 40, self.before)


if __name__ == "__main__":
    unittest.main()

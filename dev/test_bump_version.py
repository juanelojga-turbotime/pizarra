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
  "name": "Whiteboard",
  "version": "%s",
  "queries": {
    "pull": {"output": {"version": "integer"}}
  }
}
"""


GUI = "// note\nexport const GUI_VERSION = '%s';\n"


class BumpVersionTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.git("init", "-q", "-b", "release/next")
        self.git("config", "user.email", "test@example.com")
        self.git("config", "user.name", "Test")
        (self.root / "com.turbo.pizarra").mkdir()
        (self.root / "com.turbo.pizarra/gui").mkdir()
        (self.root / "docs").mkdir()
        self.write("com.turbo.pizarra/gui/version.js", GUI % "0.12.9")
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

    def gui(self):
        return (self.root / "com.turbo.pizarra/gui/version.js").read_text()

    def run_bump(self, before):
        """Bump as the workflow does, and commit the result when there is one."""
        version = bump_version.bump(self.root, before, self.git("rev-parse", "HEAD"))
        if version:
            self.commit(f"Version {version}")
        return version

    def test_no_bump_when_trick_unchanged(self):
        self.write("docs/plan.md", "plan, changed\n")
        self.commit("docs")
        self.assertIsNone(self.run_bump(self.before))
        self.assertEqual(self.manifest(), MANIFEST % "0.12.9")

    def test_no_bump_when_version_raised_by_hand(self):
        self.write("com.turbo.pizarra/gui.js", "two\n")
        self.write("com.turbo.pizarra/manifest.json", MANIFEST % "0.13.0")
        self.commit("new minor")
        self.assertIsNone(self.run_bump(self.before))
        self.assertEqual(self.manifest(), MANIFEST % "0.13.0")

    def test_patch_bump_when_trick_changed(self):
        self.write("com.turbo.pizarra/gui.js", "two\n")
        self.commit("fix")
        self.assertEqual(self.run_bump(self.before), "0.12.10")
        self.assertEqual(self.manifest(), MANIFEST % "0.12.10")

    def test_bump_writes_the_gui_constant_too(self):
        self.write("com.turbo.pizarra/gui.js", "two\n")
        self.commit("fix")
        self.assertEqual(self.run_bump(self.before), "0.12.10")
        self.assertEqual(self.gui(), GUI % "0.12.10")

    def test_no_bump_leaves_the_gui_constant(self):
        self.write("docs/plan.md", "plan, changed\n")
        self.commit("docs")
        self.assertIsNone(self.run_bump(self.before))
        self.assertEqual(self.gui(), GUI % "0.12.9")

    def test_failure_when_the_gui_constant_is_missing(self):
        self.write("com.turbo.pizarra/gui/version.js", "// gone\n")
        self.commit("break it")
        with self.assertRaises(bump_version.Failure):
            bump_version.bump(self.root, self.before)

    def test_bump_keeps_formatting(self):
        odd = MANIFEST.replace('"version": "%s"', '"version" :  "%s"')
        self.write("com.turbo.pizarra/manifest.json", odd % "1.2.3")
        start = self.commit("odd spacing")
        self.write("com.turbo.pizarra/gui.js", "two\n")
        self.commit("fix")
        self.assertEqual(self.run_bump(start), "1.2.4")
        self.assertEqual(self.manifest(), odd % "1.2.4")

    def test_other_version_keys_do_not_count_as_a_version(self):
        # A change to `"version": "integer"` is a trick change, not a version.
        self.write("com.turbo.pizarra/manifest.json",
                   (MANIFEST % "0.12.9").replace('"integer"', '"string"'))
        self.commit("change a query output")
        self.assertEqual(self.run_bump(self.before), "0.12.10")

    def test_no_bump_for_a_new_branch(self):
        self.assertIsNone(bump_version.bump(self.root, "0" * 40, self.before))

    def test_skipped_run_is_counted_by_the_next(self):
        # Merges A and B land; GitHub cancels B's run; C's run comes last and
        # sees only its own push (B..C) in the event.
        self.write("com.turbo.pizarra/gui.js", "a\n")
        a = self.commit("merge A")
        self.write("com.turbo.pizarra/gui.js", "b\n")
        b = self.commit("merge B")
        self.write("docs/plan.md", "c\n")
        self.commit("merge C, docs only")
        self.assertEqual(self.run_bump(b), "0.12.10")
        self.assertIsNone(self.run_bump(a))

    def test_merge_that_landed_meanwhile_is_counted_once(self):
        # A's run starts on a checkout that already holds B: one bump for both.
        self.write("com.turbo.pizarra/gui.js", "a\n")
        a = self.commit("merge A")
        self.write("com.turbo.pizarra/gui.js", "b\n")
        self.commit("merge B")
        self.assertEqual(self.run_bump(self.before), "0.12.10")
        self.assertIsNone(self.run_bump(a))
        self.assertEqual(self.manifest(), MANIFEST % "0.12.10")

    def test_hand_raise_ahead_of_an_older_run_is_kept(self):
        # B's run starts when C, which set 0.13.0 by hand, is already the tip.
        self.write("com.turbo.pizarra/gui.js", "b\n")
        self.commit("merge B")
        self.write("com.turbo.pizarra/gui.js", "c\n")
        self.write("com.turbo.pizarra/manifest.json", MANIFEST % "0.13.0")
        self.commit("merge C, new minor")
        self.assertIsNone(self.run_bump(self.before))
        self.assertEqual(self.manifest(), MANIFEST % "0.13.0")

    def test_change_after_a_hand_raise_bumps(self):
        self.write("com.turbo.pizarra/manifest.json", MANIFEST % "0.13.0")
        minor = self.commit("new minor")
        self.write("com.turbo.pizarra/gui.js", "two\n")
        self.commit("fix")
        self.assertEqual(self.run_bump(minor), "0.13.1")

    def test_hand_raise_in_a_merge_commit_is_the_base(self):
        self.git("checkout", "-q", "-b", "step")
        self.write("com.turbo.pizarra/manifest.json", MANIFEST % "0.13.0")
        self.commit("step: new minor")
        self.write("com.turbo.pizarra/gui.js", "step\n")
        self.commit("step: code")
        self.git("checkout", "-q", "release/next")
        self.write("docs/plan.md", "other\n")
        tip = self.commit("docs meanwhile")
        self.git("merge", "-q", "--no-ff", "-m", "merge step", "step")
        self.assertIsNone(self.run_bump(tip))
        self.assertEqual(self.manifest(), MANIFEST % "0.13.0")

    def test_failure_when_no_version_was_ever_set(self):
        self.write("com.turbo.pizarra/manifest.json", "{}\n")
        self.commit("drop the version")
        self.git("checkout", "-q", "--orphan", "bare")
        self.git("rm", "-q", "-r", "--cached", ".")
        self.write("com.turbo.pizarra/manifest.json", "{}\n")
        self.git("add", "com.turbo.pizarra/manifest.json")
        self.git("commit", "-q", "-m", "no version")
        with self.assertRaises(bump_version.Failure):
            bump_version.bump(self.root, self.before)


if __name__ == "__main__":
    unittest.main()

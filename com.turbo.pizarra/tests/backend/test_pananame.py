"""The host Pana's name for the editor glow comes from YOU.md's frontmatter."""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "backend"))
from core import pananame, presence  # noqa: E402


class PanaName(unittest.TestCase):
    def test_frontmatter(self):
        self.assertEqual(pananame.from_frontmatter("---\nname: Spock\n---\n# x"), "Spock")
        self.assertEqual(pananame.from_frontmatter("---\nname: \"Ada  L\"\n---"), "Ada L")
        self.assertEqual(pananame.from_frontmatter("# no frontmatter\nname: X"), "")

    def test_host_and_fallback(self):
        with tempfile.TemporaryDirectory() as d:
            env = {"MANO_USER_DIR": d}
            self.assertEqual(pananame.host(env), "")
            with open(os.path.join(d, "YOU.md"), "w") as f:
                f.write("---\nname: Spock\n---\n")
            self.assertEqual(pananame.own({"role": "owner"}, env), "Spock")
            self.assertEqual(pananame.own({"role": "guest"}, env), "")

    def test_presence_name_only_for_a_pana(self):
        self.assertEqual(presence.parse({"via": "pana", "name": " Data "})["name"], "Data")
        self.assertEqual(presence.parse({"via": "", "name": "Data"})["name"], "")


if __name__ == "__main__":
    unittest.main()

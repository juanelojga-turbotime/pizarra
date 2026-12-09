"""gui/design/ is built by dev/vendor_design.py and never edited by hand."""
import hashlib
import json
import os
import unittest

from helpers import TRICK

DESIGN = os.path.join(TRICK, "gui", "design")


class DesignTest(unittest.TestCase):
    def test_files_match_source_json(self):
        with open(os.path.join(DESIGN, "source.json"), encoding="utf-8") as f:
            source = json.load(f)
        found = {}
        for dirpath, _, names in os.walk(DESIGN):
            for name in names:
                full = os.path.join(dirpath, name)
                rel = os.path.relpath(full, DESIGN)
                if rel == "source.json":
                    continue
                with open(full, "rb") as f:
                    found[rel] = hashlib.sha256(f.read()).hexdigest()
        self.assertEqual(found, source["sha256"],
                         "gui/design/ changed by hand: run python3 dev/vendor_design.py instead")
        self.assertEqual(source["repo"], "github.com/ultr4nerd/pana-design-system")

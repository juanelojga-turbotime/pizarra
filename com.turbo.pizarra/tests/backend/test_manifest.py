"""The manifest, checked the way Pana's validator and installer check it
(pana-platform.md, section 2, "Build details")."""
import json
import os
import re
import unittest

from helpers import BACKEND, TRICK, load_module

ALLOWED_TYPES = {"string", "integer", "number", "boolean"}
EXEMPT_PARAMS = {"theme", "token"}


class ManifestTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(TRICK, "manifest.json"), encoding="utf-8") as f:
            cls.m = json.load(f)

    def test_required_fields(self):
        for key in ("id", "name", "version", "icon"):
            self.assertTrue(self.m.get(key), key)
        self.assertEqual(self.m["id"], os.path.basename(TRICK))
        self.assertRegex(self.m["version"], r"^\d+\.\d+\.\d+$")
        self.assertTrue(self.m["icon"].startswith("hugeicons:"))
        self.assertNotIn("app_support_dir", self.m, "the data folder follows the trick id, so .beta gets its own")

    def test_handlers_exist_and_are_executable(self):
        paths = {"install.sh", "uninstall.sh"}
        for section in ("queries", "events"):
            for name, spec in self.m.get(section, {}).items():
                paths.add(spec["handler"])
        for rel in paths:
            full = os.path.join(TRICK, rel)
            self.assertTrue(os.path.isfile(full), rel)
            self.assertTrue(os.access(full, os.X_OK), "%s is not executable" % rel)

    def test_field_types(self):
        for name, spec in self.m.get("events", {}).items():
            for key, typ in spec["schema"].items():
                self.assertIn(typ, ALLOWED_TYPES, "%s.%s" % (name, key))
        for name, spec in self.m.get("queries", {}).items():
            self.assertIn(spec.get("returns"), ("object", "array"), name)
            for key, typ in spec.get("params", {}).items():
                self.assertEqual(typ, "string", "query params arrive as strings: %s.%s" % (name, key))

    def test_every_call_is_declared_and_handled(self):
        app = load_module("whiteboard_app_manifest", os.path.join(BACKEND, "app.py"))
        hot = load_module("whiteboard_hot_manifest", os.path.join(BACKEND, "hot.py"))
        declared = {n: "query" for n in self.m.get("queries", {})}
        declared.update({n: "event" for n in self.m.get("events", {})})
        handled = {n: kind for n, (_, kind) in app.CALLS.items()}
        self.assertFalse(set(handled) & set(hot.CALLS), "a call is handled twice")
        handled.update({n: kind for n, (_, kind) in hot.CALLS.items()})
        self.assertEqual(declared, handled)

    def test_every_url_param_the_gui_reads_is_in_links(self):
        read = set()
        gui = os.path.join(TRICK, "gui")
        for dirpath, _, names in os.walk(gui):
            if os.path.join("gui", "design") in dirpath:
                continue
            for name in names:
                if not (name.endswith(".js") or name.endswith(".html")):
                    continue
                with open(os.path.join(dirpath, name), encoding="utf-8") as f:
                    text = f.read()
                if "URLSearchParams" in text:
                    read |= set(re.findall(r"""\.get\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)""", text))
        undeclared = read - EXEMPT_PARAMS - set(self.m.get("links", {}))
        self.assertEqual(undeclared, set())
        self.assertTrue({"board", "probe"} <= set(self.m["links"]))

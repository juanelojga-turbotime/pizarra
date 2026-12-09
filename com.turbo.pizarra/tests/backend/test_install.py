import json
import os
import sqlite3
import subprocess

from helpers import TRICK, TrickCase, clean_env

TABLES = {"meta", "host", "boards", "members", "elements", "templates"}


def schema(path):
    conn = sqlite3.connect(path)
    try:
        return sorted(conn.execute("SELECT type, name, sql FROM sqlite_master").fetchall())
    finally:
        conn.close()


class InstallTest(TrickCase):
    def db(self):
        return os.path.join(self.data, "whiteboard.db")

    def test_fresh_install_makes_the_schema(self):
        conn = sqlite3.connect(self.db())
        try:
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 6)
            self.assertEqual(conn.execute("PRAGMA journal_mode").fetchone()[0], "wal")
            names = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertTrue(TABLES <= names, names)
            self.assertEqual(conn.execute("SELECT id, display_name FROM host").fetchall(), [(1, "")])
            index = conn.execute("SELECT name FROM sqlite_master WHERE type='index' AND name='elements_by_version'").fetchone()
            self.assertIsNotNone(index)
        finally:
            conn.close()
        self.assertTrue(os.path.isdir(os.path.join(self.data, "presence")))

    def test_running_twice_changes_nothing(self):
        before = schema(self.db())
        self.run_install()
        self.assertEqual(schema(self.db()), before)
        with open(os.path.join(self.data, "install.json")) as f:
            self.assertEqual(json.load(f)["runs"], 2)

    def test_install_record(self):
        with open(os.path.join(self.data, "install.json")) as f:
            record = json.load(f)
        self.assertTrue(record["got_trick_app_support"])
        self.assertEqual(record["data_source"], "env")
        self.assertIn("TRICK_APP_SUPPORT", record["trick_vars"])
        self.assertEqual(record["schema_version"], 6)

    def test_fallback_without_trick_app_support(self):
        home = os.path.join(self.tmp, "home")
        proc = subprocess.run(["bash", "install.sh"], cwd=TRICK,
                              env=clean_env(MANO_USER_DIR=home), capture_output=True,
                              text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        folder = os.path.join(home, "app_support", os.path.basename(TRICK))
        self.assertTrue(os.path.isfile(os.path.join(folder, "whiteboard.db")))
        with open(os.path.join(folder, "install.json")) as f:
            record = json.load(f)
        self.assertFalse(record["got_trick_app_support"])
        self.assertEqual(record["data_source"], "fallback")
        self.assertNotIn("TRICK_APP_SUPPORT", record["trick_vars"])

    def test_uninstall_leaves_the_data(self):
        proc = subprocess.run(["bash", "uninstall.sh"], cwd=TRICK,
                              env=clean_env(TRICK_APP_SUPPORT=self.data),
                              capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0)
        self.assertTrue(os.path.isfile(self.db()))


class OldNameTest(TrickCase):
    """The trick was called Pizarra: an old pizarra.db is taken over, once."""
    install = False

    def make_old(self):
        conn = sqlite3.connect(os.path.join(self.data, "pizarra.db"))
        try:
            conn.execute("CREATE TABLE kept (x)")
            conn.execute("INSERT INTO kept VALUES (42)")
            conn.commit()
        finally:
            conn.close()

    def test_install_renames_the_old_database(self):
        self.make_old()
        self.run_install()
        self.assertFalse(os.path.exists(os.path.join(self.data, "pizarra.db")))
        conn = sqlite3.connect(os.path.join(self.data, "whiteboard.db"))
        try:
            self.assertEqual(conn.execute("SELECT x FROM kept").fetchall(), [(42,)])
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 6)
        finally:
            conn.close()

    def test_a_new_database_wins(self):
        self.run_install()
        self.make_old()
        self.run_install()
        self.assertTrue(os.path.exists(os.path.join(self.data, "pizarra.db")))
        conn = sqlite3.connect(os.path.join(self.data, "whiteboard.db"))
        try:
            names = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertNotIn("kept", names)
        finally:
            conn.close()

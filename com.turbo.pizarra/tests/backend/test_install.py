import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from unittest import mock

from helpers import BACKEND, TRICK, TrickCase, clean_env

sys.path.insert(0, BACKEND)
from core import db  # noqa: E402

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
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 11)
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
        self.assertEqual(record["schema_version"], 11)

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

    def make_old_wal(self):
        """An old WAL-mode pizarra.db whose last row is still in its -wal, as a
        handler killed mid-call leaves it: copied while a connection is open."""
        src = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, src, True)
        conn = sqlite3.connect(os.path.join(src, "pizarra.db"))
        try:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.execute("PRAGMA wal_autocheckpoint = 0")
            conn.execute("CREATE TABLE kept (x)")
            conn.execute("INSERT INTO kept VALUES (42)")
            conn.commit()
            for suffix in ("", "-wal", "-shm"):
                shutil.copy(os.path.join(src, "pizarra.db" + suffix), self.data)
        finally:
            conn.close()

    def kept(self, name):
        conn = sqlite3.connect(os.path.join(self.data, name))
        try:
            return conn.execute("SELECT x FROM kept").fetchall()
        finally:
            conn.close()

    def test_install_renames_the_old_database(self):
        self.make_old()
        self.run_install()
        old = os.path.join(self.data, "pizarra.db")
        # The old name stays as a link, so code from before the rename still
        # opens the same boards after a rollback.
        self.assertEqual(os.readlink(old), "whiteboard.db")
        conn = sqlite3.connect(old)
        try:
            self.assertEqual(conn.execute("SELECT x FROM kept").fetchall(), [(42,)])
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 11)
        finally:
            conn.close()
        self.assertFalse(db.adopt_old_name(self.data))  # once only

    def test_rows_still_in_the_wal_move_too(self):
        self.make_old_wal()
        self.assertTrue(os.path.getsize(os.path.join(self.data, "pizarra.db-wal")) > 0)
        self.assertTrue(db.adopt_old_name(self.data))
        self.assertFalse(os.path.exists(os.path.join(self.data, "pizarra.db-wal")))
        self.assertEqual(self.kept("whiteboard.db"), [(42,)])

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

    def test_a_takeover_another_handler_started_goes_on(self):
        # A takeover cut short (its handler died after moving the -wal, before
        # the main file): the next one moves what is left, and nothing is lost.
        self.make_old_wal()
        old = os.path.join(self.data, "pizarra.db")
        new = os.path.join(self.data, "whiteboard.db")
        os.replace(old + "-wal", new + "-wal")
        self.assertTrue(db.adopt_old_name(self.data))
        self.assertEqual(self.kept("whiteboard.db"), [(42,)])

    def test_a_takeover_another_handler_finished_first(self):
        # The other handler moved everything between this one's first check
        # and its own moves: this one answers False and does not fail.
        self.make_old()
        old = os.path.join(self.data, "pizarra.db")
        new = os.path.join(self.data, "whiteboard.db")
        seen = {old: True, new: False}  # what this handler's first check saw
        real_exists = os.path.exists
        os.replace(old, new)
        with mock.patch.object(db.os.path, "exists", side_effect=lambda p: seen.pop(p) if p in seen else real_exists(p)):
            self.assertFalse(db.adopt_old_name(self.data))
        self.assertEqual(self.kept("whiteboard.db"), [(42,)])

    def test_a_late_handler_never_moves_the_link_onto_the_database(self):
        # The other handler finished, symlink included, after this one's first
        # check: under the lock this one sees the link and leaves it alone.
        self.make_old()
        old = os.path.join(self.data, "pizarra.db")
        new = os.path.join(self.data, "whiteboard.db")
        self.assertTrue(db.adopt_old_name(self.data))
        seen = {old: True, new: False}  # what this handler's first check saw
        real_exists = os.path.exists
        with mock.patch.object(db.os.path, "exists", side_effect=lambda p: seen.pop(p) if p in seen else real_exists(p)):
            self.assertFalse(db.adopt_old_name(self.data))
        self.assertFalse(os.path.islink(new))
        self.assertEqual(os.readlink(old), "whiteboard.db")
        self.assertEqual(self.kept("whiteboard.db"), [(42,)])

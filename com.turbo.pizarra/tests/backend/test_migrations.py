import os
import sqlite3
import tempfile
from unittest import mock

from helpers import BACKEND, TrickCase, load_module

db = load_module("whiteboard_db", os.path.join(BACKEND, "core", "db.py"))


class MigrationsTest(TrickCase):
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_schema_version_matches_the_files(self):
        self.assertEqual(db.migration_files()[-1][0], db.SCHEMA_VERSION)
        numbers = [n for n, _ in db.migration_files()]
        self.assertEqual(numbers, list(range(1, len(numbers) + 1)), "numbered without gaps")

    def test_connect_migrates_a_missing_database(self):
        conn = db.connect()
        self.assertEqual(db.user_version(conn), db.SCHEMA_VERSION)
        self.assertEqual(conn.execute("PRAGMA journal_mode").fetchone()[0], "wal",
                         "a database made by a handler gets WAL too")
        conn.close()

    def test_applies_missing_files_in_order_with_a_copy_first(self):
        folder = tempfile.mkdtemp(dir=self.tmp)
        with open(os.path.join(folder, "001_a.sql"), "w") as f:
            f.write("CREATE TABLE a (x INTEGER); -- one\nINSERT INTO a VALUES (1);\n")
        with open(os.path.join(folder, "002_b.sql"), "w") as f:
            f.write("ALTER TABLE a ADD COLUMN y TEXT NOT NULL DEFAULT 'b';\n")
        with mock.patch.object(db, "MIGRATIONS", folder):
            conn = db.open_db()
            with mock.patch.object(db, "migration_files", lambda: [(1, os.path.join(folder, "001_a.sql"))]):
                self.assertEqual(db.migrate(conn), 1)
            self.assertFalse(os.path.exists(os.path.join(self.data, "backups")),
                             "no copy for a fresh database")
            self.assertEqual(db.migrate(conn), 2)
            self.assertEqual(conn.execute("SELECT x, y FROM a").fetchall(), [(1, "b")])
            copies = os.listdir(os.path.join(self.data, "backups"))
            self.assertEqual(len(copies), 1)
            self.assertTrue(copies[0].startswith("pre-migration-002-"))
            self.assertEqual(db.migrate(conn), 2, "nothing left to do")
            conn.close()

    def test_a_database_ahead_of_the_code_is_left_alone(self):
        conn = db.connect()
        conn.execute("PRAGMA user_version = 99")
        self.assertEqual(db.migrate(conn), 99)
        conn.close()
        conn = db.connect()
        self.assertEqual(db.user_version(conn), 99)
        conn.close()

    def test_a_failed_migration_rolls_back(self):
        folder = tempfile.mkdtemp(dir=self.tmp)
        with open(os.path.join(folder, "001_bad.sql"), "w") as f:
            f.write("CREATE TABLE ok (x INTEGER);\nTHIS IS NOT SQL;\n")
        with mock.patch.object(db, "MIGRATIONS", folder):
            conn = db.open_db()
            with self.assertRaises(sqlite3.Error):
                db.migrate(conn)
            self.assertEqual(db.user_version(conn), 0)
            self.assertIsNone(conn.execute("SELECT name FROM sqlite_master WHERE name='ok'").fetchone())
            conn.close()

    def test_keeps_the_last_three_copies(self):
        conn = db.connect()
        folder = os.path.join(self.data, "backups")
        os.makedirs(folder)
        for i in range(5):
            open(os.path.join(folder, "pre-migration-00%d-20260101-00000%d.db" % (i, i)), "w").close()
        db.backup(conn, self.data, 7)
        copies = sorted(os.listdir(folder))
        self.assertEqual(len(copies), 3)
        self.assertTrue(copies[-1].startswith("pre-migration-007-"))
        conn.close()

    def test_statements_split(self):
        sql = "CREATE TABLE t (a TEXT DEFAULT ';');\n-- note\nINSERT INTO t VALUES ('x;y');\n-- end\n"
        self.assertEqual(len(db.statements(sql)), 2)

    def test_a_last_statement_without_semicolon_is_refused(self):
        with self.assertRaises(ValueError):
            db.statements("CREATE TABLE a (x);\n-- add the index\nCREATE INDEX i ON a (x)\n")

    def test_connect_makes_a_missing_data_folder(self):
        os.environ["TRICK_APP_SUPPORT"] = os.path.join(self.tmp, "not", "made", "yet")
        conn = db.connect()
        self.assertEqual(db.user_version(conn), db.SCHEMA_VERSION)
        conn.close()


class Migration002Test(TrickCase):
    """A step 2 database (schema 1) moves to the roles and the People list."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_members_become_people_and_boards_stay_the_admins(self):
        conn = db.open_db()
        first = [db.migration_files()[0]]
        with mock.patch.object(db, "migration_files", lambda: first):
            self.assertEqual(db.migrate(conn), 1)
        conn.executemany("INSERT INTO boards (id, name, created_at) VALUES (?, ?, 1)",
                         [("B" * 16, "One"), ("C" * 16, "Two")])
        conn.executemany(
            "INSERT INTO members (board_id, email, caller_id, display_name, role) VALUES (?, ?, ?, ?, ?)",
            [("B" * 16, "ana@example.com", "user_ana", "Ana", "editor"),
             ("C" * 16, "ana@example.com", "user_ana", "Ana T", "viewer"),
             ("B" * 16, "ben@example.com", None, "Ben", "viewer"),
             ("C" * 16, "eve@example.com", "user_eve", "Eve", "editor"),
             # The same Pana user bound under a second email on another board.
             ("C" * 16, "evey@example.com", "user_eve", "Eve Two", "viewer")])
        two = db.migration_files()[:2]
        with mock.patch.object(db, "migration_files", lambda: two):
            self.assertEqual(db.migrate(conn), 2)
        people = conn.execute("SELECT email, caller_id, display_name, manager, source FROM people "
                              "ORDER BY email").fetchall()
        self.assertEqual(people, [("ana@example.com", "user_ana", "Ana", 0, "visit"),
                                  ("ben@example.com", None, "Ben", 0, "circle"),
                                  ("eve@example.com", "user_eve", "Eve", 0, "visit"),
                                  ("evey@example.com", None, "Eve Two", 0, "circle")])
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM boards WHERE owner_email IS NULL").fetchone()[0], 2)
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM members").fetchone()[0], 5, "members are kept")
        for table in ("vote_rounds", "votes"):
            self.assertIsNotNone(conn.execute("SELECT name FROM sqlite_master WHERE name = ?", (table,)).fetchone())
        self.assertTrue(any(n.startswith("pre-migration-002-") for n in os.listdir(os.path.join(self.data, "backups"))))
        conn.close()


class Migration003Test(TrickCase):
    """A 0.2.1 database (schema 2) moves to person ids, with nothing lost."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_people_members_and_owners_get_person_ids(self):
        conn = db.open_db()
        first = db.migration_files()[:2]
        with mock.patch.object(db, "migration_files", lambda: first):
            self.assertEqual(db.migrate(conn), 2)
        conn.executemany("INSERT INTO boards (id, name, created_at, owner_email) VALUES (?, ?, 1, ?)",
                         [("B" * 16, "Mia's", "mia@example.com"), ("C" * 16, "Admin's", None),
                          ("D" * 16, "Orphan's", "gone@example.com")])
        conn.executemany(
            "INSERT INTO people (email, caller_id, display_name, manager, source, added_at, seen_at) "
            "VALUES (?, ?, ?, ?, ?, 1, ?)",
            [("mia@example.com", "user_mia", "Mia", 1, "visit", 5),
             ("ana@example.com", "user_ana", "Ana", 0, "visit", 6),
             ("cy@example.com", None, "Cy", 0, "circle", None)])
        conn.executemany(
            "INSERT INTO members (board_id, email, display_name, role) VALUES (?, ?, '', ?)",
            [("B" * 16, "mia@example.com", "editor"), ("B" * 16, "ana@example.com", "viewer"),
             ("C" * 16, "cy@example.com", "editor"), ("C" * 16, "lost@example.com", "viewer")])
        upto3 = db.migration_files()[:3]
        with mock.patch.object(db, "migration_files", lambda: upto3):
            self.assertEqual(db.migrate(conn), 3)
        people = dict(conn.execute("SELECT email, id FROM people").fetchall())
        self.assertEqual(set(people), {"mia@example.com", "ana@example.com", "cy@example.com",
                                       "lost@example.com", "gone@example.com"},
                         "a member or owner email missing from the People list gets a row")
        for pid in people.values():
            self.assertRegex(pid, r"^[A-Za-z0-9]{16}$")
        self.assertEqual(len(set(people.values())), 5, "every id is new")
        self.assertEqual(conn.execute("SELECT caller_id, display_name, manager, source, seen_at FROM people "
                                      "WHERE email = 'mia@example.com'").fetchone(),
                         ("user_mia", "Mia", 1, "visit", 5), "nothing else changes")
        members = conn.execute("SELECT board_id, email, person_id, role FROM members ORDER BY board_id, email").fetchall()
        self.assertEqual(members, [("B" * 16, "ana@example.com", people["ana@example.com"], "viewer"),
                                   ("B" * 16, "mia@example.com", people["mia@example.com"], "editor"),
                                   ("C" * 16, "cy@example.com", people["cy@example.com"], "editor"),
                                   ("C" * 16, "lost@example.com", people["lost@example.com"], "viewer")])
        owners = conn.execute("SELECT id, owner_id, owner_email FROM boards ORDER BY id").fetchall()
        self.assertEqual(owners, [("B" * 16, people["mia@example.com"], "mia@example.com"),
                                  ("C" * 16, None, None),
                                  ("D" * 16, people["gone@example.com"], "gone@example.com")])
        self.assertTrue(any(n.startswith("pre-migration-003-") for n in os.listdir(os.path.join(self.data, "backups"))))
        conn.close()


class Migration004Test(TrickCase):
    """A 0.12.x database (schema 3) gets the voting timer's column; its rounds keep no time limit."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_rounds_get_ends_at_and_keep_no_limit(self):
        conn = db.open_db()
        first, four = db.migration_files()[:3], db.migration_files()[:4]
        with mock.patch.object(db, "migration_files", lambda: first):
            self.assertEqual(db.migrate(conn), 3)
        conn.execute("INSERT INTO boards (id, name, created_at) VALUES (?, 'B', 1)", ("B" * 16,))
        conn.execute("INSERT INTO vote_rounds (id, board_id, prompt, votes_each, started_by, started_at) "
                     "VALUES ('R', ?, 'Which?', 3, 'admin', 1)", ("B" * 16,))
        with mock.patch.object(db, "migration_files", lambda: four):  # stop before 005
            self.assertEqual(db.migrate(conn), 4)
        self.assertEqual(conn.execute("SELECT prompt, ends_at FROM vote_rounds").fetchall(), [("Which?", None)])
        self.assertTrue(any(n.startswith("pre-migration-004-") for n in os.listdir(os.path.join(self.data, "backups"))))
        conn.close()


class Migration005Test(TrickCase):
    """A 0.13.x database (schema 4) gets the request column; nobody has an open request (issue #66)."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_people_get_manager_requested_at_and_no_request(self):
        conn = db.open_db()
        first = db.migration_files()[:4]
        with mock.patch.object(db, "migration_files", lambda: first):
            self.assertEqual(db.migrate(conn), 4)
        conn.execute("INSERT INTO people (id, email, display_name, manager, source, added_at) "
                     "VALUES ('P', 'ana@example.com', 'Ana', 0, 'visit', 1)")
        five = db.migration_files()[:5]
        with mock.patch.object(db, "migration_files", lambda: five):  # stop before 006
            self.assertEqual(db.migrate(conn), 5)
        self.assertEqual(conn.execute("SELECT display_name, manager_requested_at FROM people").fetchall(),
                         [("Ana", None)])
        self.assertTrue(any(n.startswith("pre-migration-005-") for n in os.listdir(os.path.join(self.data, "backups"))))
        conn.close()


class Migration006Test(TrickCase):
    """A 0.13.x database (schema 5) gets Groups (issue #75): one starting Group
    holds every board; managers become its managers, everyone else its members;
    no board, Member or owner is lost; waiting manager requests are not copied."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_every_board_and_member_is_kept_in_the_starting_group(self):
        conn = db.open_db()
        five = db.migration_files()[:5]
        with mock.patch.object(db, "migration_files", lambda: five):
            self.assertEqual(db.migrate(conn), 5)
        people = [("PMIA000000000000", "mia@example.com", "Mia", 1, None),
                  ("PANA000000000000", "ana@example.com", "Ana", 0, 77),
                  ("PCY0000000000000", "cy@example.com", "", 0, None)]
        for pid, email, name, manager, asked in people:
            conn.execute("INSERT INTO people (id, email, display_name, manager, source, added_at, "
                         "manager_requested_at) VALUES (?, ?, ?, ?, 'visit', 1, ?)",
                         (pid, email, name, manager, asked))
        boards = [("B000000000000001", "Retro", "PMIA000000000000", None),
                  ("B000000000000002", "Admin's", None, None),
                  ("B000000000000003", "Old", "PMIA000000000000", 9)]
        for bid, name, owner, deleted in boards:
            conn.execute("INSERT INTO boards (id, name, created_at, owner_id, deleted_at) "
                         "VALUES (?, ?, 1, ?, ?)", (bid, name, owner, deleted))
        members = [("B000000000000001", "PMIA000000000000", "mia@example.com", "editor"),
                   ("B000000000000001", "PANA000000000000", "ana@example.com", "viewer"),
                   ("B000000000000002", "PCY0000000000000", "cy@example.com", "editor")]
        for bid, pid, email, role in members:
            conn.execute("INSERT INTO members (board_id, email, display_name, role, person_id) "
                         "VALUES (?, ?, '', ?, ?)", (bid, email, role, pid))
        before = {
            "boards": conn.execute("SELECT id, name, owner_id, deleted_at FROM boards ORDER BY id").fetchall(),
            "members": conn.execute("SELECT board_id, person_id, role FROM members ORDER BY 1, 2").fetchall(),
            "people": conn.execute("SELECT id, manager FROM people ORDER BY id").fetchall(),
        }

        six = db.migration_files()[:6]
        with mock.patch.object(db, "migration_files", lambda: six):
            self.assertEqual(db.migrate(conn), 6)

        self.assertEqual(conn.execute("SELECT id, name, owner_id, deleted_at FROM boards ORDER BY id").fetchall(),
                         before["boards"])
        self.assertEqual(conn.execute("SELECT board_id, person_id, role FROM members ORDER BY 1, 2").fetchall(),
                         before["members"])
        self.assertEqual(conn.execute("SELECT id, manager FROM people ORDER BY id").fetchall(),
                         before["people"])  # people.manager stays, unused
        groups = conn.execute("SELECT id, name FROM groups").fetchall()
        self.assertEqual([g[1] for g in groups], ["Pana team"])
        start = groups[0][0]
        self.assertEqual(len(start), 16)
        self.assertEqual(conn.execute("SELECT DISTINCT group_id FROM boards").fetchall(), [(start,)])
        self.assertEqual(conn.execute("SELECT person_id, manager FROM group_people WHERE group_id = ? "
                                      "ORDER BY person_id", (start,)).fetchall(),
                         [("PANA000000000000", 0), ("PCY0000000000000", 0), ("PMIA000000000000", 1)])
        self.assertEqual(conn.execute("SELECT id, access_requested_at, access_note FROM people "
                                      "ORDER BY id").fetchall(),
                         [("PANA000000000000", None, None), ("PCY0000000000000", None, None),
                          ("PMIA000000000000", None, None)])
        self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])
        self.assertTrue(any(n.startswith("pre-migration-006-") for n in os.listdir(os.path.join(self.data, "backups"))))
        conn.close()

    def test_an_empty_database_gets_the_starting_group(self):
        conn = db.open_db()
        six = db.migration_files()[:6]
        with mock.patch.object(db, "migration_files", lambda: six):
            self.assertEqual(db.migrate(conn), 6)
        self.assertEqual(conn.execute("SELECT name FROM groups").fetchall(), [("Pana team",)])
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM group_people").fetchone()[0], 0)
        conn.close()


class Migration008Test(TrickCase):
    """A 0.15.x database (schema 7) gets the thumbnails table (issue #117), empty,
    with nothing else changed; a rollback's code can still delete a board."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_adds_an_empty_thumbnails_table(self):
        conn = db.open_db()
        seven = db.migration_files()[:7]
        with mock.patch.object(db, "migration_files", lambda: seven):
            self.assertEqual(db.migrate(conn), 7)
        conn.execute("INSERT INTO boards (id, name, created_at, version) VALUES ('B000000000000001', 'Retro', 1, 3)")
        self.assertEqual(db.migrate(conn), db.SCHEMA_VERSION)
        self.assertEqual(conn.execute("SELECT id, name, version FROM boards").fetchall(),
                         [("B000000000000001", "Retro", 3)])
        cols = [r[1] for r in conn.execute("PRAGMA table_info(thumbnails)")]
        self.assertEqual(cols, ["board_id", "image", "type", "board_version", "saved_at"])
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM thumbnails").fetchone()[0], 0)
        conn.execute("INSERT INTO thumbnails VALUES ('B000000000000001', x'00', 'image/webp', 3, 1)")
        with self.assertRaises(sqlite3.IntegrityError):
            conn.execute("INSERT INTO thumbnails VALUES ('B000000000000001', x'00', 'image/png', 3, 1)")
        # 0.15.x's housekeeping deletes a board's rows by hand, then the board:
        # the picture goes with it.
        conn.execute("DELETE FROM boards WHERE id = 'B000000000000001'")
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM thumbnails").fetchone()[0], 0)
        self.assertTrue(any(n.startswith("pre-migration-008-") for n in os.listdir(os.path.join(self.data, "backups"))))
        conn.close()


class LanguagesMigrationTest(TrickCase):
    """Schema 8 gets an empty languages table; only en, es and pt fit."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_adds_an_empty_languages_table(self):
        conn = db.open_db()
        eight = db.migration_files()[:8]
        with mock.patch.object(db, "migration_files", lambda: eight):
            self.assertEqual(db.migrate(conn), 8)
        self.assertEqual(db.migrate(conn), db.SCHEMA_VERSION)
        cols = [r[1] for r in conn.execute("PRAGMA table_info(languages)")]
        self.assertEqual(cols, ["person_id", "lang", "set_at"])
        with self.assertRaises(sqlite3.IntegrityError):
            conn.execute("INSERT INTO languages VALUES ('admin', 'fr', 1)")


class Migration010Test(TrickCase):
    """A 0.15.x database (schema 9), copied with its rows, gets step 17's access
    (whiteboard-backend.md, section 4): every board keeps its Owner, its members
    rows and Roles, and starts with "No group" and group_role viewer; Groups,
    their people and Admin marks stay; nobody gains access."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def old_database(self):
        """A 0.15.x database at schema 9: Groups with a manager (Mia) and a plain
        member (Ana) in Design, every board in a Group, an Admin (Ada), a waiting
        access request (Eve)."""
        conn = db.open_db()
        nine = db.migration_files()[:9]
        with mock.patch.object(db, "migration_files", lambda: nine):
            self.assertEqual(db.migrate(conn), 9)
        people = [("PMIA000000000000", "mia@example.com", "user_mia", 0, None),
                  ("PANA000000000000", "ana@example.com", "user_ana", 0, None),
                  ("PBEN000000000000", "ben@example.com", "user_ben", 0, None),
                  ("PADA000000000000", "ada@example.com", "user_ada", 1, None),
                  ("PEVE000000000000", "eve@example.com", "user_eve", 0, 77)]
        for pid, email, caller, admin, asked in people:
            conn.execute("INSERT INTO people (id, email, caller_id, display_name, source, added_at, admin, "
                         "access_requested_at) VALUES (?, ?, ?, ?, 'visit', 1, ?, ?)",
                         (pid, email, caller, email.split("@")[0].title(), admin, asked))
        conn.execute("INSERT INTO groups (id, name, created_at) VALUES ('GDESIGN000000000', 'Design', 1)")
        pana = conn.execute("SELECT id FROM groups WHERE name = 'Pana team'").fetchone()[0]
        conn.executemany("INSERT INTO group_people (group_id, person_id, manager, added_at) VALUES (?, ?, ?, 1)",
                         [("GDESIGN000000000", "PMIA000000000000", 1), ("GDESIGN000000000", "PANA000000000000", 0),
                          (pana, "PBEN000000000000", 0)])
        boards = [("B000000000000001", "Retro", "PBEN000000000000", "GDESIGN000000000", None),
                  ("B000000000000002", "Host's", None, pana, None),
                  ("B000000000000003", "Old", "PBEN000000000000", "GDESIGN000000000", 9)]
        for bid, name, owner, group, deleted in boards:
            conn.execute("INSERT INTO boards (id, name, created_at, owner_id, group_id, deleted_at) "
                         "VALUES (?, ?, 1, ?, ?, ?)", (bid, name, owner, group, deleted))
        conn.executemany("INSERT INTO members (board_id, email, display_name, role, person_id) "
                         "VALUES (?, ?, '', ?, ?)",
                         [("B000000000000001", "ben@example.com", "editor", "PBEN000000000000"),
                          ("B000000000000002", "ana@example.com", "viewer", "PANA000000000000")])
        return conn

    def snapshot(self, conn):
        return {
            "boards": conn.execute("SELECT id, name, owner_id, deleted_at FROM boards ORDER BY id").fetchall(),
            "members": conn.execute("SELECT board_id, person_id, role FROM members ORDER BY 1, 2").fetchall(),
            "groups": conn.execute("SELECT id, name FROM groups ORDER BY id").fetchall(),
            "group_people": conn.execute("SELECT group_id, person_id, manager FROM group_people "
                                         "ORDER BY 1, 2").fetchall(),
            "people": conn.execute("SELECT id, admin, access_requested_at FROM people ORDER BY id").fetchall(),
        }

    def test_every_board_keeps_its_people_and_starts_with_no_group(self):
        conn = self.old_database()
        before = self.snapshot(conn)
        self.assertEqual(db.migrate(conn), db.SCHEMA_VERSION)
        self.assertEqual(self.snapshot(conn), before, "Owners, rows, Groups, their people and Admin marks stay")
        # 010 clears every Group; 011 then sets group_role to editor everywhere.
        self.assertEqual(conn.execute("SELECT id, group_id, group_role FROM boards ORDER BY id").fetchall(),
                         [("B000000000000001", None, "editor"), ("B000000000000002", None, "editor"),
                          ("B000000000000003", None, "editor")])
        with self.assertRaises(sqlite3.IntegrityError):
            conn.execute("UPDATE boards SET group_role = 'owner'")
        self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])
        self.assertTrue(any(n.startswith("pre-migration-010-") for n in os.listdir(os.path.join(self.data, "backups"))))
        conn.close()

    def test_nobody_gains_access_and_old_managers_lose_what_they_only_managed(self):
        self.old_database().close()
        self.run_install()
        self.run_install()  # install.sh run twice: no repair step puts the boards back in a Group
        conn = db.open_db()
        self.assertEqual(conn.execute("SELECT DISTINCT group_id FROM boards").fetchall(), [(None,)])
        conn.close()

        def get(caller, board="B000000000000001"):
            r = self.call("get_board", params={"board_id": board, "cursor": ""}, role="guest",
                          email=caller + "@example.com", caller_id="user_" + caller)
            return r["role"] if r.get("ok") else r["error"]

        self.assertEqual(get("mia"), "not_member", "a 0.15.x Group manager with no row")
        self.assertEqual(get("ana"), "not_member", "a plain Group member with no row")
        self.assertEqual(get("ben"), "owner")
        self.assertEqual(get("ana", "B000000000000002"), "viewer", "her own row stays")
        self.assertEqual(get("ben", "B000000000000002"), "not_member", "Pana team no longer opens the board")
        self.assertEqual(get("ada"), "admin", "Admin marks stay")
        r = self.call("list_boards", role="guest", email="eve@example.com", caller_id="user_eve")
        self.assertEqual(r["boards"], [])
        self.assertNotIn("access_requested", r, "open access requests are dropped")


class Migration011Test(TrickCase):
    """A 0.16.x database (schema 10) with a board whose Group had "can view":
    every board's Group now gets "can edit" (11 Dec 2026)."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_every_groups_role_becomes_editor(self):
        conn = db.open_db()
        ten = db.migration_files()[:10]
        with mock.patch.object(db, "migration_files", lambda: ten):
            self.assertEqual(db.migrate(conn), 10)
        conn.execute("INSERT INTO groups (id, name, created_at) VALUES ('GDESIGN000000000', 'Design', 1)")
        conn.executemany("INSERT INTO boards (id, name, created_at, group_id, group_role) VALUES (?, ?, 1, ?, ?)",
                         [("B000000000000001", "Viewers", "GDESIGN000000000", "viewer"),
                          ("B000000000000002", "Editors", "GDESIGN000000000", "editor"),
                          ("B000000000000003", "No group", None, "viewer")])
        self.assertEqual(db.migrate(conn), db.SCHEMA_VERSION)
        self.assertEqual(conn.execute("SELECT id, group_id, group_role FROM boards ORDER BY id").fetchall(),
                         [("B000000000000001", "GDESIGN000000000", "editor"),
                          ("B000000000000002", "GDESIGN000000000", "editor"),
                          ("B000000000000003", None, "editor")])
        conn.close()


class Migration013Test(TrickCase):
    """A 0.16.12 database (schema 12) with one ended round: migration 013 adds
    end_reason (null for old rounds) and the past-votes index; the round stays
    on the board and becomes the first past vote (#216, 15 Dec 2026)."""
    install = False

    def setUp(self):
        super().setUp()
        os.environ["TRICK_APP_SUPPORT"] = self.data
        self.addCleanup(os.environ.pop, "TRICK_APP_SUPPORT", None)

    def test_old_rounds_keep_their_results(self):
        conn = db.open_db()
        twelve = db.migration_files()[:12]
        with mock.patch.object(db, "migration_files", lambda: twelve):
            self.assertEqual(db.migrate(conn), 12)
        conn.execute("INSERT INTO boards (id, name, created_at) VALUES ('B000000000000001', 'Retro', 1)")
        conn.execute("INSERT INTO vote_rounds (id, board_id, prompt, votes_each, started_by, started_at, ended_at) "
                     "VALUES ('R1', 'B000000000000001', 'Which first?', 3, 'admin', 10, 20)")
        self.assertEqual(db.migrate(conn), db.SCHEMA_VERSION)
        self.assertEqual(conn.execute("SELECT id, ended_at, cleared, end_reason FROM vote_rounds").fetchall(),
                         [("R1", 20, 0, None)])
        names = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'index'")}
        self.assertIn("vote_rounds_board", names)
        conn.close()

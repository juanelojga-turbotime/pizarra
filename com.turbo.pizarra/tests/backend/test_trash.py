"""Duplicate, Trash and housekeeping (whiteboard-backend.md, sections 10 and 14),
through scripts/run.sh. Each role per call is in test_rules.MinimumRoleTest."""
import os
import sys
import time

from helpers import BACKEND
from synchelp import SyncCase, create, delete, sticky
from test_rules import ANA, BEN, EVE, MIA

DAY = 86400


class DuplicateTest(SyncCase):
    def test_a_copy_has_the_live_elements_and_only_its_owner(self):
        a, b = sticky(), sticky()
        self.ok(self.sync([create(a), create(b)]))
        self.ok(self.sync([delete(b["id"])], since=1))
        r = self.ok(self.ev("duplicate_board", {"board_id": self.board, "name": " Retro copy "}, MIA))
        copy = r["board"]
        self.assertEqual((copy["name"], copy["role"], copy["element_count"]), ("Retro copy", "owner", 1))
        self.assertNotEqual(copy["id"], self.board)
        page = self.ok(self.call("get_board", params={"board_id": copy["id"], "cursor": ""}, **MIA))
        self.assertEqual(page["as_of"], 1)
        self.assertEqual([(e["id"], e["version"], e["deleted"]) for e in page["elements"]],
                         [(a["id"], 1, False)])
        self.assertEqual(page["elements"][0]["text"], a["text"])
        # No members are copied: Ana and Ben are on the original only.
        members = self.ok(self.call("list_members", params={"board_id": copy["id"]}, **MIA))["members"]
        self.assertEqual([m["role"] for m in members], ["admin", "owner"])
        self.assertEqual(self.call("get_board", params={"board_id": copy["id"], "cursor": ""}, **ANA)["error"],
                         "not_member")
        # The copy pulls and syncs like any board, from version 1.
        self.assertEqual(self.ok(self.pull(1, board=copy["id"], who=MIA))["changes"], [])
        self.ok(self.sync([create(sticky())], since=1, board=copy["id"], who=MIA))

    def test_the_admin_owns_its_copy_and_an_empty_board_copies(self):
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.board, "name": "Empty"}))["board"]
        self.assertEqual((copy["role"], copy["element_count"]), ("admin", 0))
        self.assertEqual(self.ok(self.pull(0, board=copy["id"]))["version"], 0)
        self.assertNotIn(copy["id"], [b["id"] for b in self.ok(self.call("list_boards", **MIA))["boards"]])

    def test_an_owner_in_no_group_cannot_duplicate(self):
        # Handed the board, Ana owns it but is in no Group, so a copy has no Group to go to.
        self.ok(self.ev("set_owner", {"board_id": self.board, "person_id": self.pid("ana@example.com")}, MIA))
        r = self.ev("duplicate_board", {"board_id": self.board, "name": "Copy"}, ANA)
        self.assertEqual(r["error"], "not_in_group")

    def test_inputs_are_checked(self):
        for payload, code in (({"board_id": self.board, "name": ""}, "bad_input"),
                              ({"board_id": self.board, "name": "x" * 101}, "too_large"),
                              ({"board_id": "short", "name": "Copy"}, "bad_input")):
            with self.subTest(payload=payload):
                self.assertEqual(self.ev("duplicate_board", payload).get("error"), code)

    def test_a_board_in_trash_cannot_be_duplicated(self):
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        r = self.ev("duplicate_board", {"board_id": self.board, "name": "Copy"}, MIA)
        self.assertEqual(r["error"], "board_in_trash")


class TrashTest(SyncCase):
    def test_delete_list_and_restore(self):
        self.ok(self.sync([create(sticky())]))
        r = self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertEqual((r["board"]["id"], r["board"]["days_left"]), (self.board, 15))
        # Off every list; refused to everyone on it, as a board in Trash.
        for who in (MIA, ANA, BEN):
            self.assertEqual(self.ok(self.call("list_boards", **who))["boards"], [])
            self.assertEqual(self.pull(0, who=who)["error"], "board_in_trash")
        self.assertEqual(self.ok(self.call("list_boards", **MIA))["in_trash"], 1)
        self.assertEqual(self.ok(self.call("list_boards", **ANA))["in_trash"], 0)
        # Trash: the owner and the admin see it with its days left; an editor sees nothing.
        for who in (MIA, {}):
            trash = self.ok(self.call("list_trash", **who))["boards"]
            self.assertEqual([(b["id"], b["name"], b["days_left"], b["element_count"]) for b in trash],
                             [(self.board, "Retro", 15, 1)])
        self.assertEqual(self.ok(self.call("list_trash", **ANA))["boards"], [])
        # Deleting again is refused: it is already in Trash.
        self.assertEqual(self.ev("delete_board", {"board_id": self.board}, MIA)["error"], "board_in_trash")
        r = self.ok(self.ev("restore_board", {"board_id": self.board}, MIA))
        self.assertEqual((r["board"]["id"], r["board"]["role"], r["board"]["element_count"]),
                         (self.board, "owner", 1))
        self.assertEqual(self.ok(self.call("list_trash", **MIA))["boards"], [])
        self.assertEqual([b["id"] for b in self.ok(self.call("list_boards", **ANA))["boards"]], [self.board])
        self.assertEqual(self.ok(self.pull(0, who=BEN))["version"], 1, "members and content came back")

    def test_days_left_count_down(self):
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        with self.db() as conn:
            conn.execute("UPDATE boards SET deleted_at = ? WHERE id = ?",
                         (int(time.time()) - 14 * DAY - 60, self.board))
        self.assertEqual(self.ok(self.call("list_trash", **MIA))["boards"][0]["days_left"], 1)
        with self.db() as conn:
            conn.execute("UPDATE boards SET deleted_at = ? WHERE id = ?",
                         (int(time.time()) - 3 * DAY - 60, self.board))
        self.assertEqual(self.ok(self.call("list_trash", **MIA))["boards"][0]["days_left"], 12)
        with self.db() as conn:
            conn.execute("UPDATE boards SET deleted_at = ? WHERE id = ?",
                         (int(time.time()) - 15 * DAY - 60, self.board))
        self.assertEqual(self.ok(self.call("list_trash", **MIA))["boards"][0]["days_left"], 0, "due, not yet cleaned")

    def test_the_admin_restores_any_board_and_others_cannot(self):
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertEqual(self.ev("restore_board", {"board_id": self.board}, ANA)["error"], "role_refused")
        self.assertEqual(self.ev("restore_board", {"board_id": self.board}, EVE)["error"], "not_member")
        self.ok(self.ev("restore_board", {"board_id": self.board}))
        # Restoring a live board changes nothing.
        self.ok(self.ev("restore_board", {"board_id": self.board}, MIA))

    def test_a_board_past_its_days_cannot_be_restored(self):
        # Housekeeping may already be deleting it: a restore could bring back half a board.
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        with self.db() as conn:
            conn.execute("UPDATE boards SET deleted_at = ? WHERE id = ?",
                         (int(time.time()) - 15 * DAY - 60, self.board))
        for who in (MIA, {}):
            self.assertEqual(self.ev("restore_board", {"board_id": self.board}, who)["error"], "not_found")
        self.assertEqual(self.ok(self.call("list_trash", **MIA))["boards"][0]["days_left"], 0, "still in Trash")

    def test_the_trash_of_an_owner_holds_only_their_boards(self):
        other = self.ok(self.ev("create_board", {"name": "Admin's"}))["board"]["id"]
        self.ok(self.ev("delete_board", {"board_id": other}))
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertEqual([b["id"] for b in self.ok(self.call("list_trash", **MIA))["boards"]], [self.board])
        self.assertEqual({b["id"] for b in self.ok(self.call("list_trash"))["boards"]}, {self.board, other})
        self.assertEqual(self.ok(self.call("list_boards"))["in_trash"], 2)


class HousekeepingTest(SyncCase):
    def age(self, sql, *args):
        with self.db() as conn:
            conn.execute(sql, args)

    def board_row(self, board_id=None):
        with self.db() as conn:
            return conn.execute("SELECT version, floor_version FROM boards WHERE id = ?",
                                (board_id or self.board,)).fetchone()

    def test_old_trash_goes_for_good_and_new_trash_stays(self):
        self.ok(self.sync([create(sticky())]))
        self.ok(self.pull(0, who=ANA, presence={"holding": []}))
        young = self.ok(self.ev("create_board", {"name": "Young"}))["board"]["id"]
        self.ok(self.ev("delete_board", {"board_id": young}))
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.age("UPDATE boards SET deleted_at = ? WHERE id = ?", int(time.time()) - 15 * DAY - 60, self.board)
        r = self.ok(self.ev("housekeeping", {}))
        self.assertEqual((r["boards"], r["done"]), (1, True))
        with self.db() as conn:
            for table in ("elements", "members", "vote_rounds"):
                n = conn.execute("SELECT COUNT(*) FROM %s WHERE board_id = ?" % table, (self.board,)).fetchone()[0]
                self.assertEqual(n, 0, table)
            self.assertIsNone(conn.execute("SELECT 1 FROM boards WHERE id = ?", (self.board,)).fetchone())
        self.assertFalse(os.path.exists(os.path.join(self.data, "presence", self.board)))
        self.assertEqual([b["id"] for b in self.ok(self.call("list_trash"))["boards"]], [young])
        self.assertEqual(self.call("restore_board", "event", payload={"board_id": self.board}, **MIA)["error"],
                         "not_member")

    def test_a_board_restored_during_a_purge_keeps_its_other_elements(self):
        # Each chunk checks the board is still due, so a purge stops at once.
        self.ok(self.sync([create(sticky()) for _ in range(3)]))
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.age("UPDATE boards SET deleted_at = ? WHERE id = ?", int(time.time()) - 15 * DAY - 60, self.board)
        sys.path.insert(0, BACKEND)
        from core import db, housekeeping as hk
        os.environ["TRICK_APP_SUPPORT"] = self.data
        old_chunk, hk.CHUNK = hk.CHUNK, 1
        calls = []

        def more():  # the owner restores the board after the first chunk
            calls.append(1)
            if len(calls) == 2:
                self.age("UPDATE boards SET deleted_at = NULL WHERE id = ?", self.board)
            return True
        try:
            conn = db.connect()
            try:
                out = {"boards": 0}
                self.assertTrue(hk._old_trash(conn, time.time(), out, more))
            finally:
                conn.close()
        finally:
            hk.CHUNK = old_chunk
            del os.environ["TRICK_APP_SUPPORT"]
        self.assertEqual(out["boards"], 0)
        with self.db() as conn:
            left = conn.execute("SELECT COUNT(*) FROM elements WHERE board_id = ?", (self.board,)).fetchone()[0]
            self.assertIsNotNone(conn.execute("SELECT 1 FROM boards WHERE id = ?", (self.board,)).fetchone())
        self.assertEqual(left, 2, "one chunk of one element went before the restore, no more")

    def test_old_tombstones_go_and_the_floor_rises(self):
        a, b, c = sticky(), sticky(), sticky()
        self.ok(self.sync([create(a), create(b), create(c)]))          # version 1
        self.ok(self.sync([delete(a["id"])], since=1))                  # version 2
        self.ok(self.sync([delete(b["id"])], since=2))                  # version 3
        self.age("UPDATE elements SET updated_at = ? WHERE board_id = ? AND id = ?",
                 int(time.time()) - DAY - 60, self.board, a["id"])
        r = self.ok(self.ev("housekeeping", {}))
        self.assertEqual(r["tombstones"], 1)
        self.assertEqual(self.board_row(), (3, 2))
        with self.db() as conn:
            ids = {row[0] for row in conn.execute("SELECT id FROM elements WHERE board_id = ?", (self.board,))}
        self.assertEqual(ids, {b["id"], c["id"]}, "the young tombstone and the live element stay")
        # A client from before the delete it may have missed reloads; one after it does not.
        self.assertTrue(self.ok(self.pull(1, who=ANA))["reload"])
        r = self.ok(self.pull(2, who=ANA))
        self.assertEqual((r["reload"], [x["id"] for x in r["changes"]]), (False, [b["id"]]))
        # Its sync is still applied, and answered with reload too.
        r = self.ok(self.sync([create(sticky())], since=1, who=ANA))
        self.assertEqual((r["reload"], r["refused"], r["version"]), (True, [], 4))

    def test_old_presence_files_and_folders_of_gone_boards(self):
        self.ok(self.pull(0, who=ANA, presence={"holding": []}))
        self.ok(self.pull(0, who=BEN, presence={"holding": []}))
        folder = os.path.join(self.data, "presence", self.board)
        files = sorted(os.listdir(folder))
        self.assertEqual(len(files), 2)
        old = time.time() - 3600 - 60
        os.utime(os.path.join(folder, files[0]), (old, old))
        stray = os.path.join(self.data, "presence", "A" * 16)
        os.makedirs(stray)
        r = self.ok(self.ev("housekeeping", {}))
        self.assertEqual(r["presence_files"], 1)
        self.assertEqual(os.listdir(folder), files[1:])
        self.assertFalse(os.path.exists(stray))

    def test_old_backups_beyond_the_last_three(self):
        folder = os.path.join(self.data, "backups")
        os.makedirs(folder, exist_ok=True)
        names = ["pre-migration-00%d-2026120%d-000000.db" % (i, i) for i in range(1, 6)]
        for n in names:
            open(os.path.join(folder, n), "w").close()
        self.assertEqual(self.ok(self.ev("housekeeping", {}))["backups"], 2)
        self.assertEqual(sorted(os.listdir(folder)), names[2:])

    def test_a_normal_call_runs_it_at_most_once_an_hour(self):
        a = sticky()
        self.ok(self.sync([create(a)]))
        self.ok(self.sync([delete(a["id"])], since=1))
        self.age("UPDATE elements SET updated_at = ? WHERE board_id = ?", int(time.time()) - DAY - 60, self.board)
        # setUp's calls ran it already, less than an hour ago: nothing happens.
        self.ok(self.call("list_boards", **MIA))
        self.assertEqual(self.board_row(), (2, 0))
        # pull and sync never run it, even when it is due.
        self.age("UPDATE meta SET value = ? WHERE key = 'last_housekeeping'", str(int(time.time()) - 3700))
        self.ok(self.pull(2, who=ANA))
        self.assertEqual(self.board_row(), (2, 0))
        # Any other call does, after answering its own request.
        r = self.ok(self.call("list_boards", **MIA))
        self.assertEqual([b["id"] for b in r["boards"]], [self.board])
        self.assertEqual(self.board_row(), (2, 2))
        with self.db() as conn:
            last = int(conn.execute("SELECT value FROM meta WHERE key = 'last_housekeeping'").fetchone()[0])
        self.assertLess(abs(last - time.time()), 30)

    def test_a_failure_inside_it_never_fails_the_call(self):
        self.age("UPDATE meta SET value = ? WHERE key = 'last_housekeeping'", "0")
        open(os.path.join(self.data, "backups"), "w").close()  # a file where a folder should be
        r = self.ok(self.call("list_boards", **MIA))
        self.assertEqual([b["id"] for b in r["boards"]], [self.board])

    def test_only_the_admin_runs_it_by_hand(self):
        self.assertEqual(self.ev("housekeeping", {}, MIA)["error"], "admin_only")

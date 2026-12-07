"""The board and member calls of step 2: inputs, answers, paging and limits."""
import contextlib
import io
import json
import os
import sqlite3
from unittest import mock

from helpers import BACKEND, TrickCase, load_module
from test_rules import ANA, BEN, BoardCase


class CreateAndRenameTest(TrickCase):
    def test_create_board(self):
        r = self.call("create_board", "event", payload={"name": "  Planning, ñ  "})
        self.assertTrue(r["ok"], r)
        b = r["board"]
        self.assertRegex(b["id"], r"^[A-Za-z0-9]{16}$")
        self.assertEqual((b["name"], b["role"], b["element_count"]), ("Planning, ñ", "editor", 0))
        self.assertEqual(self.call("overview")["boards"], 1)

    def test_names_are_checked(self):
        for name, code in (("", "bad_input"), ("   ", "bad_input"), ("x" * 101, "too_large"),
                           (42, "bad_input"), ("a\nb", "bad_input")):
            with self.subTest(name=name):
                r = self.call("create_board", "event", payload={"name": name})
                self.assertEqual(r.get("error"), code, r)
        self.assertTrue(self.call("create_board", "event", payload={"name": "x" * 100})["ok"])
        self.assertEqual(self.call("create_board", "event")["error"], "bad_input", "missing field")
        self.assertEqual(self.call("create_board", "event", raw_payload={"name": "nope"})["error"], "bad_input")

    def test_rename_board(self):
        b = self.call("create_board", "event", payload={"name": "Old"})["board"]["id"]
        r = self.call("rename_board", "event", payload={"board_id": b, "name": " New "})
        self.assertEqual(r["board"], {"id": b, "name": "New"})
        self.assertEqual(self.call("list_boards")["boards"][0]["name"], "New")
        self.assertEqual(self.call("rename_board", "event", payload={"board_id": "../x", "name": "N"})["error"],
                         "bad_input")

    def test_set_host_name(self):
        r = self.call("set_host_name", "event", payload={"display_name": " Juan "})
        self.assertEqual(r["display_name"], "Juan")
        self.assertEqual(self.call("set_host_name", "event", payload={"display_name": "x" * 61})["error"],
                         "too_large")


class MembersTest(BoardCase):
    def members(self, who=None):
        return self.ok(self.call("list_members", params={"board_id": self.board}, **(who or {})))

    def test_list_members(self):
        self.ok(self.call("set_host_name", "event", payload={"display_name": "Juan"}))
        r = self.members()
        self.assertEqual(r["me"], "host")
        self.assertEqual(r["members"][0], {"host": True, "email": None, "display_name": "Juan",
                                           "role": "editor", "joined": True})
        self.assertEqual([(m["email"], m["role"], m["joined"]) for m in r["members"][1:]],
                         [("ana@example.com", "editor", False), ("ben@example.com", "viewer", False)])
        self.assertEqual(self.members(ANA)["me"], "ana@example.com")
        self.assertTrue(self.members(ANA)["members"][1]["joined"], "Ana's own call bound her")

    def test_set_member_checks_inputs(self):
        cases = [({"email": "not-an-email"}, "bad_input"), ({"email": ""}, "bad_input"),
                 ({"role": "owner"}, "bad_input"), ({"display_name": ""}, "bad_input"),
                 ({"display_name": "x" * 61}, "too_large"), ({"board_id": "short"}, "bad_input")]
        for change, code in cases:
            payload = {"board_id": self.board, "email": "cy@example.com", "display_name": "Cy", "role": "viewer"}
            payload.update(change)
            with self.subTest(change=change):
                self.assertEqual(self.call("set_member", "event", payload=payload).get("error"), code)

    def test_set_member_normalises_the_email_and_updates(self):
        r = self.ok(self.add("  Cy@Example.COM ", "Cy", "viewer"))
        self.assertEqual(r["member"]["email"], "cy@example.com")
        self.ok(self.add("cy@example.com", "Cyrus", "editor"))
        rows = [m for m in self.members()["members"] if m["email"] == "cy@example.com"]
        self.assertEqual([(m["display_name"], m["role"]) for m in rows], [("Cyrus", "editor")])

    def test_member_limit(self):
        with self.db() as conn:
            conn.executemany("INSERT INTO members (board_id, email, display_name, role) VALUES (?, ?, 'P', 'viewer')",
                             [(self.board, "p%d@example.com" % i) for i in range(98)])
        r = self.add("last@example.com", "Last", "viewer")
        self.assertEqual(r["error"], "limit_reached")
        self.ok(self.add("ana@example.com", "Ana", "viewer"))  # updating is still fine

    def test_remove_member_drops_the_row_and_the_presence_file(self):
        self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}, **BEN))
        folder = os.path.join(self.data, "presence", self.board)
        os.makedirs(folder)
        path = os.path.join(folder, "user_ben.json")
        open(path, "w").close()
        self.ok(self.call("remove_member", "event", payload={"board_id": self.board, "email": "BEN@example.com"}))
        self.assertFalse(os.path.exists(path))
        r = self.call("get_board", params={"board_id": self.board, "cursor": ""}, **BEN)
        self.assertEqual(r["error"], "not_member")
        self.assertEqual(self.call("remove_member", "event",
                                   payload={"board_id": self.board, "email": "ben@example.com"})["error"], "not_found")

    def test_an_editor_guest_manages_members(self):
        self.ok(self.add("cy@example.com", "Cy", "viewer", who=ANA))
        self.ok(self.call("remove_member", "event", payload={"board_id": self.board, "email": "cy@example.com"}, **ANA))


def seed(conn, board, ids, size=10):
    conn.executemany(
        "INSERT INTO elements (board_id, id, type, data, z, version, updated_by, updated_at) "
        "VALUES (?, ?, 'sticky', ?, 'a0', 3, 'host', 1)",
        [(board, i, json.dumps({"x": 0, "y": 0, "w": 200, "h": 200, "note": "n" * size})) for i in ids])


class GetBoardTest(BoardCase):
    def get(self, cursor="", who=None):
        return self.ok(self.call("get_board", params={"board_id": self.board, "cursor": cursor}, **(who or {})))

    def test_an_empty_board(self):
        r = self.get()
        self.assertEqual((r["board"]["name"], r["role"], r["as_of"], r["elements"], r["next_cursor"]),
                         ("Retro", "editor", 0, [], None))
        self.assertEqual(self.get(who=BEN)["role"], "viewer")

    def test_live_elements_in_id_order_with_tombstones_left_out(self):
        ids = ["%016d" % i for i in (3, 1, 2)]
        with self.db() as conn:
            seed(conn, self.board, ids)
            conn.execute("UPDATE elements SET deleted = 1 WHERE id = ?", (ids[2],))
            conn.execute("UPDATE boards SET version = 7")
        r = self.get()
        self.assertEqual([e["id"] for e in r["elements"]], sorted(ids[:2]))
        self.assertEqual(r["as_of"], 7)
        el = r["elements"][0]
        self.assertEqual((el["type"], el["z"], el["version"], el["w"]), ("sticky", "a0", 3, 200))

    def test_bad_cursor(self):
        r = self.call("get_board", params={"board_id": self.board, "cursor": "x'; DROP"})
        self.assertEqual(r["error"], "bad_input")

    def test_paging(self):
        """Run in process, with a small page size, and walk every page."""
        ids = ["%016d" % i for i in range(25)]
        with self.db() as conn:
            seed(conn, self.board, ids, size=100)
        app = load_module("pizarra_app_paging", os.path.join(BACKEND, "app.py"))
        seen, cursor, pages = [], "", 0
        while True:
            out = io.StringIO()
            env = {"TRICK_APP_SUPPORT": self.data, "TRICK_QUERY": "get_board", "TRICK_CALLER_ROLE": "owner",
                   "TRICK_PARAM_BOARD_ID": self.board, "TRICK_PARAM_CURSOR": cursor}
            with mock.patch.dict(os.environ, env), mock.patch.object(app.limits, "MAX_REPLY_BYTES", 4000), \
                    contextlib.redirect_stdout(out):
                app.main(["app.py", "get_board"])
            r = json.loads(out.getvalue())
            self.assertTrue(r["ok"], r)
            self.assertLessEqual(len(out.getvalue().encode()), 4000)
            seen += [e["id"] for e in r["elements"]]
            pages += 1
            if r["next_cursor"] is None:
                break
            cursor = r["next_cursor"]
        self.assertEqual(seen, ids)
        self.assertGreater(pages, 2)

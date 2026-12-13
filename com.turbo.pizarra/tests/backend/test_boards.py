"""The board and member calls: inputs, answers, paging and limits."""
import contextlib
import io
import json
import os
import sqlite3
import sys
from unittest import mock

from helpers import BACKEND, TrickCase, load_module
from test_rules import ANA, BEN, EVE, MIA, BoardCase

sys.path.insert(0, BACKEND)
from core import presence  # noqa: E402
from core.presence import color_of  # noqa: E402


class CreateAndRenameTest(TrickCase):
    def test_create_board(self):
        r = self.call("create_board", "event", payload={"name": "  Planning, ñ  "})
        self.assertTrue(r["ok"], r)
        b = r["board"]
        self.assertRegex(b["id"], r"^[A-Za-z0-9]{16}$")
        self.assertEqual((b["name"], b["role"], b["element_count"]), ("Planning, ñ", "host", 0))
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

    def test_list_boards_names_the_host_version(self):
        # Issue #67: the GUI footer compares it with its own bundle's version.
        with open(os.path.join(BACKEND, "..", "manifest.json"), encoding="utf-8") as f:
            self.assertEqual(self.call("list_boards")["version"], json.load(f)["version"])

    def test_rename_board(self):
        b = self.call("create_board", "event", payload={"name": "Old"})["board"]["id"]
        r = self.call("rename_board", "event", payload={"board_id": b, "name": " New "})
        self.assertEqual(r["board"], {"id": b, "name": "New"})
        self.assertEqual(self.call("list_boards")["boards"][0]["name"], "New")
        self.assertEqual(self.call("rename_board", "event", payload={"board_id": "../x", "name": "N"})["error"],
                         "bad_input")

    def test_set_admin_name(self):
        r = self.call("set_admin_name", "event", payload={"display_name": " Juan "})
        self.assertEqual(r["display_name"], "Juan")
        self.assertEqual(self.call("set_admin_name", "event", payload={"display_name": "x" * 61})["error"],
                         "too_large")
        self.assertEqual(self.call("list_boards")["admin_name"], "Juan")


class MembersTest(BoardCase):
    def members(self, who=None):
        return self.ok(self.call("list_members", params={"board_id": self.board}, **(who or {})))

    def test_list_members(self):
        self.ok(self.call("set_admin_name", "event", payload={"display_name": "Juan"}))
        for who, name in ((MIA, "Mia M."), (ANA, "Ana"), (BEN, "Ben")):
            self.ok(self.call("set_my_name", "event", payload={"display_name": name}, **who))
        r = self.members()
        self.assertEqual(r["me"], "admin")
        self.assertEqual(r["members"][0], {"host": True, "owner": False, "id": None, "display_name": "Juan",
                                           "role": "host", "joined": True,
                                           "color": presence.color_of("admin")})
        for m in r["members"]:
            self.assertIn(m["color"], presence.PALETTE, "every row has the person's colour")
        self.assertEqual([(m["id"], m["display_name"], m["role"], m["owner"], m["host"], m["joined"])
                          for m in r["members"][1:]],
                         [(self.pid("mia@example.com"), "Mia M.", "owner", True, False, True),
                          (self.pid("ana@example.com"), "Ana", "editor", False, False, True),
                          (self.pid("ben@example.com"), "Ben", "viewer", False, False, True)])
        self.assertIsNone(r["group"], "No group")
        for who in ({}, MIA, ANA, BEN):
            self.assertEqual([m.get("email") for m in self.members(who)["members"]],
                             [None, "mia@example.com", "ana@example.com", "ben@example.com"])
        self.assertEqual(self.members(ANA)["me"], self.pid("ana@example.com"))
        self.assertEqual(len(self.members(BEN)["members"]), 4, "a viewer can open the list")

    def test_set_member_checks_inputs(self):
        cases = [({"person_id": "cy@example.com"}, "bad_input"), ({"person_id": ""}, "bad_input"),
                 ({"person_id": 7}, "bad_input"), ({"role": "owner"}, "bad_input"), ({"role": "admin"}, "bad_input"),
                 ({"board_id": "short"}, "bad_input")]
        for change, code in cases:
            payload = {"board_id": self.board, "person_id": self.pid("cy@example.com"), "role": "viewer"}
            payload.update(change)
            with self.subTest(change=change):
                self.assertEqual(self.call("set_member", "event", payload=payload).get("error"), code)

    def test_set_member_adds_and_updates(self):
        cy = self.pid("cy@example.com")
        r = self.ok(self.add("cy@example.com", "viewer"))
        self.assertEqual(r["member"]["id"], cy)
        self.assertEqual(r["member"]["display_name"], "Cy", "the name comes from the People list")
        self.ok(self.add("cy@example.com", "editor"))
        rows = [m for m in self.members()["members"] if m["id"] == cy]
        self.assertEqual([(m["display_name"], m["role"]) for m in rows], [("Cy", "editor")])
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT email FROM members WHERE person_id = ?", (cy,)).fetchone()[0],
                             "cy@example.com", "members.email stays in step for a rollback")

    def test_member_limit(self):
        with self.db() as conn:
            conn.executemany("INSERT INTO members (board_id, email, display_name, role) VALUES (?, ?, '', 'viewer')",
                             [(self.board, "p%d@example.com" % i) for i in range(98)])  # with Ana and Ben: 100
        r = self.add("cy@example.com", "viewer")
        self.assertEqual(r["error"], "limit_reached")
        self.ok(self.add("ana@example.com", "viewer"))  # updating is still fine

    def test_remove_member_drops_the_row_and_the_presence_file(self):
        self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}, **BEN))
        folder = os.path.join(self.data, "presence", self.board)
        os.makedirs(folder)
        path = os.path.join(folder, "user_ben.json")
        open(path, "w").close()
        ben = self.pid("ben@example.com")
        r = self.ok(self.ev("remove_member", {"board_id": self.board, "person_id": ben}, MIA))
        self.assertEqual(r["removed"], ben)
        self.assertFalse(os.path.exists(path))
        r = self.call("get_board", params={"board_id": self.board, "cursor": ""}, **BEN)
        self.assertEqual(r["error"], "not_member")
        self.ok(self.ev("remove_member", {"board_id": self.board, "person_id": ben}))  # no row: nothing changes

    def test_the_owner_manages_members(self):
        self.ok(self.add("cy@example.com", "viewer", who=MIA))
        self.ok(self.ev("remove_member", {"board_id": self.board, "person_id": self.pid("cy@example.com")}, MIA))


class CardMembersTest(BoardCase):
    """list_boards gives each board its Members for the card's Member row (issue #115)."""

    def setUp(self):
        super().setUp()
        for who, name in ((MIA, "Mia"), (ANA, "ana"), (BEN, "Ben"), (EVE, "Eve")):
            self.ok(self.call("set_my_name", "event", payload={"display_name": name}, **who))
        self.add("cy@example.com", "viewer")  # from the Circle, never called
        self.add("eve@example.com", "editor")

    def row(self, who=None):
        boards = self.ok(self.call("list_boards", **(who or {})))["boards"]
        return {b["id"]: b["members"] for b in boards}

    def names(self, who=None, board=None):
        return [m["name"] for m in self.row(who)[board or self.board]]

    def test_owner_first_then_editors_then_viewers_by_name_without_the_caller(self):
        self.assertEqual(self.names(BEN), ["Mia", "ana", "Eve", "Cy"])
        self.assertEqual(self.names(MIA), ["ana", "Eve", "Ben", "Cy"])
        self.assertEqual(self.names(), ["Mia", "ana", "Eve", "Ben", "Cy"], "the admin is never in the list")

    def test_colour_is_the_presence_colour(self):
        colours = {m["name"]: m["color"] for m in self.row()[self.board]}
        # The person's own colour, from their email, as everywhere else.
        self.assertEqual(colours["ana"], color_of("ana@example.com"))
        self.assertEqual(colours["Mia"], color_of("mia@example.com"))
        self.assertEqual(colours["Cy"], color_of("cy@example.com"),
                         "no Pana user yet: the email still gives the colour")
        for m in self.row()[self.board]:
            self.assertEqual(set(m), {"name", "color"}, "no ids or emails on the card")

    def test_group_people_count_with_the_groups_role(self):
        self.join("ben@example.com")
        self.ok(self.ev("set_board_group", {"board_id": self.board, "group_id": self.start_group(),
                                            "group_role": ""}, MIA))
        self.ok(self.ev("remove_member", {"board_id": self.board, "person_id": self.pid("ben@example.com")}, MIA))
        self.assertEqual(self.names(ANA), ["Mia", "Ben", "Eve", "Cy"], "Ben through the Group, as an Editor")
        self.assertEqual(self.names(BEN), ["Mia", "ana", "Eve", "Cy"])

    def test_a_board_shared_with_nobody_has_no_members(self):
        alone = self.ok(self.call("create_board", "event", payload={"name": "Mine"}, **MIA))["board"]["id"]
        self.assertEqual(self.row(MIA)[alone], [])
        self.assertEqual(self.names(None, alone), ["Mia"])

    def test_boards_in_trash_are_not_listed(self):
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertNotIn(self.board, self.row(ANA))


def seed(conn, board, ids, size=10):
    conn.executemany(
        "INSERT INTO elements (board_id, id, type, data, z, version, updated_by, updated_at) "
        "VALUES (?, ?, 'sticky', ?, 'a0', 3, 'admin', 1)",
        [(board, i, json.dumps({"x": 0, "y": 0, "w": 200, "h": 200, "note": "n" * size})) for i in ids])


class GetBoardTest(BoardCase):
    def get(self, cursor="", who=None):
        return self.ok(self.call("get_board", params={"board_id": self.board, "cursor": cursor}, **(who or {})))

    def test_an_empty_board(self):
        r = self.get()
        self.assertEqual((r["board"]["name"], r["role"], r["as_of"], r["elements"], r["next_cursor"]),
                         ("Retro", "host", 0, [], None))
        self.assertEqual(self.get(who=MIA)["role"], "owner")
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
        app = load_module("whiteboard_app_paging", os.path.join(BACKEND, "app.py"))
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

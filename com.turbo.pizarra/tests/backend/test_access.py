"""Who has access to a board (step 17, whiteboard-backend.md, sections 10 and 11):
the Owner, own rows, the board's Group with its Role, the Host and Admins, and
what list_boards, list_members, set_board_group and duplicate_board answer.
Through scripts/run.sh. Every row of the rights table is in test_rules.py."""
import json
import os
import sqlite3

from helpers import TrickCase

MIA = {"role": "guest", "email": "mia@example.com", "caller_id": "user_mia"}   # owns "Retro"
ANA = {"role": "guest", "email": "ana@example.com", "caller_id": "user_ana"}   # in Design
BEN = {"role": "guest", "email": "ben@example.com", "caller_id": "user_ben"}   # in Design
EVE = {"role": "guest", "email": "eve@example.com", "caller_id": "user_eve"}   # in Ops only
ADA = {"role": "guest", "email": "ada@example.com", "caller_id": "user_ada"}   # an Admin


class AccessCase(TrickCase):
    """Mia owns "Retro", in Design, which gets "can edit" (a Group always does). Design: Ana and Ben. Ops: Eve.
    Ada is an Admin. Everyone has visited once."""

    def setUp(self):
        super().setUp()
        for who in (MIA, ANA, BEN, EVE, ADA):
            self.ok(self.call("list_boards", **who))
        self.ok(self.ev("set_admin", {"person_id": self.pid("ada"), "admin": True}))
        self.design = self.ok(self.ev("create_group", {"name": "Design"}))["group"]["id"]
        self.ops = self.ok(self.ev("create_group", {"name": "Ops"}))["group"]["id"]
        self.join(self.design, "ana", "ben")
        self.join(self.ops, "eve")
        self.board = self.ok(self.ev("create_board", {"name": "Retro", "group_id": self.design}, MIA))["board"]["id"]

    def ok(self, reply):
        self.assertTrue(reply.get("ok"), reply)
        return reply

    def ev(self, name, payload, who=None):
        return self.call(name, "event", payload=payload, **(who or {}))

    def sql(self, query, args=()):
        conn = sqlite3.connect(os.path.join(self.data, "whiteboard.db"))
        try:
            with conn:
                return conn.execute(query, args).fetchall()
        finally:
            conn.close()

    def pid(self, name):
        return self.sql("SELECT id FROM people WHERE email = ?", (name + "@example.com",))[0][0]

    def join(self, group_id, *names):
        self.ok(self.ev("add_group_person", {"group_id": group_id, "circle_keys": "[]",
                                             "person_ids": json.dumps([self.pid(n) for n in names])}))

    def role(self, who, board=None):
        """The caller's Role from get_board, or the error code."""
        r = self.call("get_board", params={"board_id": board or self.board, "cursor": ""}, **who)
        return r["role"] if r.get("ok") else r["error"]

    def can_edit(self, who):
        r = self.ev("sync", {"board_id": self.board, "since_version": 0, "changes": "[]", "presence": ""}, who)
        return r.get("ok", False) or r["error"]

    def set_group(self, group_id, group_role="", who=None):
        return self.ev("set_board_group", {"board_id": self.board, "group_id": group_id or "",
                                           "group_role": group_role}, who or MIA)

    def boards(self, who):
        return {b["id"]: b for b in self.ok(self.call("list_boards", **who))["boards"]}


class GroupRoleTest(AccessCase):
    def test_a_group_person_gets_the_groups_role_without_a_row(self):
        self.assertEqual(self.role(ANA), "editor")
        self.assertEqual(self.can_edit(ANA), True)
        self.assertEqual(self.role(EVE), "not_member")
        self.assertEqual(self.sql("SELECT COUNT(*) FROM members")[0][0], 0, "nothing is copied into members")

    def test_a_group_never_gets_can_view(self):
        self.assertEqual(self.set_group(self.design, "viewer")["error"], "bad_input")
        self.assertEqual(self.sql("SELECT group_role FROM boards")[0][0], "editor")
        self.assertEqual((self.role(ANA), self.can_edit(ANA)), ("editor", True))

    def test_leaving_the_group_takes_the_access_on_the_next_call(self):
        self.assertEqual(self.role(ANA), "editor")
        self.ok(self.ev("remove_group_person", {"group_id": self.design, "person_id": self.pid("ana")}))
        self.assertEqual(self.role(ANA), "not_member")
        r = self.call("pull", params={"board_id": self.board, "since_version": "0", "presence": ""}, **ANA)
        self.assertEqual(r["error"], "not_member", "pull too")
        self.assertEqual(self.boards(ANA), {})

    def test_joining_the_group_gives_access_on_the_next_call(self):
        self.join(self.design, "eve")
        self.assertEqual(self.role(EVE), "editor")

    def test_an_own_viewer_row_beats_the_groups_can_edit(self):
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("ben"), "role": "viewer"}, MIA))
        self.assertEqual((self.role(BEN), self.can_edit(BEN)), ("viewer", "role_refused"), "down")
        self.ok(self.ev("remove_member", {"board_id": self.board, "person_id": self.pid("ben")}, MIA))
        self.assertEqual(self.role(BEN), "editor", "removing the own row falls back to the Group (Use Design access)")
        self.ok(self.ev("remove_member", {"board_id": self.board, "person_id": self.pid("ben")}, MIA))
        self.assertEqual(self.role(BEN),
                         "not_member", "removing a Group person alone takes the Group's access away (Camila, 14 Dec 2026)")
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("ben"), "role": "editor"}, MIA))
        self.assertEqual(self.role(BEN), "editor", "adding back clears the removal")
        self.ok(self.set_group(""))
        self.ok(self.ev("remove_member", {"board_id": self.board, "person_id": self.pid("ben")}, MIA))
        self.ok(self.set_group(self.design, "editor"))
        self.assertEqual(self.role(BEN), "editor", "a new Group starts with everyone in it")

    def test_the_owner_always_edits(self):
        self.join(self.design, "mia")
        self.assertEqual((self.role(MIA), self.can_edit(MIA)), ("owner", True))
        self.assertEqual(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("mia"),
                                                "role": "viewer"}, MIA)["error"], "owner_fixed")
        self.assertEqual(self.ev("remove_member", {"board_id": self.board, "person_id": self.pid("mia")})["error"],
                         "owner_fixed")

    def test_a_group_person_may_not_manage_the_board(self):
        self.ok(self.set_group(self.design, "editor"))
        for name, payload in (("rename_board", {"board_id": self.board, "name": "X"}),
                              ("set_board_group", {"board_id": self.board, "group_id": "", "group_role": ""}),
                              ("delete_board", {"board_id": self.board})):
            self.assertEqual(self.ev(name, payload, ANA)["error"], "role_refused", name)

    def test_pana_calls_follow_the_same_role(self):
        r = self.ok(self.call("read_board_text", params={"board_id": self.board}, **ANA))
        self.assertEqual(r["role"], "editor")
        self.assertEqual(self.call("read_board_text", params={"board_id": self.board}, **EVE)["error"], "not_member")


class SetBoardGroupTest(AccessCase):
    def test_another_group_closes_the_board_for_the_old_groups_people(self):
        b = self.ok(self.set_group(self.ops))["board"]
        self.assertEqual((b["group_id"], b["group_name"], b["group_role"]), (self.ops, "Ops", "editor"))
        self.assertEqual((self.role(ANA), self.role(EVE)), ("not_member", "editor"))

    def test_no_group_closes_it(self):
        b = self.ok(self.set_group(""))["board"]
        self.assertEqual((b["group_id"], b["group_name"], b["group_role"]), (None, None, None))
        self.assertEqual(self.role(ANA), "not_member")
        self.assertEqual(self.sql("SELECT group_role FROM boards")[0][0], "editor", "stored even with No group")
        self.assertEqual(self.ok(self.set_group(self.ops))["board"]["group_role"], "editor")

    def test_the_owner_picks_a_group_they_are_not_in(self):
        self.assertEqual(self.sql("SELECT COUNT(*) FROM group_people WHERE person_id = ?", (self.pid("mia"),))[0][0], 0)
        self.ok(self.set_group(self.ops, "editor"))

    def test_the_host_and_an_admin_may_too(self):
        self.ok(self.set_group(self.ops, "", {}))
        self.ok(self.set_group(self.design, "editor", ADA))

    def test_it_answers_a_list_boards_row_and_is_safe_to_repeat(self):
        one = self.ok(self.set_group(self.ops, "editor"))["board"]
        two = self.ok(self.set_group(self.ops, "editor"))["board"]
        self.assertEqual(one, two)
        listed = self.boards(MIA)[self.board]
        self.assertEqual(one, listed)
        self.assertEqual([m["name"] for m in one["members"]], ["Eve"])

    def test_bad_inputs(self):
        self.assertEqual(self.set_group("Z" * 16)["error"], "not_found")
        self.assertEqual(self.set_group("nope")["error"], "bad_input")
        self.assertEqual(self.set_group(self.ops, "owner")["error"], "bad_input")
        self.assertEqual(self.set_group(self.ops, "viewer")["error"], "bad_input")
        self.assertEqual(self.call("set_board_group", "event", payload={"board_id": self.board},
                                   **MIA)["error"], "bad_input")

    def test_a_board_in_trash(self):
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertEqual(self.set_group(self.ops)["error"], "board_in_trash")


class CreateBoardTest(AccessCase):
    def test_no_group_by_default(self):
        for payload in ({"name": "N"}, {"name": "N", "group_id": ""}):
            b = self.ok(self.ev("create_board", payload, ANA))["board"]
            self.assertEqual((b["role"], b["via"], b["group_id"], b["group_name"], b["group_role"], b["members"]),
                             ("owner", "owner", None, None, None, []))
            self.assertEqual(self.role(BEN, b["id"]), "not_member")

    def test_any_group_even_one_the_caller_is_not_in(self):
        b = self.ok(self.ev("create_board", {"name": "N", "group_id": self.ops}, ANA))["board"]
        self.assertEqual((b["group_id"], b["group_name"], b["group_role"]), (self.ops, "Ops", "editor"))
        self.assertEqual(self.role(EVE, b["id"]), "editor")

    def test_unknown_and_bad_group_ids(self):
        self.assertEqual(self.ev("create_board", {"name": "N", "group_id": "Z" * 16}, ANA)["error"], "not_found")
        self.assertEqual(self.ev("create_board", {"name": "N", "group_id": 3}, ANA)["error"], "bad_input")

    def test_an_admin_owns_with_their_own_person_id(self):
        b = self.ok(self.ev("create_board", {"name": "N"}, ADA))["board"]
        self.assertEqual((b["role"], b["via"]), ("admin", "owner"))
        self.assertEqual(self.sql("SELECT owner_id FROM boards WHERE id = ?", (b["id"],))[0][0], self.pid("ada"))


class DuplicateTest(AccessCase):
    def test_a_copy_has_no_group_no_people_and_the_caller_owns_it(self):
        self.ok(self.set_group(self.design, "editor"))
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("eve"), "role": "editor"}, MIA))
        for who, owner, role in ((MIA, "mia", "owner"), (ADA, "ada", "admin"), ({}, None, "host")):
            with self.subTest(who=who.get("email", "host")):
                b = self.ok(self.call("duplicate_board", "event", payload={
                    "board_id": self.board, "name": "Copy", "group_id": self.design}, **who))["board"]
                self.assertEqual((b["role"], b["via"], b["group_id"], b["group_role"], b["members"]),
                                 (role, "owner", None, None, []), "an old tab's group_id is ignored")
                self.assertEqual(self.sql("SELECT owner_id, group_id, group_role FROM boards WHERE id = ?",
                                          (b["id"],)), [(owner and self.pid(owner), None, "editor")])
                self.assertEqual(self.sql("SELECT COUNT(*) FROM members WHERE board_id = ?", (b["id"],))[0][0], 0)
                self.assertEqual(self.role(ANA, b["id"]), "not_member")

    def test_a_group_editor_may_not_duplicate(self):
        self.ok(self.set_group(self.design, "editor"))
        r = self.ev("duplicate_board", {"board_id": self.board, "name": "Copy"}, ANA)
        self.assertEqual(r["error"], "role_refused")


class ListBoardsTest(AccessCase):
    def setUp(self):
        super().setUp()
        self.row_board = self.ok(self.ev("create_board", {"name": "Row"}, EVE))["board"]["id"]
        self.ok(self.ev("set_member", {"board_id": self.row_board, "person_id": self.pid("ana"),
                                       "role": "editor"}, EVE))
        self.host_board = self.ok(self.ev("create_board", {"name": "Host's"}))["board"]["id"]

    def via(self, who):
        return {b["id"]: (b["role"], b["via"]) for b in self.boards(who).values()}

    def test_via_for_each_actor(self):
        self.assertEqual(self.via(MIA), {self.board: ("owner", "owner")})
        self.assertEqual(self.via(ANA), {self.board: ("editor", "group"), self.row_board: ("editor", "row")})
        self.assertEqual(self.via(EVE), {self.row_board: ("owner", "owner")})
        self.assertEqual(self.via(BEN), {self.board: ("editor", "group")})
        self.assertEqual(self.via({}), {self.board: ("host", "all"), self.row_board: ("host", "all"),
                                        self.host_board: ("host", "owner")})
        self.assertEqual(self.via(ADA), {self.board: ("admin", "all"), self.row_board: ("admin", "all"),
                                         self.host_board: ("admin", "all")})
        self.join(self.design, "ada")
        self.assertEqual(self.via(ADA)[self.board], ("admin", "group"))
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("ada"), "role": "viewer"}, MIA))
        self.assertEqual(self.via(ADA)[self.board], ("admin", "row"), "a row comes before the Group")

    def test_top_level_fields(self):
        r = self.ok(self.call("list_boards", **ANA))
        self.assertEqual(set(r), {"ok", "boards", "is_host", "is_admin", "groups", "admin_name", "my_name", "my_id",
                                  "in_trash", "version"})
        self.assertEqual((r["is_host"], r["is_admin"]), (False, False))
        self.assertEqual(r["groups"], [{"id": self.design, "name": "Design"}, {"id": self.ops, "name": "Ops"},
                                       {"id": r["groups"][2]["id"], "name": "Pana team"}],
                         "every Group, also those Ana is not in")
        r = self.ok(self.call("list_boards", **ADA))
        self.assertEqual((r["is_host"], r["is_admin"]), (False, True))
        r = self.ok(self.call("list_boards"))
        self.assertEqual((r["is_host"], r["is_admin"], r["my_id"]), (True, True, None))
        for gone in ("is_host_owner", "is_manager", "manager", "access_requested", "access_requests",
                     "manager_requested", "manager_requests"):
            self.assertNotIn(gone, r)

    def test_card_members_count_group_people_with_the_groups_role(self):
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("ben"), "role": "editor"}, MIA))
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("eve"), "role": "viewer"}, MIA))
        names = [m["name"] for m in self.boards({})[self.board]["members"]]
        self.assertEqual(names, ["Mia", "Ana", "Ben", "Eve"],
                         "Owner, then Editors (Ana through the Group, Ben by his row), then Viewers, each once")
        self.assertEqual([m["name"] for m in self.boards(ANA)[self.board]["members"]], ["Mia", "Ben", "Eve"])

    def test_trash_shows_only_what_the_caller_owns(self):
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertEqual(self.ok(self.call("list_boards", **MIA))["in_trash"], 1)
        self.assertEqual(self.ok(self.call("list_boards", **ANA))["in_trash"], 0, "a Group person never sees Trash")
        self.assertEqual(self.ok(self.call("list_trash", **ANA))["boards"], [])
        self.assertEqual(len(self.ok(self.call("list_trash", **ADA))["boards"]), 1)

    def test_get_thumbnails_follows_the_same_rule(self):
        conn = sqlite3.connect(os.path.join(self.data, "whiteboard.db"))
        with conn:
            for b in (self.board, self.row_board, self.host_board):
                conn.execute("INSERT INTO thumbnails (board_id, image, type, board_version, saved_at) "
                             "VALUES (?, ?, 'image/jpeg', 0, 1)", (b, b"\xff\xd8\xff"))
        conn.close()
        ids = ",".join((self.board, self.row_board, self.host_board))
        got = lambda who: {t["board_id"] for t in self.ok(self.call(  # noqa: E731
            "get_thumbnails", params={"board_ids": ids}, **who))["thumbnails"]}
        self.assertEqual(got(BEN), {self.board})
        self.assertEqual(got(ANA), {self.board, self.row_board})
        self.assertEqual(got(ADA), {self.board, self.row_board, self.host_board})


class WhoHasAccessTest(AccessCase):
    def members(self, who=None):
        return self.ok(self.call("list_members", params={"board_id": self.board}, **(who or {})))

    def test_host_owner_rows_and_the_group(self):
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("eve"), "role": "editor"}, MIA))
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("ben"), "role": "editor"}, MIA))
        r = self.members(ANA)
        self.assertEqual([(m["display_name"], m["role"], m["host"], m["owner"]) for m in r["members"]],
                         [("", "host", True, False), ("Mia", "owner", False, True),
                          ("Ben", "editor", False, False), ("Eve", "editor", False, False)])
        # Upstream's dialog shows the Group's people in their own section
        # (group.people), so own rows only here.
        self.assertEqual(set(r["members"][1]), {"host", "owner", "id", "display_name", "email", "role", "joined",
                                                "via_group", "color"})
        self.assertEqual((r["group"]["id"], r["group"]["name"], r["group"]["role"]), (self.design, "Design", "editor"))
        self.assertEqual([(p["display_name"], p["own_row"]) for p in r["group"]["people"]],
                         [("Ana", False), ("Ben", True)])
        self.assertEqual(set(r["group"]["people"][0]), {"id", "display_name", "email", "joined", "own_row", "color"})
        self.assertEqual(r["me"], self.pid("ana"))
        self.assertIn("@example.com", json.dumps(r), "a person is shown by email")

    def test_no_group_and_a_host_owned_board(self):
        self.ok(self.set_group(""))
        self.assertIsNone(self.members()["group"])
        b = self.ok(self.ev("create_board", {"name": "Host's"}))["board"]["id"]
        r = self.ok(self.call("list_members", params={"board_id": b}))
        self.assertEqual(len(r["members"]), 1)
        self.assertTrue(r["members"][0]["host"] and r["members"][0]["owner"])
        self.assertEqual(r["me"], "admin")

    def test_admins_show_only_with_a_row(self):
        self.assertNotIn("Ada", [m["display_name"] for m in self.members()["members"]])
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("ada"), "role": "viewer"}, MIA))
        self.assertIn("Ada", [m["display_name"] for m in self.members()["members"]])

    def test_removing_a_group_person_drops_their_presence(self):
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("ana"), "role": "editor"}, MIA))
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("eve"), "role": "editor"}, MIA))
        folder = os.path.join(self.data, "presence", self.board)
        os.makedirs(folder)
        for caller in ("user_ana", "user_eve"):
            open(os.path.join(folder, caller + ".json"), "w").close()
        for name in ("ana", "eve"):
            self.ok(self.ev("remove_member", {"board_id": self.board, "person_id": self.pid(name)}, MIA))
        self.assertFalse(os.path.exists(os.path.join(folder, "user_ana.json")), "removing takes Group access too")
        self.assertFalse(os.path.exists(os.path.join(folder, "user_eve.json")))

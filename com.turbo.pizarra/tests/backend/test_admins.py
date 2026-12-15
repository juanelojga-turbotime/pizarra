"""Admins (issue #122, redesigned in step 17; whiteboard-backend.md, section 11):
only the Host marks people on People as Admins; an Admin sees and manages every
board, the hot path included, and nothing more: every Host-only call answers
host_only. Through scripts/run.sh. The Admin column of the rights table is in
test_rules.py."""
from test_access import ADA, ANA, BEN, EVE, MIA, AccessCase

HOST_ONLY = {
    "set_admin": lambda t: {"person_id": t.pid("eve"), "admin": True},
    "add_person": lambda t: {"email": "zed@example.com", "display_name": "Zed"},
    "set_person": lambda t: {"person_id": t.pid("eve"), "display_name": "E", "manager": False},
    "remove_person": lambda t: {"person_id": t.pid("eve")},
    "set_admin_name": lambda t: {"display_name": "Juan"},
    "create_group": lambda t: {"name": "Clients"},
    "rename_group": lambda t: {"group_id": t.design, "name": "Product"},
    "delete_group": lambda t: {"group_id": t.ops},
    "add_group_person": lambda t: {"group_id": t.ops, "person_ids": "[]", "circle_keys": "[]"},
    "remove_group_person": lambda t: {"group_id": t.design, "person_id": t.pid("ana")},
    "housekeeping": lambda t: {},
}


class AdminsTest(AccessCase):
    def mark(self, name, admin, by=None):
        return self.ok(self.ev("set_admin", {"person_id": self.pid(name), "admin": admin}, by))

    def refused(self, reply, error):
        self.assertFalse(reply.get("ok"), reply)
        self.assertEqual(reply["error"], error, reply)

    def test_set_admin_answers_the_person(self):
        person = self.mark("eve", True)["person"]
        self.assertEqual((person["id"], person["admin"]), (self.pid("eve"), True))
        self.assertFalse(self.mark("eve", False)["person"]["admin"])
        self.refused(self.ev("set_admin", {"person_id": "Z" * 16, "admin": True}), "not_found")

    def test_an_admin_or_a_collaborator_gets_host_only_from_every_host_only_call(self):
        for name, payload in HOST_ONLY.items():
            for who in (ADA, MIA):
                with self.subTest(call=name, who=who["email"]):
                    self.refused(self.ev(name, payload(self), who), "host_only")
        for name in ("overview", "read_circle"):
            for who in (ADA, MIA):
                self.refused(self.call(name, **who), "host_only")
        self.assertEqual(self.sql("SELECT admin FROM people WHERE email = 'eve@example.com'"), [(0,)])

    def test_an_admin_cannot_unmark_themself_or_another(self):
        self.ok(self.call("list_boards", role="guest", email="zoe@example.com", caller_id="user_zoe"))
        self.mark("zoe", True)
        self.refused(self.ev("set_admin", {"person_id": self.pid("zoe"), "admin": False}, ADA), "host_only")
        self.refused(self.ev("set_admin", {"person_id": self.pid("ada"), "admin": False}, ADA), "host_only")

    def test_list_people_gives_people_details_to_the_host_only(self):
        host = {p["id"]: p for p in self.ok(self.call("list_people"))["people"]}
        self.assertTrue(host[self.pid("ada")]["admin"])
        self.assertFalse(host[self.pid("mia")]["admin"])
        ada = {p["id"]: p for p in self.ok(self.call("list_people", **ADA))["people"]}
        self.assertNotIn("source", ada[self.pid("mia")], "an Admin does not keep People")
        self.assertEqual(ada[self.pid("mia")]["email"], "mia@example.com", "a person is their email (14 Dec 2026)")

    def test_an_admin_sees_and_manages_every_board_and_all_of_trash(self):
        eve = self.ok(self.ev("create_board", {"name": "Eve's"}, EVE))["board"]["id"]
        boards = self.boards(ADA)
        self.assertEqual({b["role"] for b in boards.values()}, {"admin"})
        self.assertLessEqual({self.board, eve}, set(boards))
        self.assertEqual(self.role(ADA, eve), "admin")
        self.ok(self.ev("rename_board", {"board_id": eve, "name": "Renamed"}, ADA))
        self.ok(self.ev("set_member", {"board_id": eve, "person_id": self.pid("ben"), "role": "viewer"}, ADA))
        self.ok(self.ev("delete_board", {"board_id": eve}, EVE))
        self.assertIn(eve, [b["id"] for b in self.ok(self.call("list_trash", **ADA))["boards"]])
        self.ok(self.ev("restore_board", {"board_id": eve}, ADA))

    def test_an_admin_owns_the_boards_they_create_and_their_copies(self):
        b = self.ok(self.ev("create_board", {"name": "Ada's", "group_id": self.ops}, ADA))["board"]["id"]
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.board, "name": "Copy"}, ADA))["board"]["id"]
        self.assertEqual(self.sql("SELECT owner_id FROM boards WHERE id IN (?, ?)", (b, copy)),
                         [(self.pid("ada"),), (self.pid("ada"),)])
        vias = {x["id"]: x["via"] for x in self.boards(ADA).values()}
        self.assertEqual((vias[b], vias[copy], vias[self.board]), ("owner", "owner", "all"))

    def test_the_hot_path_knows_an_admin_by_their_own_name(self):
        pull = {"board_id": self.board, "since_version": "0", "presence": ""}
        self.assertEqual(self.ok(self.call("pull", params=pull, **ADA))["role"], "admin")
        self.ok(self.ev("sync", {"board_id": self.board, "since_version": 0, "changes": "[]", "presence": ""}, ADA))
        seen = self.ok(self.call("pull", params=pull, **ANA))
        self.assertEqual({p["caller"]: p["name"] for p in seen["presence"]}["user_ada"], "Ada")

    def test_unmarking_takes_effect_on_the_next_call_pull_and_sync_included(self):
        own = self.ok(self.ev("create_board", {"name": "Ada's"}, ADA))["board"]["id"]
        self.ok(self.ev("set_member", {"board_id": self.board, "person_id": self.pid("ada"), "role": "viewer"}, MIA))
        eve = self.ok(self.ev("create_board", {"name": "Eve's"}, EVE))["board"]["id"]
        self.mark("ada", False)
        self.refused(self.call("pull", params={"board_id": eve, "since_version": "0", "presence": ""}, **ADA),
                     "not_member")
        self.refused(self.ev("sync", {"board_id": eve, "since_version": 0, "changes": "[]", "presence": ""}, ADA),
                     "not_member")
        self.assertEqual({b: r["role"] for b, r in self.boards(ADA).items()}, {own: "owner", self.board: "viewer"},
                         "she keeps her own boards and rows")
        self.assertFalse(self.ok(self.call("list_boards", **ADA))["is_admin"])

    def test_list_people_says_how_many_boards_each_person_owns_for_the_host_only(self):
        b = self.ok(self.ev("create_board", {"name": "Ada's"}, ADA))["board"]["id"]
        self.ok(self.ev("create_board", {"name": "Ada's 2"}, ADA))
        self.ok(self.ev("delete_board", {"board_id": b}, ADA))
        owned = {p["id"]: p["owned"] for p in self.ok(self.call("list_people"))["people"]}
        self.assertEqual(owned[self.pid("eve")], 0)
        self.assertEqual(owned[self.pid("ada")], 2, "Trash included")
        for who in (ADA, MIA):
            self.assertTrue(all("owned" not in p for p in self.ok(self.call("list_people", **who))["people"]))
        self.assertEqual(self.ok(self.ev("remove_person", {"person_id": self.pid("ada")}))["boards"], 2,
                         "the same number remove_person answers")

    def test_the_host_removes_an_admin(self):
        b = self.ok(self.ev("create_board", {"name": "Ada's"}, ADA))["board"]["id"]
        self.assertEqual(self.ok(self.ev("remove_person", {"person_id": self.pid("ada")}))["boards"], 1)
        self.assertEqual(self.sql("SELECT owner_id FROM boards WHERE id = ?", (b,)), [(None,)])
        r = self.ok(self.call("list_boards", **ADA))
        self.assertEqual((r["boards"], r["is_admin"]), ([], False), "back as a Collaborator with no access")


class BenIsUntouchedTest(AccessCase):
    def test_a_collaborator_is_no_admin(self):
        r = self.ok(self.call("list_boards", **BEN))
        self.assertEqual((r["is_host"], r["is_admin"]), (False, False))

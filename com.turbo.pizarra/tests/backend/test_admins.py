"""Several admins (issue #122; whiteboard-backend.md, section 11): the Host owner
marks people on the People list as admins, and any admin has every admin right,
the hot path included. Through scripts/run.sh."""
from test_access import ADMIN, BEN, CY, ED, MIA, AccessCase
from test_rules import MinimumRoleTest

ZOE = {"role": "guest", "email": "zoe@example.com", "caller_id": "user_zoe"}


class MarkedAdminRoleTest(MinimumRoleTest):
    """The whole minimum-role table again, with a guest marked admin in the
    admin's column: every row the Host owner passes, she passes."""
    ADMIN = ZOE

    def setUp(self):
        super().setUp()
        self.ok(self.call("list_boards", **ZOE))
        self.ok(self.ev("set_admin", {"person_id": self.pid("zoe@example.com"), "admin": True}))


class AdminsTest(AccessCase):
    """Cy, in no Group and on no board, is marked admin by the Host owner."""

    def setUp(self):
        super().setUp()
        self.mark(CY, True)

    def mark(self, who, admin, by=ADMIN):
        return self.ok(self.ev("set_admin", {"person_id": self.pid(who), "admin": admin}, by))

    def refused(self, reply, error):
        self.assertFalse(reply.get("ok"), reply)
        self.assertEqual(reply["error"], error, reply)

    def test_set_admin_answers_the_person(self):
        person = self.mark(ED, True)["person"]
        self.assertEqual(person["id"], self.pid(ED))
        self.assertTrue(person["admin"])
        self.assertFalse(self.mark(ED, False)["person"]["admin"])
        self.refused(self.ev("set_admin", {"person_id": "Z" * 16, "admin": True}), "not_found")

    def test_list_people_says_who_is_an_admin(self):
        people = {p["id"]: p for p in self.ok(self.q("list_people"))["people"]}
        self.assertTrue(people[self.pid(CY)]["admin"])
        self.assertFalse(people[self.pid(MIA)]["admin"])
        # Cy sees the full list, emails included, as the Host owner does.
        mine = {p["id"]: p for p in self.ok(self.q("list_people", who=CY))["people"]}
        self.assertEqual(mine[self.pid(MIA)]["email"], "mia@example.com")

    def test_list_boards_tells_an_admin_from_the_host_owner(self):
        host = self.ok(self.q("list_boards"))
        self.assertTrue(host["is_admin"])
        self.assertTrue(host["is_host_owner"])
        self.assertIsNone(host["my_id"])
        cy = self.ok(self.q("list_boards", who=CY))
        self.assertTrue(cy["is_admin"])
        self.assertFalse(cy["is_host_owner"])
        self.assertEqual(cy["my_id"], self.pid(CY))

    def test_a_marked_admin_sees_every_board_and_all_of_trash(self):
        boards = self.boards(CY)
        for board_id in (self.plan, self.other, self.ops_plan):
            self.assertEqual(boards[board_id]["role"], "admin")
            self.assertEqual(self.role_on(board_id, CY), "admin")
        self.ok(self.ev("delete_board", {"board_id": self.ops_plan}, BEN))
        trash = [b["id"] for b in self.ok(self.q("list_trash", who=CY))["boards"]]
        self.assertIn(self.ops_plan, trash)
        self.ok(self.ev("restore_board", {"board_id": self.ops_plan}, CY))

    def test_a_marked_admin_owns_the_boards_they_create(self):
        board = self.ok(self.ev("create_board", {"name": "Cy's", "group_id": self.ops}, CY))["board"]
        self.assertEqual(self.owner_of(board["id"]), self.pid(CY))
        self.assertEqual(self.group_of(board["id"]), self.ops)
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.plan, "name": "Copy"}, CY))["board"]
        self.assertEqual(self.owner_of(copy["id"]), self.pid(CY))
        # The Host owner's boards still have no owner row.
        self.assertIsNone(self.owner_of(self.other))

    def test_a_marked_admin_manages_every_group(self):
        groups = self.ok(self.q("list_groups", who=CY))["groups"]
        every = {g["id"] for g in self.ok(self.q("list_groups"))["groups"]}
        self.assertEqual({g["id"] for g in groups}, every)
        self.assertLessEqual({self.design, self.ops}, every)
        self.assertTrue(all(g["manager"] for g in groups))
        new = self.ok(self.ev("create_group", {"name": "Clients"}, CY))["group"]["id"]
        self.ok(self.ev("add_group_person", {"group_id": new, "person_ids": '["%s"]' % self.pid(ED)}, CY))
        self.ok(self.ev("set_group_manager", {"group_id": new, "person_id": self.pid(ED), "manager": True}, CY))
        # Only an admin takes another Group manager out.
        self.ok(self.ev("remove_group_person", {"group_id": self.design, "person_id": self.pid(MIA)}, CY))

    def test_a_marked_admin_runs_the_host_calls(self):
        self.ok(self.ev("set_admin_name", {"display_name": "Juan"}, CY))
        self.ok(self.ev("housekeeping", {}, CY))
        self.ok(self.q("overview", who=CY))

    def test_any_admin_marks_unmarks_and_removes_another(self):
        self.mark(ED, True, by=CY)
        self.mark(CY, False, by=ED)
        self.refused(self.ev("create_group", {"name": "Nope"}, CY), "admin_only")
        self.mark(CY, True, by=ED)
        self.ok(self.ev("remove_person", {"person_id": self.pid(ED)}, CY))
        self.assertEqual(self.sql("SELECT COUNT(*) FROM people WHERE email = 'ed@example.com'")[0][0], 0)

    def test_an_admin_can_unmark_themself(self):
        self.mark(CY, False, by=CY)
        self.refused(self.ev("set_admin", {"person_id": self.pid(CY), "admin": True}, CY), "admin_only")

    def test_only_an_admin_marks_admins(self):
        for who in (MIA, ED):
            self.refused(self.ev("set_admin", {"person_id": self.pid(ED), "admin": True}, who), "admin_only")

    def test_the_hot_path_knows_a_marked_admin_by_their_own_name(self):
        r = self.ok(self.q("pull", {"board_id": self.ops_plan, "since_version": "0", "presence": ""}, CY))
        self.assertEqual(r["role"], "admin")
        self.ok(self.ev("sync", {"board_id": self.ops_plan, "since_version": 0, "changes": "[]",
                                 "presence": ""}, CY))
        seen = self.ok(self.q("pull", {"board_id": self.ops_plan, "since_version": "0", "presence": ""}, BEN))
        names = {p["caller"]: p["name"] for p in seen["presence"]}
        self.assertEqual(names["user_cy"], "Cy")

    def test_unmarking_takes_effect_on_the_next_call(self):
        self.mark(CY, False)
        self.refused(self.q("pull", {"board_id": self.ops_plan, "since_version": "0", "presence": ""}, CY),
                     "not_member")
        self.assertNotIn(self.ops_plan, self.boards(CY))
        self.refused(self.q("overview", who=CY), "admin_only")

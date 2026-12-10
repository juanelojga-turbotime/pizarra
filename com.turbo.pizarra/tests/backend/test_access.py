"""Groups 3/6, the access rules (issue #76; whiteboard-backend.md, sections 10 and
11): Group managers get the role group_manager on every board of their Group,
Group members create boards in it, any member can be handed a board, and
`people.manager` is read by nothing. Through scripts/run.sh.

AccessTableTest is the proposal's "Who can do what" table, one test per row, as
the admin, a Group manager, a Group member, and the board's owner, editor and
viewer. Two more people check every row is closed to them: a guest outside the
Group and the manager of another Group. The table's last row, sharing Whiteboard
with a person's Pana, happens in Pana's share panel and has no call.
"""
import json
import os
import sqlite3

from helpers import TrickCase
from synchelp import create, sticky

ADMIN = {}
MIA = {"role": "guest", "email": "mia@example.com", "caller_id": "user_mia"}     # manages Design
ANA = {"role": "guest", "email": "ana@example.com", "caller_id": "user_ana"}     # in Design, not on the board
OLGA = {"role": "guest", "email": "olga@example.com", "caller_id": "user_olga"}  # in Design, owns "Plan"
ED = {"role": "guest", "email": "ed@example.com", "caller_id": "user_ed"}        # editor of "Plan", no Group
VI = {"role": "guest", "email": "vi@example.com", "caller_id": "user_vi"}        # viewer of "Plan", no Group
EVE = {"role": "guest", "email": "eve@example.com", "caller_id": "user_eve"}     # no Group, on no board
BEN = {"role": "guest", "email": "ben@example.com", "caller_id": "user_ben"}     # manages Ops
CY = {"role": "guest", "email": "cy@example.com", "caller_id": "user_cy"}        # a spare person to add

COLUMNS = (("admin", ADMIN), ("group manager", MIA), ("group member", ANA),
           ("owner", OLGA), ("editor", ED), ("viewer", VI))
OUTSIDERS = (("guest outside the Group", EVE), ("manager of another Group", BEN))


def who_name(who):
    return who.get("email", "admin")


class AccessCase(TrickCase):
    """Design: Mia (manager), Ana and Olga. Ops: Ben (manager). Olga owns "Plan"
    in Design, with Ed as editor and Vi as viewer; the admin owns "Other" in
    Design, with no members; Ben owns "Ops plan" in Ops. Ed, Vi, Eve and Cy are
    in no Group."""

    def setUp(self):
        super().setUp()
        for who in (MIA, ANA, OLGA, ED, VI, EVE, BEN, CY):
            self.ok(self.call("list_boards", **who))
        self.design = self.ok(self.ev("create_group", {"name": "Design"}))["group"]["id"]
        self.ops = self.ok(self.ev("create_group", {"name": "Ops"}))["group"]["id"]
        self.join(self.design, MIA, ANA, OLGA)
        self.join(self.ops, BEN)
        self.make_manager(self.design, MIA)
        self.make_manager(self.ops, BEN)
        self.plan = self.ok(self.ev("create_board", {"name": "Plan", "group_id": self.design}, OLGA))["board"]["id"]
        self.member(self.plan, ED, "editor", OLGA)
        self.member(self.plan, VI, "viewer", OLGA)
        self.other = self.ok(self.ev("create_board", {"name": "Other", "group_id": self.design}))["board"]["id"]
        self.ops_plan = self.ok(self.ev("create_board", {"name": "Ops plan", "group_id": self.ops}, BEN))["board"]["id"]

    # ---- helpers ----

    def ok(self, reply):
        self.assertTrue(reply.get("ok"), reply)
        return reply

    def ev(self, name, payload, who=None):
        return self.call(name, "event", payload=payload, **(who or {}))

    def q(self, name, params=None, who=None):
        return self.call(name, params=params, **(who or {}))

    def sql(self, query, args=()):
        conn = sqlite3.connect(os.path.join(self.data, "whiteboard.db"), isolation_level=None)
        try:
            return conn.execute(query, args).fetchall()
        finally:
            conn.close()

    def pid(self, who):
        return self.sql("SELECT id FROM people WHERE caller_id = ?", (who["caller_id"],))[0][0]

    def join(self, group_id, *people):
        self.ok(self.ev("add_group_person", {"group_id": group_id,
                                             "person_ids": json.dumps([self.pid(w) for w in people])}))

    def make_manager(self, group_id, who):
        self.ok(self.ev("set_group_manager", {"group_id": group_id, "person_id": self.pid(who), "manager": True}))

    def member(self, board_id, who, role, by=None):
        return self.ok(self.ev("set_member", {"board_id": board_id, "person_id": self.pid(who), "role": role}, by))

    def boards(self, who):
        return {b["id"]: b for b in self.ok(self.q("list_boards", who=who))["boards"]}

    def role_on(self, board_id, who):
        r = self.q("get_board", {"board_id": board_id, "cursor": ""}, who)
        return r["role"] if r.get("ok") else r["error"]

    def owner_of(self, board_id):
        return self.sql("SELECT owner_id FROM boards WHERE id = ?", (board_id,))[0][0]

    def group_of(self, board_id):
        return self.sql("SELECT group_id FROM boards WHERE id = ?", (board_id,))[0][0]


class AccessTableTest(AccessCase):
    """One test per row of the proposal's "Who can do what" table."""

    def check_row(self, can, expected, outsiders=False):
        """`can(who)` answers True (allowed) or False (refused) for one person;
        `expected` is the row of the table, by column."""
        for (column, who), want in zip(COLUMNS, expected):
            with self.subTest(column=column):
                self.assertEqual(can(who), want, column)
        if outsiders:
            for column, who in OUTSIDERS:
                with self.subTest(column=column):
                    self.assertFalse(can(who), column)

    def allowed(self, reply, refused=("not_member", "role_refused", "not_in_group", "not_manager",
                                      "admin_only")):
        """True for ok, False for a refusal; anything else fails the test."""
        if reply.get("ok"):
            return True
        self.assertIn(reply.get("error"), refused, reply)
        return False

    def test_see_every_board_on_the_host(self):
        # "Ops plan" is in another Group, and none of the six is on it.
        self.check_row(lambda who: self.ops_plan in self.boards(who),
                       (True, False, False, False, False, False))

    def test_see_every_board_in_the_group(self):
        # "Other" is in Design, and only the admin is on it.
        self.check_row(lambda who: self.other in self.boards(who),
                       (True, True, False, False, False, False), outsiders=True)
        self.assertEqual(self.boards(MIA)[self.other]["role"], "group_manager")
        self.assertEqual((self.boards(MIA)[self.other]["group_id"], self.boards(MIA)[self.other]["group_name"]),
                         (self.design, "Design"))

    def test_create_a_board_in_the_group(self):
        def can(who):
            return self.allowed(self.ev("create_board", {"name": "New", "group_id": self.design}, who))
        self.check_row(can, (True, True, True, True, False, False), outsiders=True)

    def test_see_the_board_live(self):
        def can(who):
            return self.allowed(self.q("pull", {"board_id": self.plan, "since_version": "0", "presence": ""}, who))
        self.check_row(can, (True, True, False, True, True, True), outsiders=True)

    def test_add_edit_move_and_delete_content(self):
        def can(who):
            changes = json.dumps([create(sticky())])
            r = self.ev("sync", {"board_id": self.plan, "since_version": 0, "changes": changes,
                                 "presence": ""}, who)
            return self.allowed(r)
        self.check_row(can, (True, True, False, True, True, False), outsiders=True)

    def test_add_and_remove_members_and_change_roles(self):
        def can(who):
            cy = self.pid(CY)
            added = self.allowed(self.ev("set_member", {"board_id": self.plan, "person_id": cy, "role": "viewer"}, who))
            if added:
                self.ok(self.ev("set_member", {"board_id": self.plan, "person_id": cy, "role": "editor"}, who))
                self.ok(self.ev("remove_member", {"board_id": self.plan, "person_id": cy}, who))
            else:
                self.assertFalse(self.allowed(self.ev("remove_member", {"board_id": self.plan,
                                                                        "person_id": self.pid(VI)}, who)))
            return added
        self.check_row(can, (True, True, False, True, False, False), outsiders=True)

    def test_rename_duplicate_delete_and_restore_the_board(self):
        def can(who):
            results = [
                self.allowed(self.ev("rename_board", {"board_id": self.plan, "name": "Plan"}, who)),
                self.allowed(self.ev("duplicate_board", {"board_id": self.plan, "name": "Copy",
                                                         "group_id": ""}, who)),
            ]
            deleted = self.allowed(self.ev("delete_board", {"board_id": self.plan}, who))
            if not deleted:
                self.ok(self.ev("delete_board", {"board_id": self.plan}))
            results += [deleted, self.allowed(self.ev("restore_board", {"board_id": self.plan}, who),
                                              ("not_member", "role_refused"))]
            self.sql("UPDATE boards SET deleted_at = NULL WHERE id = ?", (self.plan,))
            self.assertEqual(len(set(results)), 1, "all four go together: %s" % results)
            return results[0]
        self.check_row(can, (True, True, False, True, False, False), outsiders=True)

    def test_hand_the_board_to_another_member(self):
        olga = self.pid(OLGA)

        def can(who):
            target = self.pid(VI)  # a viewer in no Group: any member can receive it
            handed = self.allowed(self.ev("set_owner", {"board_id": self.plan, "person_id": target}, who))
            if handed:
                self.assertEqual(self.owner_of(self.plan), target)
                self.assertEqual(self.group_of(self.plan), self.design, "the board stays in its Group")
                self.ok(self.ev("set_owner", {"board_id": self.plan, "person_id": olga}))
                self.ok(self.ev("set_member", {"board_id": self.plan, "person_id": target, "role": "viewer"}))
            return handed
        self.check_row(can, (True, True, False, True, False, False), outsiders=True)

    def test_keep_the_people_list_create_groups_and_pick_group_managers(self):
        def can(who):
            name = "G %s" % who_name(who)
            results = [
                self.allowed(self.ev("add_person", {"email": "zed@example.com", "display_name": "Zed"}, who)),
                self.allowed(self.ev("create_group", {"name": name}, who)),
                self.allowed(self.ev("set_group_manager", {"group_id": self.design, "person_id": self.pid(ANA),
                                                           "manager": False}, who)),
            ]
            self.assertEqual(len(set(results)), 1, "all three go together: %s" % results)
            return results[0]
        self.check_row(can, (True, False, False, False, False, False), outsiders=True)


class GroupManagerRoleTest(AccessCase):
    def test_a_group_manager_gets_the_role_on_every_board_of_their_group_only(self):
        self.assertEqual(self.role_on(self.plan, MIA), "group_manager")
        self.assertEqual(self.role_on(self.other, MIA), "group_manager")
        self.assertEqual(self.role_on(self.ops_plan, MIA), "not_member")
        self.assertEqual(self.role_on(self.plan, BEN), "not_member")

    def test_being_added_never_takes_a_group_managers_rights_away(self):
        self.member(self.plan, MIA, "viewer", OLGA)
        self.assertEqual(self.role_on(self.plan, MIA), "group_manager")
        self.assertEqual(self.boards(MIA)[self.plan]["role"], "group_manager")

    def test_an_owner_who_manages_the_group_is_the_owner(self):
        board = self.ok(self.ev("create_board", {"name": "Mine", "group_id": self.design}, MIA))["board"]
        self.assertEqual(board["role"], "owner")
        self.assertEqual(self.boards(MIA)[board["id"]]["role"], "owner")

    def test_unmarking_a_manager_takes_the_role_away_at_once(self):
        self.ok(self.ev("set_group_manager", {"group_id": self.design, "person_id": self.pid(MIA), "manager": False}))
        self.assertEqual(self.role_on(self.plan, MIA), "not_member")
        self.assertNotIn(self.plan, self.boards(MIA))

    def test_a_missing_board_is_not_member_for_a_group_manager(self):
        self.assertEqual(self.role_on("Z" * 16, MIA), "not_member")

    def test_a_group_manager_may_end_any_round(self):
        self.ok(self.ev("start_vote", {"board_id": self.plan, "prompt": "Which?", "votes_each": 3,
                                       "minutes": 0}, ED))
        r = self.ok(self.ev("end_vote", {"board_id": self.plan}, MIA))
        self.assertTrue(r["vote"]["ended"])

    def test_pana_calls_follow_the_same_role(self):
        # read_board_text and server-side placement (a create with no x and y).
        self.assertEqual(self.ok(self.q("read_board_text", {"board_id": self.plan}, MIA))["role"], "group_manager")
        self.assertEqual(self.q("read_board_text", {"board_id": self.plan}, ANA)["error"], "not_member")
        placed = {"op": "create", "el": {"type": "sticky", "text": {"s": "From chat", "marks": []}}, "via": "pana"}
        r = self.ok(self.ev("sync", {"board_id": self.plan, "since_version": 0, "changes": json.dumps([placed]),
                                     "presence": ""}, MIA))
        self.assertEqual(r.get("refused", []), [])
        self.assertEqual(self.ev("sync", {"board_id": self.plan, "since_version": 0,
                                          "changes": json.dumps([placed]), "presence": ""}, ANA)["error"],
                         "not_member")

    def test_trash_shows_a_group_managers_group_and_they_restore_it(self):
        self.ok(self.ev("delete_board", {"board_id": self.plan}, OLGA))
        self.ok(self.ev("delete_board", {"board_id": self.ops_plan}, BEN))
        self.assertEqual([b["id"] for b in self.ok(self.q("list_trash", who=MIA))["boards"]], [self.plan])
        self.assertEqual(self.ok(self.q("list_boards", who=MIA))["in_trash"], 1)
        self.assertEqual(self.ok(self.q("list_trash", who=ANA))["boards"], [])
        self.assertEqual(self.ok(self.q("list_boards", who=ANA))["in_trash"], 0)
        self.assertEqual(self.ok(self.ev("restore_board", {"board_id": self.plan}, MIA))["board"]["role"],
                         "group_manager")
        self.assertEqual(self.ev("restore_board", {"board_id": self.ops_plan}, MIA)["error"], "not_member")


class ListBoardsTest(AccessCase):
    def test_each_board_carries_its_group(self):
        b = self.boards(OLGA)[self.plan]
        self.assertEqual((b["role"], b["group_id"], b["group_name"]), ("owner", self.design, "Design"))
        b = self.boards(ED)[self.plan]
        self.assertEqual((b["role"], b["group_name"]), ("editor", "Design"))
        self.assertEqual(set(self.boards(ADMIN)), {self.plan, self.other, self.ops_plan})

    def test_groups_and_the_old_fields(self):
        r = self.ok(self.q("list_boards", who=MIA))
        self.assertEqual(r["groups"], [{"id": self.design, "name": "Design", "manager": True}])
        self.assertEqual((r["is_admin"], r["is_manager"]), (False, True))
        r = self.ok(self.q("list_boards", who=ANA))
        self.assertEqual(r["groups"], [{"id": self.design, "name": "Design", "manager": False}])
        self.assertTrue(r["is_manager"], "is_manager, kept one Release: in a Group, so may create boards")
        r = self.ok(self.q("list_boards", who=ED))
        self.assertEqual((r["groups"], r["is_manager"]), ([], False))
        names = [g["name"] for g in self.ok(self.q("list_boards"))["groups"]]
        self.assertEqual(names, ["Design", "Ops", "Pana team"])
        self.assertTrue(all(g["manager"] for g in self.ok(self.q("list_boards"))["groups"]))

    def test_access_requests_count_for_the_admin_and_group_managers(self):
        self.ok(self.ev("request_access", {"note": "Client X"}, EVE))
        self.assertFalse(self.ok(self.ev("request_access", {"note": ""}, ANA))["requested"], "Ana is in a Group")
        for who, want in ((ADMIN, 1), (MIA, 1), (BEN, 1), (ANA, 0), (OLGA, 0), (EVE, 0)):
            with self.subTest(who=who_name(who)):
                r = self.ok(self.q("list_boards", who=who))
                self.assertEqual((r["access_requests"], r["manager_requests"]), (want, want))
        r = self.ok(self.q("list_boards", who=EVE))
        self.assertEqual((r["access_requested"], r["manager_requested"]), (True, True))
        self.join(self.ops, EVE)
        self.assertFalse(self.ok(self.q("list_boards", who=EVE))["access_requested"])
        self.assertEqual(self.ok(self.q("list_boards"))["access_requests"], 0)


    def test_my_id_is_the_callers_person_id(self):
        self.assertEqual(self.ok(self.q("list_boards", who=MIA))["my_id"], self.pid(MIA))
        self.assertEqual(self.ok(self.q("list_boards", who=EVE))["my_id"], self.pid(EVE))
        self.assertIsNone(self.ok(self.q("list_boards"))["my_id"])


class MembersPanelTest(AccessCase):
    """list_members' fixed rows for the board's Group managers (issue #78)."""

    def members(self, board_id, who=None):
        return self.ok(self.q("list_members", {"board_id": board_id}, who))["members"]

    def test_group_managers_come_after_the_admin_as_fixed_rows(self):
        rows = self.members(self.plan, ED)
        self.assertTrue(rows[0]["admin"])
        mia = rows[1]
        self.assertEqual((mia["id"], mia["group_manager"], mia["group_name"], mia["role"], mia["member"]),
                         (self.pid(MIA), True, "Design", "group_manager", False))
        self.assertIsNone(mia["member_role"])
        self.assertTrue(rows[2]["owner"])
        self.assertEqual([r["role"] for r in rows[3:]], ["editor", "viewer"])
        self.assertNotIn(self.pid(BEN), [r["id"] for r in rows], "another Group's manager is not shown")

    def test_a_group_manager_who_is_also_a_member_shows_once(self):
        self.member(self.plan, MIA, "viewer", OLGA)
        rows = self.members(self.plan)
        mine = [r for r in rows if r["id"] == self.pid(MIA)]
        self.assertEqual(len(mine), 1)
        self.assertEqual((mine[0]["group_manager"], mine[0]["member"], mine[0]["member_role"]),
                         (True, True, "viewer"))
        # So "Make owner" can hand them the board.
        self.ok(self.ev("set_owner", {"board_id": self.plan, "person_id": self.pid(MIA)}, OLGA))

    def test_an_owner_who_manages_the_group_is_the_owner_row(self):
        mine = self.ok(self.ev("create_board", {"name": "Mia's", "group_id": self.design}, MIA))["board"]["id"]
        rows = self.members(mine)
        self.assertEqual([(r.get("group_manager", False), r["owner"]) for r in rows], [(False, False), (False, True)])

    def test_a_board_whose_group_has_no_manager(self):
        self.assertEqual(len(self.members(self.ops_plan)), 2, "the admin and Ben, the owner")
        self.ok(self.ev("set_group_manager", {"group_id": self.design, "person_id": self.pid(MIA), "manager": False}))
        self.assertFalse(any(r.get("group_manager") for r in self.members(self.plan)))


class CreateBoardTest(AccessCase):
    def test_one_group_needs_no_group_id(self):
        board = self.ok(self.ev("create_board", {"name": "N", "group_id": ""}, ANA))["board"]
        self.assertEqual((board["group_id"], board["group_name"], board["role"]), (self.design, "Design", "owner"))
        # A GUI or Pana still on 0.13.x sends no group_id at all.
        board = self.ok(self.ev("create_board", {"name": "N"}, ANA))["board"]
        self.assertEqual(board["group_id"], self.design)

    def test_several_groups_pick_by_group_id(self):
        self.join(self.ops, ANA)
        # Until the GUI's picker (issue #78), an empty group_id is the first of the caller's Groups by name.
        board = self.ok(self.ev("create_board", {"name": "N", "group_id": ""}, ANA))["board"]
        self.assertEqual((board["group_id"], board["group_name"]), (self.design, "Design"))
        board = self.ok(self.ev("create_board", {"name": "N", "group_id": self.ops}, ANA))["board"]
        self.assertEqual((board["group_id"], board["group_name"]), (self.ops, "Ops"))
        self.assertEqual(self.group_of(board["id"]), self.ops)

    def test_a_group_the_caller_is_not_in_is_refused(self):
        self.assertEqual(self.ev("create_board", {"name": "N", "group_id": self.ops}, ANA)["error"], "not_in_group")
        self.assertEqual(self.ev("create_board", {"name": "N", "group_id": "Z" * 16}, ANA)["error"], "not_in_group",
                         "a guest learns nothing about other Groups")
        self.assertEqual(self.ev("create_board", {"name": "N", "group_id": ""}, EVE)["error"], "not_in_group")
        self.assertEqual(self.ev("create_board", {"name": "N", "group_id": "short"}, ANA)["error"], "bad_input")

    def test_the_admin_creates_in_any_group(self):
        board = self.ok(self.ev("create_board", {"name": "N", "group_id": self.ops}))["board"]
        self.assertEqual((board["group_id"], board["role"]), (self.ops, "admin"))
        self.assertEqual(self.ev("create_board", {"name": "N", "group_id": "Z" * 16})["error"], "not_found")
        board = self.ok(self.ev("create_board", {"name": "N", "group_id": ""}))["board"]
        self.assertEqual(board["group_name"], "Design", "an empty group_id: the first Group by name")

    def test_the_old_manager_mark_gives_nothing(self):
        # A person 0.13.x made a manager, left out of every Group (issue #76: nothing reads people.manager).
        self.sql("UPDATE people SET manager = 1 WHERE caller_id = 'user_eve'")
        self.assertEqual(self.ev("create_board", {"name": "N", "group_id": ""}, EVE)["error"], "not_in_group")
        self.assertEqual(self.q("list_people", who=EVE)["error"], "not_manager")
        r = self.ok(self.q("list_boards", who=EVE))
        self.assertEqual((r["is_manager"], r["groups"]), (False, []))
        self.assertTrue(self.ok(self.ev("request_access", {"note": ""}, EVE))["requested"])


class AdminWithNoGroupTest(TrickCase):
    def test_the_admin_on_a_host_with_no_group_makes_the_starting_group(self):
        start = self.call("list_groups")["groups"][0]["id"]
        self.assertTrue(self.call("delete_group", "event", payload={"group_id": start})["ok"])
        r = self.call("create_board", "event", payload={"name": "First", "group_id": ""})
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["board"]["group_name"], "Pana team")


class DuplicateTest(AccessCase):
    def test_a_copy_stays_in_the_originals_group(self):
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.plan, "name": "C", "group_id": ""}, OLGA))["board"]
        self.assertEqual((copy["group_id"], copy["role"]), (self.design, "owner"))
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.plan, "name": "C", "group_id": ""}, MIA))["board"]
        self.assertEqual((copy["group_id"], copy["role"]), (self.design, "owner"))
        self.assertEqual(self.owner_of(copy["id"]), self.pid(MIA))

    def test_a_copy_into_another_group(self):
        self.assertEqual(self.ev("duplicate_board", {"board_id": self.plan, "name": "C", "group_id": self.ops},
                                 OLGA)["error"], "not_in_group")
        self.join(self.ops, OLGA)
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.plan, "name": "C", "group_id": self.ops},
                               OLGA))["board"]
        self.assertEqual(copy["group_id"], self.ops)
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.plan, "name": "C", "group_id": self.ops}))["board"]
        self.assertEqual((copy["group_id"], copy["role"]), (self.ops, "admin"))

    def test_an_owner_who_left_the_original_group_copies_into_their_one_group(self):
        # Handed a Design board while in Ops only: the copy goes to Ops, as create_board would.
        self.member(self.plan, BEN, "editor", OLGA)
        self.ok(self.ev("set_owner", {"board_id": self.plan, "person_id": self.pid(BEN)}, OLGA))
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.plan, "name": "C", "group_id": ""}, BEN))["board"]
        self.assertEqual(copy["group_id"], self.ops)


class LeavingTest(AccessCase):
    def test_an_owner_taken_out_of_the_group_leaves_the_board_to_the_admin(self):
        self.ok(self.ev("remove_group_person", {"group_id": self.design, "person_id": self.pid(OLGA)}, MIA))
        self.assertIsNone(self.owner_of(self.plan))
        self.assertEqual(self.group_of(self.plan), self.design, "the board stays in its Group")
        self.assertEqual(self.role_on(self.plan, OLGA), "editor", "her members row stays")
        self.assertEqual(self.role_on(self.plan, MIA), "group_manager")
        # The admin hands it on.
        self.ok(self.ev("set_owner", {"board_id": self.plan, "person_id": self.pid(ED)}))
        self.assertEqual(self.role_on(self.plan, ED), "owner")

    def test_an_owner_taken_off_the_people_list_leaves_the_board_to_the_admin(self):
        self.ok(self.ev("remove_person", {"person_id": self.pid(OLGA)}))
        rows = self.sql("SELECT owner_id, group_id FROM boards WHERE id = ?", (self.plan,))
        self.assertEqual(rows, [(None, self.design)])
        self.assertEqual(self.sql("SELECT COUNT(*) FROM group_people WHERE person_id NOT IN "
                                  "(SELECT id FROM people)"), [(0,)])
        self.assertEqual(self.role_on(self.plan, MIA), "group_manager")


class ListPeopleTest(AccessCase):
    def test_who_may_list_people(self):
        for who, want in ((ADMIN, True), (MIA, True), (BEN, True), (OLGA, True), (ANA, False), (ED, False),
                          (EVE, False)):
            with self.subTest(who=who_name(who)):
                r = self.q("list_people", who=who)
                self.assertEqual(r.get("ok", False), want, r)
                if not want:
                    self.assertEqual(r["error"], "not_manager")

    def test_what_each_one_sees(self):
        self.ok(self.ev("request_access", {"note": "Ops team"}, EVE))
        eve = self.pid(EVE)
        admin = {p["id"]: p for p in self.ok(self.q("list_people"))["people"]}
        self.assertEqual(admin[eve]["groups"], [])
        self.assertEqual(admin[self.pid(MIA)]["groups"], [{"id": self.design, "manager": True}])
        self.assertIsNotNone(admin[eve]["access_requested_at"])
        self.assertEqual(admin[eve]["manager_requested_at"], admin[eve]["access_requested_at"])
        mia = {p["id"]: p for p in self.ok(self.q("list_people", who=MIA))["people"]}
        self.assertEqual(set(mia[eve]), {"id", "display_name", "joined", "color", "access_requested_at", "access_note"})
        self.assertIsNotNone(mia[eve]["access_requested_at"])
        self.assertEqual(mia[eve]["access_note"], "Ops team")
        olga = {p["id"]: p for p in self.ok(self.q("list_people", who=OLGA))["people"]}
        self.assertEqual(set(olga[eve]), {"id", "display_name", "joined", "color"})
        self.assertNotIn("@", json.dumps(mia) + json.dumps(olga))



class DismissAccessRequestTest(AccessCase):
    """The admin and every Group manager may dismiss an access request: they could
    answer the same request by adding the person to a Group (issue #81)."""

    def asking(self, who):
        return self.ok(self.q("list_boards", who=who))["access_requests"]

    def test_a_group_manager_dismisses(self):
        for manager in (MIA, BEN):
            with self.subTest(who=who_name(manager)):
                self.ok(self.ev("request_access", {"note": "hi"}, EVE))
                self.assertEqual(self.asking(manager), 1)
                r = self.ok(self.ev("dismiss_access_request", {"person_id": self.pid(EVE)}, manager))["person"]
                self.assertEqual(set(r), {"id", "display_name", "joined", "color", "access_requested_at", "access_note"},
                                 "no email for a Group manager")
                self.assertEqual((r["access_requested_at"], r["access_note"]), (None, ""))
                self.assertEqual((self.asking(manager), self.asking(ADMIN)), (0, 0))
                self.assertFalse(self.ok(self.q("list_boards", who=EVE))["access_requested"])

    def test_people_who_manage_no_group_cannot_dismiss(self):
        self.ok(self.ev("request_access", {"note": ""}, EVE))
        for who in (ANA, OLGA, ED, EVE):
            with self.subTest(who=who_name(who)):
                self.assertEqual(self.ev("dismiss_access_request", {"person_id": self.pid(EVE)}, who)["error"],
                                 "not_manager")
        self.assertEqual(self.asking(ADMIN), 1)

    def test_a_group_manager_answers_by_adding_to_their_group(self):
        self.ok(self.ev("request_access", {"note": ""}, EVE))
        self.ok(self.ev("add_group_person", {"group_id": self.ops, "person_ids": json.dumps([self.pid(EVE)])}, BEN))
        self.assertEqual((self.asking(ADMIN), self.asking(MIA)), (0, 0))
        r = self.ok(self.q("list_boards", who=EVE))
        self.assertEqual((r["access_requested"], [g["name"] for g in r["groups"]]), (False, ["Ops"]))
        self.assertFalse(self.ok(self.ev("request_access", {"note": ""}, EVE))["requested"],
                         "a Group member cannot ask to become a Group manager here")

"""Groups: the calls that keep them, and who may make each one (issue #75,
whiteboard-backend.md, section 10), through scripts/run.sh."""
import json
import os
import sqlite3
import sys

from helpers import BACKEND, TrickCase

sys.path.insert(0, BACKEND)
from core import limits  # noqa: E402
from core.groups import START_GROUP as START  # noqa: E402

MIA = {"role": "guest", "email": "mia@example.com", "caller_id": "user_mia"}   # manages Design
ANA = {"role": "guest", "email": "ana@example.com", "caller_id": "user_ana"}   # in Design
BEN = {"role": "guest", "email": "ben@example.com", "caller_id": "user_ben"}   # manages Ops only
EVE = {"role": "guest", "email": "eve@example.com", "caller_id": "user_eve"}   # in no Group
NOBODY = "Z" * 16
BOARD = "B000000000000001"


class GroupCase(TrickCase):
    """Design: Mia (manager) and Ana. Ops: Ben (manager). Eve is in no Group.
    Everyone has visited once, so they are in the People list."""

    def setUp(self):
        super().setUp()
        for who in (MIA, ANA, BEN, EVE):
            self.ok(self.call("list_boards", **who))
        self.design = self.ok(self.ev("create_group", {"name": "Design"}))["group"]["id"]
        self.ops = self.ok(self.ev("create_group", {"name": "Ops"}))["group"]["id"]
        self.ok(self.add(self.design, ["mia", "ana"]))
        self.ok(self.add(self.ops, ["ben"]))
        self.ok(self.manager(self.design, "mia", True))
        self.ok(self.manager(self.ops, "ben", True))

    # ---- helpers ----

    def ok(self, reply):
        self.assertTrue(reply.get("ok"), reply)
        return reply

    def refused(self, reply, code):
        self.assertFalse(reply.get("ok"), reply)
        self.assertEqual(reply["error"], code, reply)

    def ev(self, name, payload, who=None):
        return self.call(name, "event", payload=payload, **(who or {}))

    def add(self, group_id, names, who=None):
        ids = [self.pid(n) if len(n) != 16 else n for n in names]
        return self.ev("add_group_person", {"group_id": group_id, "person_ids": json.dumps(ids)}, who)

    def remove(self, group_id, name, who=None):
        return self.ev("remove_group_person", {"group_id": group_id, "person_id": self.pid(name)}, who)

    def manager(self, group_id, name, on, who=None):
        return self.ev("set_group_manager", {"group_id": group_id, "person_id": self.pid(name),
                                             "manager": on}, who)

    def db(self):
        conn = sqlite3.connect(os.path.join(self.data, "whiteboard.db"), isolation_level=None)
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def sql(self, query, args=()):
        conn = self.db()
        try:
            return conn.execute(query, args).fetchall()
        finally:
            conn.close()

    def pid(self, name):
        rows = self.sql("SELECT id FROM people WHERE email = ?", (name + "@example.com",))
        return rows[0][0] if rows else NOBODY

    def in_group(self, group_id):
        """{person_id: manager} straight from the database."""
        return {p: bool(m) for p, m in self.sql(
            "SELECT person_id, manager FROM group_people WHERE group_id = ?", (group_id,))}

    def groups(self, who=None):
        return {g["name"]: g for g in self.ok(self.call("list_groups", **(who or {})))["groups"]}

    def board_in(self, group_id, deleted=False, owner=None):
        self.sql("INSERT INTO boards (id, name, created_at, group_id, deleted_at, owner_id) "
                 "VALUES (?, 'Retro', 1, ?, ?, ?)", (BOARD, group_id, 5 if deleted else None, owner))


class StartingGroupTest(TrickCase):
    def test_a_fresh_install_has_the_starting_group_and_nothing_in_it(self):
        r = self.call("list_groups")
        self.assertTrue(r["ok"], r)
        self.assertEqual([(g["name"], g["count"], g["boards"], g["people"], g["manager"]) for g in r["groups"]],
                         [(START, 0, 0, [], True)])


class ListGroupsTest(GroupCase):
    def test_the_admin_sees_every_group_with_its_people(self):
        g = self.groups()
        self.assertEqual(sorted(g), ["Design", "Ops", START])
        self.assertEqual(g["Design"]["people"], [
            {"id": self.pid("mia"), "display_name": "Mia", "manager": True, "joined": True},
            {"id": self.pid("ana"), "display_name": "Ana", "manager": False, "joined": True}])
        self.assertEqual(g["Design"]["managers"], [{"id": self.pid("mia"), "display_name": "Mia"}])
        self.assertEqual((g["Design"]["count"], g["Design"]["manager"]), (2, True))

    def test_a_manager_sees_their_group_with_its_people(self):
        g = self.groups(MIA)
        self.assertEqual(list(g), ["Design"])
        self.assertTrue(g["Design"]["manager"])
        self.assertEqual(len(g["Design"]["people"]), 2)

    def test_a_member_sees_their_group_and_its_managers_but_not_its_people(self):
        g = self.groups(ANA)
        self.assertEqual(list(g), ["Design"])
        self.assertFalse(g["Design"]["manager"])
        self.assertNotIn("people", g["Design"])
        self.assertEqual((g["Design"]["count"], g["Design"]["managers"]),
                         (2, [{"id": self.pid("mia"), "display_name": "Mia"}]))

    def test_a_person_in_no_group_sees_none(self):
        self.assertEqual(self.groups(EVE), {})

    def test_no_group_call_returns_an_email(self):
        self.assertNotIn("@", json.dumps(self.groups(MIA)))
        self.assertNotIn("@", json.dumps(self.add(self.design, ["eve"], MIA)))

    def test_boards_counts_live_boards_only(self):
        self.board_in(self.design, deleted=True)
        self.assertEqual(self.groups()["Design"]["boards"], 0)


class CreateGroupTest(GroupCase):
    def test_the_admin_creates_an_empty_group(self):
        g = self.ok(self.ev("create_group", {"name": "  Client X  "}))["group"]
        self.assertEqual((g["name"], g["people"], g["count"], g["managers"]), ("Client X", [], 0, []))
        self.assertEqual(len(g["id"]), 16)

    def test_a_group_manager_cannot_create_a_group(self):
        self.refused(self.ev("create_group", {"name": "Mine"}, MIA), "admin_only")

    def test_a_guest_cannot_create_a_group(self):
        self.refused(self.ev("create_group", {"name": "Mine"}, EVE), "admin_only")

    def test_a_name_in_use_is_refused_whatever_the_case(self):
        self.refused(self.ev("create_group", {"name": "design"}), "name_taken")

    def test_bad_names(self):
        self.refused(self.ev("create_group", {"name": "   "}), "bad_input")
        self.refused(self.ev("create_group", {"name": 5}), "bad_input")
        self.refused(self.ev("create_group", {"name": "x" * (limits.MAX_GROUP_NAME + 1)}), "too_large")

    def test_the_host_has_at_most_max_groups(self):
        have = self.sql("SELECT COUNT(*) FROM groups")[0][0]
        for i in range(limits.MAX_GROUPS - have):
            self.sql("INSERT INTO groups (id, name, created_at) VALUES (?, ?, 1)", ("G%015d" % i, "Group %d" % i))
        self.refused(self.ev("create_group", {"name": "One more"}), "limit_reached")


class RenameGroupTest(GroupCase):
    def test_the_admin_renames(self):
        g = self.ok(self.ev("rename_group", {"group_id": self.design, "name": "Product"}))["group"]
        self.assertEqual(g["name"], "Product")
        self.assertIn("Product", self.groups())

    def test_a_group_can_change_the_case_of_its_own_name(self):
        self.ok(self.ev("rename_group", {"group_id": self.design, "name": "DESIGN"}))

    def test_another_groups_name_is_refused(self):
        self.refused(self.ev("rename_group", {"group_id": self.design, "name": "ops"}), "name_taken")

    def test_a_group_manager_cannot_rename(self):
        self.refused(self.ev("rename_group", {"group_id": self.design, "name": "Mine"}, MIA), "admin_only")

    def test_unknown_and_bad_ids(self):
        self.refused(self.ev("rename_group", {"group_id": NOBODY, "name": "X"}), "not_found")
        self.refused(self.ev("rename_group", {"group_id": "short", "name": "X"}), "bad_input")


class DeleteGroupTest(GroupCase):
    def test_the_admin_deletes_a_group_and_its_people_rows(self):
        self.assertEqual(self.ok(self.ev("delete_group", {"group_id": self.design}))["deleted"], self.design)
        self.assertNotIn("Design", self.groups())
        self.assertEqual(self.in_group(self.design), {})
        self.assertEqual(self.groups(ANA), {})

    def test_a_group_with_a_live_board_is_refused(self):
        self.board_in(self.design)
        self.refused(self.ev("delete_group", {"group_id": self.design}), "group_not_empty")
        self.assertIn("Design", self.groups())

    def test_a_group_with_a_board_in_trash_is_refused(self):
        self.board_in(self.design, deleted=True)
        self.refused(self.ev("delete_group", {"group_id": self.design}), "group_not_empty")

    def test_a_group_manager_cannot_delete(self):
        self.refused(self.ev("delete_group", {"group_id": self.design}, MIA), "admin_only")

    def test_unknown_group(self):
        self.refused(self.ev("delete_group", {"group_id": NOBODY}), "not_found")


class SetGroupManagerTest(GroupCase):
    def test_the_admin_marks_and_unmarks(self):
        ana = self.pid("ana")
        self.ok(self.manager(self.design, "ana", True))
        self.assertTrue(self.in_group(self.design)[ana])
        g = self.ok(self.manager(self.design, "ana", False))["group"]
        self.assertFalse(self.in_group(self.design)[ana])  # still in the Group
        self.assertIn({"id": ana, "display_name": "Ana", "manager": False, "joined": True}, g["people"])

    def test_a_group_manager_cannot_pick_managers(self):
        self.refused(self.manager(self.design, "ana", True, MIA), "admin_only")

    def test_a_guest_cannot_pick_managers(self):
        self.refused(self.manager(self.design, "ana", True, EVE), "admin_only")

    def test_the_person_must_be_in_the_group(self):
        self.refused(self.manager(self.design, "eve", True), "not_in_group")
        self.refused(self.manager(self.design, "nobody", True), "not_in_group")

    def test_bad_inputs(self):
        self.refused(self.ev("set_group_manager", {"group_id": self.design, "person_id": self.pid("ana"),
                                                   "manager": "yes"}), "bad_input")
        self.refused(self.manager(NOBODY, "ana", True), "not_found")


class AddGroupPersonTest(GroupCase):
    def test_the_admin_adds_members(self):
        self.sql("INSERT INTO people (id, email, display_name, manager, source, added_at) "
                 "VALUES ('PCY0000000000000', 'cy@example.com', 'Cy', 0, 'circle', 1)")
        g = self.ok(self.add(self.design, ["eve", "PCY0000000000000"]))["group"]
        self.assertEqual(self.in_group(self.design)[self.pid("eve")], False)
        self.assertEqual(g["count"], 4)
        self.assertIn({"id": "PCY0000000000000", "display_name": "Cy", "manager": False, "joined": False},
                      g["people"])

    def test_a_group_manager_adds_a_member(self):
        g = self.ok(self.add(self.design, ["eve"], MIA))["group"]
        self.assertTrue(g["manager"])
        self.assertIn(self.pid("eve"), self.in_group(self.design))

    def test_a_group_member_cannot_add_people(self):
        self.refused(self.add(self.design, ["eve"], ANA), "not_manager")

    def test_a_manager_of_another_group_cannot_add_people(self):
        self.refused(self.add(self.design, ["eve"], BEN), "not_manager")

    def test_a_person_in_no_group_cannot_add_people(self):
        self.refused(self.add(self.design, ["eve"], EVE), "not_manager")

    def test_a_guest_learns_nothing_about_a_group_that_does_not_exist(self):
        self.refused(self.add(NOBODY, ["eve"], EVE), "not_manager")
        self.refused(self.add(NOBODY, ["eve"]), "not_found")

    def test_only_people_on_the_people_list_and_then_nobody_is_added(self):
        self.refused(self.add(self.design, ["eve", NOBODY], MIA), "not_in_people")
        self.assertNotIn(self.pid("eve"), self.in_group(self.design))

    def test_adding_someone_already_in_changes_nothing(self):
        self.ok(self.add(self.design, ["mia", "mia"]))
        self.assertEqual(self.in_group(self.design)[self.pid("mia")], True)  # still a manager

    def test_adding_answers_an_access_request(self):
        self.sql("UPDATE people SET access_requested_at = 5, access_note = 'Design team' WHERE id = ?",
                 (self.pid("eve"),))
        self.ok(self.add(self.design, ["eve"], MIA))
        self.assertEqual(self.sql("SELECT access_requested_at, access_note FROM people WHERE id = ?",
                                  (self.pid("eve"),)), [(None, None)])

    def test_bad_person_ids(self):
        for raw in ('[]', '"x"', 'not json', '["short"]'):
            self.refused(self.ev("add_group_person", {"group_id": self.design, "person_ids": raw}), "bad_input")
        self.refused(self.ev("add_group_person", {"group_id": self.design, "person_ids": [self.pid("eve")]}),
                     "bad_input")  # a list, not a string holding one

    def test_repeated_ids_do_not_count_toward_the_limit(self):
        ids = [self.pid("eve")] * (limits.MAX_GROUP_PEOPLE + 1)
        self.ok(self.ev("add_group_person", {"group_id": self.design, "person_ids": json.dumps(ids)}))
        self.assertIn(self.pid("eve"), self.in_group(self.design))

    def test_more_than_max_group_people_different_ids_is_too_large(self):
        ids = ["P%015d" % i for i in range(limits.MAX_GROUP_PEOPLE + 1)]
        self.refused(self.ev("add_group_person", {"group_id": self.design, "person_ids": json.dumps(ids)}),
                     "too_large")

    def test_a_group_has_at_most_max_group_people(self):
        for i in range(limits.MAX_GROUP_PEOPLE - 2):
            person = "P%015d" % i
            self.sql("INSERT INTO people (id, email, display_name, manager, source, added_at) "
                     "VALUES (?, ?, 'P', 0, 'circle', 1)", (person, "p%d@example.com" % i))
            self.sql("INSERT INTO group_people (group_id, person_id, manager, added_at) VALUES (?, ?, 0, 1)",
                     (self.design, person))
        self.refused(self.add(self.design, ["eve"]), "limit_reached")
        self.assertNotIn(self.pid("eve"), self.in_group(self.design))


class RemoveGroupPersonTest(GroupCase):
    def test_a_group_manager_removes_a_member(self):
        self.ok(self.remove(self.design, "ana", MIA))
        self.assertNotIn(self.pid("ana"), self.in_group(self.design))
        self.assertEqual(self.groups(ANA), {})

    def test_a_group_manager_takes_themself_out(self):
        self.ok(self.remove(self.design, "mia", MIA))
        self.assertNotIn(self.pid("mia"), self.in_group(self.design))
        self.refused(self.add(self.design, ["eve"], MIA), "not_manager")

    def test_a_group_manager_cannot_take_out_another_manager(self):
        self.ok(self.add(self.design, ["ben"]))
        self.ok(self.manager(self.design, "ben", True))
        self.refused(self.remove(self.design, "ben", MIA), "admin_only")
        self.assertTrue(self.in_group(self.design)[self.pid("ben")])

    def test_the_admin_takes_out_a_manager(self):
        self.ok(self.remove(self.design, "mia"))
        self.assertNotIn(self.pid("mia"), self.in_group(self.design))

    def test_a_group_member_cannot_remove_people(self):
        self.refused(self.remove(self.design, "mia", ANA), "not_manager")

    def test_a_manager_of_another_group_cannot_remove_people(self):
        self.refused(self.remove(self.design, "ana", BEN), "not_manager")

    def test_someone_not_in_the_group(self):
        self.refused(self.remove(self.design, "eve", MIA), "not_in_group")

    def test_unknown_group(self):
        self.refused(self.remove(NOBODY, "ana"), "not_found")

    def test_their_boards_in_the_group_go_to_the_admin_and_stay_in_it(self):
        ana = self.pid("ana")
        self.board_in(self.design, owner=ana)
        self.sql("INSERT INTO members (board_id, email, display_name, role, person_id) "
                 "VALUES (?, 'ana@example.com', '', 'editor', ?)", (BOARD, ana))
        self.sql("INSERT INTO boards (id, name, created_at, group_id, owner_id) "
                 "VALUES ('B000000000000002', 'Elsewhere', 1, ?, ?)", (self.ops, ana))
        self.ok(self.remove(self.design, "ana", MIA))
        self.assertEqual(self.sql("SELECT id, owner_id, group_id FROM boards ORDER BY id"),
                         [(BOARD, None, self.design), ("B000000000000002", ana, self.ops)])
        self.assertEqual(self.sql("SELECT person_id, role FROM members"), [(ana, "editor")])


class NewBoardsTest(GroupCase):
    """Every new board is in a Group. Who may create where is in test_access."""

    def test_a_new_board_can_go_to_the_renamed_starting_group(self):
        start = self.sql("SELECT id FROM groups WHERE name = ?", (START,))[0][0]
        self.ok(self.ev("rename_group", {"group_id": start, "name": "Studio"}))
        board = self.ok(self.ev("create_board", {"name": "Plan", "group_id": start}))["board"]
        self.assertEqual((board["group_id"], board["group_name"]), (start, "Studio"))
        self.assertEqual(self.sql("SELECT group_id FROM boards WHERE id = ?", (board["id"],)), [(start,)])

    def test_a_copy_stays_in_the_originals_group(self):
        self.board_in(self.design)
        copy = self.ok(self.ev("duplicate_board", {"board_id": BOARD, "name": "Copy"}))["board"]["id"]
        self.assertEqual(self.sql("SELECT group_id FROM boards WHERE id = ?", (copy,)), [(self.design,)])


class PeopleListTest(GroupCase):
    def test_removing_a_person_takes_them_out_of_every_group(self):
        self.ok(self.ev("remove_person", {"person_id": self.pid("mia")}))
        self.assertEqual(list(self.in_group(self.design)), [self.pid("ana")])


class RepairTest(GroupCase):
    """install.sh puts boards with no Group (made by 0.13.x after a rollback)
    into the starting Group, made again if it was deleted."""

    def test_boards_with_no_group_go_to_the_starting_group(self):
        self.board_in(None)
        self.run_install()
        start = self.sql("SELECT id FROM groups WHERE name = ?", (START,))[0][0]
        self.assertEqual(self.sql("SELECT group_id FROM boards"), [(start,)])

    def test_the_starting_group_is_made_again_when_it_was_deleted(self):
        start = self.sql("SELECT id FROM groups WHERE name = ?", (START,))[0][0]
        self.ok(self.ev("delete_group", {"group_id": start}))
        self.board_in(None)
        self.run_install()
        rows = self.sql("SELECT g.name FROM boards b JOIN groups g ON g.id = b.group_id")
        self.assertEqual(rows, [(START,)])

    def test_a_renamed_starting_group_still_takes_the_boards(self):
        start = self.sql("SELECT id FROM groups WHERE name = ?", (START,))[0][0]
        self.ok(self.ev("rename_group", {"group_id": start, "name": "Studio"}))
        self.board_in(None)
        self.run_install()
        self.assertEqual(self.sql("SELECT group_id FROM boards"), [(start,)])
        self.assertNotIn(START, self.groups())

    def test_nothing_to_fix_changes_nothing(self):
        before = self.sql("SELECT id, name FROM groups ORDER BY id")
        self.run_install()
        self.assertEqual(self.sql("SELECT id, name FROM groups ORDER BY id"), before)

"""Groups: the calls that keep them, the Host only (step 17, whiteboard-backend.md,
section 10), through scripts/run.sh. What a Group gives on a board is in
test_access.py."""
import json
import os
import sqlite3
import sys

from helpers import BACKEND, TrickCase
from test_handlers import CircleServer

sys.path.insert(0, BACKEND)
from core import limits  # noqa: E402

MIA = {"role": "guest", "email": "mia@example.com", "caller_id": "user_mia"}   # in Design
ANA = {"role": "guest", "email": "ana@example.com", "caller_id": "user_ana"}   # in Design
BEN = {"role": "guest", "email": "ben@example.com", "caller_id": "user_ben"}   # in Ops
EVE = {"role": "guest", "email": "eve@example.com", "caller_id": "user_eve"}   # in no Group
ADA = {"role": "guest", "email": "ada@example.com", "caller_id": "user_ada"}   # an Admin
NOBODY = "Z" * 16


class GroupCase(TrickCase):
    """Design: Mia and Ana. Ops: Ben. Eve is in no Group; Ada is an Admin.
    Everyone has visited once, so they are in People."""

    def setUp(self):
        super().setUp()
        for who in (MIA, ANA, BEN, EVE, ADA):
            self.ok(self.call("list_boards", **who))
        self.ok(self.ev("set_admin", {"person_id": self.pid("ada"), "admin": True}))
        self.design = self.ok(self.ev("create_group", {"name": "Design"}))["group"]["id"]
        self.ops = self.ok(self.ev("create_group", {"name": "Ops"}))["group"]["id"]
        self.ok(self.add(self.design, ["mia", "ana"]))
        self.ok(self.add(self.ops, ["ben"]))

    # ---- helpers ----

    def ok(self, reply):
        self.assertTrue(reply.get("ok"), reply)
        return reply

    def refused(self, reply, code):
        self.assertFalse(reply.get("ok"), reply)
        self.assertEqual(reply["error"], code, reply)

    def ev(self, name, payload, who=None, **kw):
        return self.call(name, "event", payload=payload, **kw, **(who or {}))

    def add(self, group_id, names, who=None, keys=(), env=None):
        ids = [self.pid(n) if len(n) != 16 else n for n in names]
        return self.ev("add_group_person", {"group_id": group_id, "person_ids": json.dumps(ids),
                                            "circle_keys": json.dumps(list(keys))}, who, extra_env=env)

    def remove(self, group_id, name, who=None):
        return self.ev("remove_group_person", {"group_id": group_id, "person_id": self.pid(name)}, who)

    def sql(self, query, args=()):
        conn = sqlite3.connect(os.path.join(self.data, "whiteboard.db"))
        try:
            return conn.execute(query, args).fetchall()
        finally:
            conn.close()

    def pid(self, name):
        rows = self.sql("SELECT id FROM people WHERE email = ?", (name + "@example.com",))
        return rows[0][0] if rows else NOBODY

    def in_group(self, group_id):
        return {p for (p,) in self.sql("SELECT person_id FROM group_people WHERE group_id = ?", (group_id,))}

    def board(self, name="B", who=None, group_id=""):
        return self.ok(self.ev("create_board", {"name": name, "group_id": group_id}, who))["board"]["id"]


class ListGroupsTest(GroupCase):
    def test_anyone_sees_every_group_with_its_people(self):
        for who in ({}, ADA, MIA, EVE):
            with self.subTest(who=who.get("email", "host")):
                groups = self.ok(self.call("list_groups", **who))["groups"]
                self.assertEqual([g["name"] for g in groups], ["Design", "Ops", "Pana team"])
                design = groups[0]
                self.assertEqual(set(design), {"id", "name", "count", "boards", "people"})
                self.assertEqual(design["count"], 2)
                self.assertEqual([p["display_name"] for p in design["people"]], ["Ana", "Mia"])
                self.assertEqual(set(design["people"][0]), {"id", "display_name", "joined", "color"})

    def test_no_group_call_returns_an_email(self):
        self.assertNotIn("@example.com", json.dumps(self.call("list_groups", **EVE)))

    def test_boards_counts_trash_too(self):
        self.board("Live", MIA, self.design)
        gone = self.board("Gone", MIA, self.design)
        self.ok(self.ev("delete_board", {"board_id": gone}, MIA))
        design = self.ok(self.call("list_groups"))["groups"][0]
        self.assertEqual(design["boards"], 2, "the number delete_group would answer")


class CreateGroupTest(GroupCase):
    def test_the_host_creates_an_empty_group(self):
        g = self.ok(self.ev("create_group", {"name": "  Client X  "}))["group"]
        self.assertEqual((g["name"], g["count"], g["boards"], g["people"]), ("Client X", 0, 0, []))

    def test_an_admin_or_a_collaborator_gets_host_only(self):
        for who in (ADA, MIA, EVE):
            self.refused(self.ev("create_group", {"name": "X"}, who), "host_only")

    def test_a_name_in_use_is_refused_whatever_the_case(self):
        self.refused(self.ev("create_group", {"name": "dESIGN"}), "name_taken")

    def test_bad_names(self):
        self.refused(self.ev("create_group", {"name": "   "}), "bad_input")
        self.refused(self.ev("create_group", {"name": "x" * (limits.MAX_GROUP_NAME + 1)}), "too_large")
        self.ok(self.ev("create_group", {"name": "x" * limits.MAX_GROUP_NAME}))

    def test_the_host_has_at_most_max_groups(self):
        self.assertEqual(limits.MAX_GROUPS, 50)
        for i in range(limits.MAX_GROUPS - 3):  # Pana team, Design and Ops are already there
            self.ok(self.ev("create_group", {"name": "G%d" % i}))
        self.refused(self.ev("create_group", {"name": "One more"}), "limit_reached")


class RenameGroupTest(GroupCase):
    def test_the_host_renames(self):
        g = self.ok(self.ev("rename_group", {"group_id": self.design, "name": "Product"}))["group"]
        self.assertEqual((g["id"], g["name"], g["count"]), (self.design, "Product", 2))

    def test_a_group_can_change_the_case_of_its_own_name(self):
        self.assertEqual(self.ok(self.ev("rename_group", {"group_id": self.design, "name": "DESIGN"}))
                         ["group"]["name"], "DESIGN")

    def test_another_groups_name_is_refused(self):
        self.refused(self.ev("rename_group", {"group_id": self.design, "name": "ops"}), "name_taken")

    def test_an_admin_gets_host_only(self):
        self.refused(self.ev("rename_group", {"group_id": self.design, "name": "X"}, ADA), "host_only")

    def test_unknown_and_bad_ids(self):
        self.refused(self.ev("rename_group", {"group_id": NOBODY, "name": "X"}), "not_found")
        self.refused(self.ev("rename_group", {"group_id": "nope", "name": "X"}), "bad_input")


class DeleteGroupTest(GroupCase):
    def test_a_group_is_deleted_at_any_time_and_its_boards_get_no_group(self):
        live = self.board("Live", MIA, self.design)
        gone = self.board("Gone", MIA, self.design)
        self.ok(self.ev("set_board_group", {"board_id": live, "group_id": self.design, "group_role": "editor"}, MIA))
        self.ok(self.ev("delete_board", {"board_id": gone}, MIA))
        other = self.board("Other", BEN, self.ops)
        r = self.ok(self.ev("delete_group", {"group_id": self.design}))
        self.assertEqual((r["deleted"], r["boards"]), (self.design, 2))
        self.assertEqual(self.sql("SELECT id, group_id, group_role, owner_id FROM boards ORDER BY name"), [
            (gone, None, "viewer", self.pid("mia")), (live, None, "editor", self.pid("mia")),
            (other, self.ops, "viewer", self.pid("ben"))],
            "Trash included; the Group Role and the Owner are left as they were")
        self.assertEqual(self.in_group(self.design), set())
        self.assertEqual([g["name"] for g in self.ok(self.call("list_groups"))["groups"]], ["Ops", "Pana team"])
        self.assertEqual(self.sql("SELECT COUNT(*) FROM people")[0][0], 5, "its people stay in People")

    def test_an_empty_group(self):
        self.assertEqual(self.ok(self.ev("delete_group", {"group_id": self.ops}))["boards"], 0)

    def test_an_admin_gets_host_only(self):
        self.refused(self.ev("delete_group", {"group_id": self.design}, ADA), "host_only")

    def test_unknown_group(self):
        self.refused(self.ev("delete_group", {"group_id": NOBODY}), "not_found")


class AddGroupPersonTest(GroupCase):
    def test_the_host_adds_people(self):
        g = self.ok(self.add(self.ops, ["eve", "ana"]))["group"]
        self.assertEqual(g["count"], 3)
        self.assertEqual(self.in_group(self.ops), {self.pid("ben"), self.pid("eve"), self.pid("ana")})

    def test_an_admin_or_a_collaborator_gets_host_only(self):
        for who in (ADA, MIA, EVE):
            self.refused(self.add(self.design, ["eve"], who), "host_only")
        self.assertNotIn(self.pid("eve"), self.in_group(self.design))

    def test_only_people_in_people_and_then_nobody_is_added(self):
        self.refused(self.add(self.ops, ["eve", NOBODY]), "not_in_people")
        self.assertEqual(self.in_group(self.ops), {self.pid("ben")})

    def test_adding_someone_already_in_changes_nothing(self):
        self.ok(self.add(self.design, ["mia", "mia"]))
        self.assertEqual(self.in_group(self.design), {self.pid("mia"), self.pid("ana")})

    def test_empty_lists_are_fine(self):
        for ids, keys in (("[]", "[]"), ("", ""), ("[]", "")):
            with self.subTest(ids=ids, keys=keys):
                self.ok(self.ev("add_group_person", {"group_id": self.ops, "person_ids": ids, "circle_keys": keys}))
        # A tab still on 0.15.x sends no circle_keys at all.
        self.ok(self.ev("add_group_person", {"group_id": self.ops, "person_ids": json.dumps([self.pid("eve")])}))

    def test_bad_inputs(self):
        for ids in ('"x"', "not json", '["x"]', '{"a": 1}', "[1]"):
            with self.subTest(ids=ids):
                self.refused(self.ev("add_group_person", {"group_id": self.ops, "person_ids": ids,
                                                          "circle_keys": "[]"}), "bad_input")
        self.refused(self.ev("add_group_person", {"group_id": self.ops, "person_ids": "[]",
                                                  "circle_keys": '["CAMILA"]'}), "bad_input")
        self.refused(self.add(NOBODY, ["eve"]), "not_found")

    def test_circle_keys_add_people_to_people_first(self):
        srv = CircleServer({"people": [{"name": "Camila Vargas", "email": "Camila@Example.com"},
                                       {"name": "Eve", "email": "eve@example.com"}]})
        self.addCleanup(srv.close)
        env = {"WHITEBOARD_CIRCLE_URL": srv.url}
        circle = self.ok(self.call("list_people", extra_env=env))["circle"]
        key = circle[0]["key"]
        g = self.ok(self.add(self.ops, ["eve"], keys=[key, key], env=env))["group"]
        self.assertEqual(sorted(p["display_name"] for p in g["people"]), ["Ben", "Camila Vargas", "Eve"])
        self.assertEqual(self.sql("SELECT source, caller_id FROM people WHERE email = 'camila@example.com'"),
                         [("circle", None)])
        self.ok(self.add(self.ops, [], keys=[key], env=env))  # safe to repeat
        self.assertEqual(self.sql("SELECT COUNT(*) FROM people WHERE email = 'camila@example.com'")[0][0], 1)
        self.refused(self.add(self.ops, [], keys=["f" * 16], env=env), "not_in_circle")
        self.refused(self.add(self.ops, [], keys=[key]), "circle_unavailable")
        # Camila's first visit binds her row; she is in Ops already.
        self.ok(self.call("list_boards", role="guest", email="camila@example.com", caller_id="user_cam"))
        self.assertEqual(self.sql("SELECT caller_id FROM people WHERE email = 'camila@example.com'"), [("user_cam",)])

    def test_a_group_has_at_most_max_group_people(self):
        self.assertEqual(limits.MAX_GROUP_PEOPLE, 200)
        conn = sqlite3.connect(os.path.join(self.data, "whiteboard.db"))
        with conn:
            conn.executemany("INSERT INTO people (id, email, display_name, source, added_at) "
                             "VALUES (?, ?, 'P', 'circle', 1)",
                             [("P%015d" % i, "p%d@example.com" % i) for i in range(limits.MAX_GROUP_PEOPLE)])
        conn.close()
        ids = ["P%015d" % i for i in range(limits.MAX_GROUP_PEOPLE - 1)]
        self.ok(self.add(self.ops, ids))  # Ben plus 199: full
        self.refused(self.add(self.ops, ["P%015d" % (limits.MAX_GROUP_PEOPLE - 1)]), "limit_reached")
        self.assertEqual(len(self.in_group(self.ops)), limits.MAX_GROUP_PEOPLE)
        self.refused(self.add(self.design, ids + ["P%015d" % 199, NOBODY]), "too_large")


class RemoveGroupPersonTest(GroupCase):
    def test_the_host_takes_a_person_out(self):
        g = self.ok(self.remove(self.design, "ana"))["group"]
        self.assertEqual([p["display_name"] for p in g["people"]], ["Mia"])

    def test_an_admin_or_a_collaborator_gets_host_only(self):
        for who in (ADA, MIA):
            self.refused(self.remove(self.design, "ana", who), "host_only")

    def test_someone_not_in_the_group(self):
        self.refused(self.remove(self.design, "ben"), "not_in_group")

    def test_unknown_group(self):
        self.refused(self.remove(NOBODY, "ana"), "not_found")

    def test_their_own_boards_and_rows_stay(self):
        mine = self.board("Mine", MIA, self.design)
        theirs = self.board("Theirs", BEN)
        self.ok(self.ev("set_member", {"board_id": theirs, "person_id": self.pid("mia"), "role": "editor"}, BEN))
        self.ok(self.remove(self.design, "mia"))
        self.assertEqual(self.sql("SELECT owner_id, group_id FROM boards WHERE id = ?", (mine,)),
                         [(self.pid("mia"), self.design)], "before 0.16.0 the board went to the Host")
        roles = {b["id"]: b["role"] for b in self.ok(self.call("list_boards", **MIA))["boards"]}
        self.assertEqual(roles, {mine: "owner", theirs: "editor"})


class RemovePersonTest(GroupCase):
    def test_removing_a_person_takes_them_out_of_every_group(self):
        self.ok(self.add(self.ops, ["ana"]))
        self.ok(self.ev("remove_person", {"person_id": self.pid("ana")}))
        self.assertEqual(self.in_group(self.design), {self.pid("mia")})
        self.assertEqual(self.in_group(self.ops), {self.pid("ben")})


class NoRepairTest(GroupCase):
    """The 0.14.x repair step put boards with no Group into "Pana team"; 0.16.0 has none."""

    def test_install_leaves_no_group_boards_alone(self):
        b = self.board("Private", MIA)
        self.run_install()
        self.run_install()
        self.assertEqual(self.sql("SELECT group_id FROM boards WHERE id = ?", (b,)), [(None,)])

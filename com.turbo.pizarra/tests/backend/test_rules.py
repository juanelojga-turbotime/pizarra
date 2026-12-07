"""Roles, identity binding and the minimum role of every call (pizarra-backend.md,
section 11), as the host and as guests, through scripts/run.sh."""
import os
import sqlite3

from helpers import TrickCase

ANA = {"role": "guest", "email": "ana@example.com", "caller_id": "user_ana"}
BEN = {"role": "guest", "email": "ben@example.com", "caller_id": "user_ben"}
EVE = {"role": "guest", "email": "eve@example.com", "caller_id": "user_eve"}


class BoardCase(TrickCase):
    """A board made by the host, with Ana as editor and Ben as viewer."""

    def setUp(self):
        super().setUp()
        self.board = self.ok(self.call("create_board", "event", payload={"name": "Retro"}))["board"]["id"]
        self.add("ana@example.com", "Ana", "editor")
        self.add("ben@example.com", "Ben", "viewer")

    def ok(self, reply):
        self.assertTrue(reply.get("ok"), reply)
        return reply

    def add(self, email, name, role, who=None):
        return self.call("set_member", "event", payload={
            "board_id": self.board, "email": email, "display_name": name, "role": role},
            **(who or {}))

    def db(self):
        return sqlite3.connect(os.path.join(self.data, "pizarra.db"))

    # One call per name, with valid inputs for self.board.
    def run_call(self, name, who):
        b = self.board
        calls = {
            "list_boards": lambda: self.call("list_boards", **who),
            "get_board": lambda: self.call("get_board", params={"board_id": b, "cursor": ""}, **who),
            "list_members": lambda: self.call("list_members", params={"board_id": b}, **who),
            "create_board": lambda: self.call("create_board", "event", payload={"name": "X"}, **who),
            "rename_board": lambda: self.call("rename_board", "event",
                                              payload={"board_id": b, "name": "Renamed"}, **who),
            "set_host_name": lambda: self.call("set_host_name", "event",
                                               payload={"display_name": "Juan"}, **who),
            "set_member": lambda: self.call("set_member", "event", payload={
                "board_id": b, "email": "cy@example.com", "display_name": "Cy", "role": "viewer"}, **who),
            "remove_member": lambda: self.call("remove_member", "event",
                                               payload={"board_id": b, "email": "ben@example.com"}, **who),
            "overview": lambda: self.call("overview", **who),
        }
        return calls[name]()


class MinimumRoleTest(BoardCase):
    # call -> expected error for (host, editor, viewer, not a member); None means allowed.
    TABLE = {
        "list_boards":   (None, None, None, None),
        "get_board":     (None, None, None, "not_member"),
        "list_members":  (None, None, "role_refused", "not_member"),
        "rename_board":  (None, None, "role_refused", "not_member"),
        "set_member":    (None, None, "role_refused", "not_member"),
        "remove_member": (None, None, "role_refused", "not_member"),
        "create_board":  (None, "host_only", "host_only", "host_only"),
        "set_host_name": (None, "host_only", "host_only", "host_only"),
        "overview":      (None, "host_only", "host_only", "host_only"),
    }

    def test_every_row_of_the_role_table(self):
        people = ({}, ANA, BEN, EVE)
        for name, expected in self.TABLE.items():
            for who, want in zip(people, expected):
                with self.subTest(call=name, who=who.get("email", "host")):
                    if name == "remove_member":
                        self.add("ben@example.com", "Ben", "viewer")  # put Ben back each time
                    r = self.run_call(name, who)
                    if want is None:
                        self.assertTrue(r["ok"], r)
                    else:
                        self.assertEqual(r.get("error"), want, r)

    def test_no_caller_on_every_call(self):
        for name in self.TABLE:
            r = self.run_call(name, {"role": None})
            self.assertEqual(r.get("error"), "no_caller", name)

    def test_a_guest_without_id_or_email_is_no_caller(self):
        r = self.call("get_board", params={"board_id": self.board, "cursor": ""},
                      role="guest", email="ana@example.com", caller_id="")
        self.assertEqual(r["error"], "no_caller")


class ListBoardsTest(BoardCase):
    def test_each_person_sees_their_boards_with_their_role(self):
        other = self.ok(self.call("create_board", "event", payload={"name": "Private"}))["board"]["id"]
        host = self.ok(self.call("list_boards"))
        self.assertTrue(host["is_host"])
        self.assertEqual(host["host_name"], "")
        self.ok(self.call("set_host_name", "event", payload={"display_name": "Juan"}))
        self.assertEqual(self.call("list_boards", **ANA)["host_name"], "Juan")
        self.assertEqual({b["id"] for b in host["boards"]}, {self.board, other})
        self.assertTrue(all(b["role"] == "editor" for b in host["boards"]))
        ana = self.ok(self.call("list_boards", **ANA))
        self.assertFalse(ana["is_host"])
        self.assertEqual([(b["id"], b["role"]) for b in ana["boards"]], [(self.board, "editor")])
        ben = self.ok(self.call("list_boards", **BEN))
        self.assertEqual([(b["id"], b["role"]) for b in ben["boards"]], [(self.board, "viewer")])
        self.assertEqual(self.ok(self.call("list_boards", **EVE))["boards"], [])

    def test_email_is_matched_trimmed_and_lower_case(self):
        r = self.ok(self.call("list_boards", role="guest", email="  ANA@Example.COM ", caller_id="user_ana"))
        self.assertEqual(len(r["boards"]), 1)

    def test_boards_in_trash_are_left_out(self):
        with self.db() as conn:
            conn.execute("UPDATE boards SET deleted_at = 1")
        self.assertEqual(self.ok(self.call("list_boards"))["boards"], [])
        self.assertEqual(self.ok(self.call("list_boards", **ANA))["boards"], [])

    def test_a_row_bound_to_another_user_is_left_out_and_list_binds_nothing(self):
        self.ok(self.call("list_boards", **ANA))
        with self.db() as conn:
            self.assertIsNone(conn.execute("SELECT caller_id FROM members WHERE email = 'ana@example.com'").fetchone()[0])
        self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}, **ANA))
        impostor = dict(ANA, caller_id="user_other")
        self.assertEqual(self.ok(self.call("list_boards", **impostor))["boards"], [])

    def test_fields_and_order(self):
        newer = self.ok(self.call("create_board", "event", payload={"name": "Newer"}))["board"]["id"]
        with self.db() as conn:
            conn.execute("UPDATE boards SET created_at = 100 WHERE id = ?", (self.board,))
            conn.execute("UPDATE boards SET created_at = 200 WHERE id = ?", (newer,))
        boards = self.ok(self.call("list_boards"))["boards"]
        self.assertEqual([b["id"] for b in boards], [newer, self.board])
        self.assertEqual(set(boards[0]), {"id", "name", "role", "updated_at", "element_count"})
        with self.db() as conn:
            conn.execute("INSERT INTO elements (board_id, id, type, data, z, version, updated_by, updated_at) "
                         "VALUES (?, 'aaaaaaaaaaaaaaaa', 'sticky', '{}', 'a0', 1, 'host', 300)", (self.board,))
        boards = self.ok(self.call("list_boards"))["boards"]
        self.assertEqual(boards[0]["id"], self.board, "the newest element change counts")
        self.assertEqual(boards[0]["updated_at"], 300)


class IdentityTest(BoardCase):
    def get(self, who):
        return self.call("get_board", params={"board_id": self.board, "cursor": ""}, **who)

    def test_first_call_binds_and_another_id_is_refused(self):
        self.ok(self.get(ANA))
        with self.db() as conn:
            self.assertEqual(conn.execute(
                "SELECT caller_id FROM members WHERE email = 'ana@example.com'").fetchone()[0], "user_ana")
        self.ok(self.get(ANA))
        r = self.get(dict(ANA, caller_id="user_other"))
        self.assertEqual(r["error"], "identity_mismatch")

    def test_remove_and_add_again_fixes_a_mismatch(self):
        self.ok(self.get(ANA))
        self.ok(self.call("remove_member", "event", payload={"board_id": self.board, "email": "ana@example.com"}))
        self.ok(self.add("ana@example.com", "Ana", "editor"))
        self.ok(self.get(dict(ANA, caller_id="user_other")))

    def test_set_member_keeps_the_binding(self):
        self.ok(self.get(ANA))
        r = self.ok(self.add("ana@example.com", "Ana B.", "viewer"))
        self.assertTrue(r["member"]["joined"])
        self.assertEqual(self.ok(self.get(ANA))["role"], "viewer", "a role change applies at once")

    def test_binding_is_per_board(self):
        other = self.ok(self.call("create_board", "event", payload={"name": "Two"}))["board"]["id"]
        self.ok(self.call("set_member", "event", payload={
            "board_id": other, "email": "ana@example.com", "display_name": "Ana", "role": "viewer"}))
        self.ok(self.get(ANA))
        r = self.call("get_board", params={"board_id": other, "cursor": ""}, **dict(ANA, caller_id="user_x"))
        self.assertTrue(r["ok"], "the other board binds on its own first call")


class TrashAndMissingTest(BoardCase):
    def test_board_in_trash_is_refused_to_everyone(self):
        with self.db() as conn:
            conn.execute("UPDATE boards SET deleted_at = 1")
        for who in ({}, ANA, BEN):
            for name in ("get_board", "list_members", "rename_board", "set_member", "remove_member"):
                if name in ("list_members", "rename_board", "set_member", "remove_member") and who is BEN:
                    continue
                with self.subTest(call=name, who=who.get("email", "host")):
                    self.assertEqual(self.run_call(name, who).get("error"), "board_in_trash")

    def test_a_missing_board(self):
        missing = "A" * 16
        r = self.call("get_board", params={"board_id": missing, "cursor": ""})
        self.assertEqual(r["error"], "not_found")
        r = self.call("get_board", params={"board_id": missing, "cursor": ""}, **ANA)
        self.assertEqual(r["error"], "not_member", "a guest learns nothing about other boards")

    def test_the_host_cannot_be_removed(self):
        r = self.call("remove_member", "event", payload={"board_id": self.board, "email": "host@example.com"})
        self.assertEqual(r["error"], "not_found")
        members = self.ok(self.call("list_members", params={"board_id": self.board}))["members"]
        self.assertTrue(members[0]["host"])

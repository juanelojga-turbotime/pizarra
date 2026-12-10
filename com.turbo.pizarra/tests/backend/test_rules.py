"""Roles, the People list, identity binding and the minimum role of every call
(whiteboard-backend.md, section 11), as the admin and as guests in each role,
through scripts/run.sh."""
import os
import sqlite3
import time

from helpers import TrickCase
from test_handlers import CircleServer

MIA = {"role": "guest", "email": "mia@example.com", "caller_id": "user_mia"}   # manager, owner
ANA = {"role": "guest", "email": "ana@example.com", "caller_id": "user_ana"}   # editor
BEN = {"role": "guest", "email": "ben@example.com", "caller_id": "user_ben"}   # viewer
EVE = {"role": "guest", "email": "eve@example.com", "caller_id": "user_eve"}   # not a member
CY = {"role": "guest", "email": "cy@example.com", "caller_id": "user_cy"}      # added from the Circle


class BoardCase(TrickCase):
    """Mia (a manager) owns "Retro", with Ana as editor and Ben as viewer. Everyone
    has visited once, so they are in the People list; Cy was added from the Circle."""

    def setUp(self):
        super().setUp()
        for who in (MIA, ANA, BEN, EVE):
            self.ok(self.call("list_boards", **who))
        self.person("mia@example.com", "Mia", False)
        self.join("mia@example.com")  # in the starting Group, so she may create boards
        self.person("cy@example.com", "Cy", False)
        self.board = self.ok(self.call("create_board", "event", payload={"name": "Retro"}, **MIA))["board"]["id"]
        self.add("ana@example.com", "editor")
        self.add("ben@example.com", "viewer")

    def ok(self, reply):
        self.assertTrue(reply.get("ok"), reply)
        return reply

    def pid(self, email):
        """The person id of an email in the People list, or an id nobody has."""
        with self.db() as conn:
            row = conn.execute("SELECT id FROM people WHERE email = ?", (email,)).fetchone()
        return row[0] if row else "Z" * 16

    def person(self, email, name, manager, who=None):
        """Adds the person from the Circle if they are not listed, then sets name and manager."""
        who = who or {}
        if self.pid(email) == "Z" * 16:
            r = self.call("add_person", "event", payload={"email": email, "display_name": name or "X"}, **who)
            if not r.get("ok"):
                return r
        return self.call("set_person", "event", payload={
            "person_id": self.pid(email), "display_name": name, "manager": manager}, **who)

    def start_group(self):
        with self.db() as conn:
            return conn.execute("SELECT start_group_id FROM host").fetchone()[0]

    def join(self, email, manager=False, group_id=None):
        """Puts a listed person in a Group (the starting one by default)."""
        group_id = group_id or self.start_group()
        self.ok(self.call("add_group_person", "event", payload={
            "group_id": group_id, "person_ids": '["%s"]' % self.pid(email)}))
        if manager:
            self.ok(self.call("set_group_manager", "event", payload={
                "group_id": group_id, "person_id": self.pid(email), "manager": True}))

    def add(self, email, role, who=None, board=None):
        """set_member for an email (looked up to its person id) or a raw person_id value."""
        person_id = self.pid(email) if "@" in email else email
        return self.call("set_member", "event", payload={
            "board_id": board or self.board, "person_id": person_id, "role": role}, **(MIA if who is None else who))

    def db(self):
        return sqlite3.connect(os.path.join(self.data, "whiteboard.db"))

    def people_row(self, email):
        with self.db() as conn:
            return conn.execute("SELECT caller_id, display_name, manager, source, seen_at "
                                "FROM people WHERE email = ?", (email,)).fetchone()

    def ev(self, name, payload, who=None):
        return self.call(name, "event", payload=payload, **(who or {}))

    # One call per name, with valid inputs for self.board.
    def run_call(self, name, who):
        b = self.board
        ev = lambda n, p: self.call(n, "event", payload=p, **who)  # noqa: E731
        calls = {
            "list_boards": lambda: self.call("list_boards", **who),
            "get_board": lambda: self.call("get_board", params={"board_id": b, "cursor": ""}, **who),
            "read_board_text": lambda: self.call("read_board_text", params={"board_id": b}, **who),
            "pull": lambda: self.call("pull", params={"board_id": b, "since_version": "0",
                                                      "presence": ""}, **who),
            "sync": lambda: ev("sync", {"board_id": b, "since_version": 0, "changes": "[]",
                                        "presence": ""}),
            "list_members": lambda: self.call("list_members", params={"board_id": b}, **who),
            "list_people": lambda: self.call("list_people", **who),
            "read_circle": lambda: self.call("read_circle", **who),
            "overview": lambda: self.call("overview", **who),
            "create_board": lambda: ev("create_board", {"name": "X"}),
            "rename_board": lambda: ev("rename_board", {"board_id": b, "name": "Renamed"}),
            "set_admin_name": lambda: ev("set_admin_name", {"display_name": "Juan"}),
            "set_my_name": lambda: ev("set_my_name", {"display_name": "Me"}),
            "set_member": lambda: ev("set_member", {"board_id": b, "person_id": self.pid("cy@example.com"),
                                                    "role": "viewer"}),
            "remove_member": lambda: ev("remove_member", {"board_id": b, "person_id": self.pid("ben@example.com")}),
            "set_owner": lambda: ev("set_owner", {"board_id": b, "person_id": self.pid("mia@example.com")}),
            "add_circle_member": lambda: ev("add_circle_member", {"board_id": b, "circle_key": "0" * 16,
                                                                  "role": "viewer"}),
            "add_person": lambda: ev("add_person", {"email": "zed@example.com", "display_name": "Zed"}),
            "set_person": lambda: ev("set_person", {"person_id": self.pid("zed@example.com"), "display_name": "Zed",
                                                    "manager": False}),
            "remove_person": lambda: ev("remove_person", {"person_id": self.pid("zed@example.com")}),
            "set_admin": lambda: ev("set_admin", {"person_id": self.pid("cy@example.com"), "admin": False}),
            "request_access": lambda: ev("request_access", {"note": ""}),
            "dismiss_access_request": lambda: ev("dismiss_access_request", {"person_id": self.pid("cy@example.com")}),
            "request_manager": lambda: ev("request_manager", {}),
            "dismiss_manager_request": lambda: ev("dismiss_manager_request", {"person_id": self.pid("cy@example.com")}),
            "duplicate_board": lambda: ev("duplicate_board", {"board_id": b, "name": "Copy"}),
            "delete_board": lambda: ev("delete_board", {"board_id": b}),
            "restore_board": lambda: ev("restore_board", {"board_id": b}),
            "list_trash": lambda: self.call("list_trash", **who),
            "save_thumbnail": lambda: ev("save_thumbnail", {"board_id": b, "board_version": 0, "image": ""}),
            "get_thumbnails": lambda: self.call("get_thumbnails", params={"board_ids": b}, **who),
            "housekeeping": lambda: ev("housekeeping", {}),
            "start_vote": lambda: ev("start_vote", {"board_id": b, "prompt": "Which first?", "votes_each": 3,
                                                 "minutes": 0}),
            "end_vote": lambda: ev("end_vote", {"board_id": b}),
            "vote": lambda: ev("vote", {"board_id": b, "element_id": "st" + "0" * 18, "delta": 1, "via": ""}),
            "clear_vote_results": lambda: ev("clear_vote_results", {"board_id": b}),
        }
        return calls[name]()


class MinimumRoleTest(BoardCase):
    # call -> expected error for (admin, owner, editor, viewer, not a member); None means allowed.
    TABLE = {
        "list_boards":    (None, None, None, None, None),
        "set_my_name":    (None, None, None, None, None),
        "get_board":      (None, None, None, None, "not_member"),
        "read_board_text": (None, None, None, None, "not_member"),
        "pull":           (None, None, None, None, "not_member"),
        "sync":           (None, None, None, "role_refused", "not_member"),
        "list_members":   (None, None, None, None, "not_member"),
        "rename_board":   (None, None, "role_refused", "role_refused", "not_member"),
        "set_member":     (None, None, "role_refused", "role_refused", "not_member"),
        "remove_member":  (None, None, "role_refused", "role_refused", "not_member"),
        "set_owner":      (None, None, "role_refused", "role_refused", "not_member"),
        # Allowed for the admin and the owner; with no Circle in tests they then get circle_unavailable.
        "add_circle_member": ("circle_unavailable", "circle_unavailable", "role_refused", "role_refused",
                              "not_member"),
        "create_board":   (None, None, "not_in_group", "not_in_group", "not_in_group"),
        "list_people":    (None, None, "not_manager", "not_manager", "not_manager"),
        "add_person":     (None, "admin_only", "admin_only", "admin_only", "admin_only"),
        "set_person":     (None, "admin_only", "admin_only", "admin_only", "admin_only"),
        "remove_person":  (None, "admin_only", "admin_only", "admin_only", "admin_only"),
        "set_admin":      (None, "admin_only", "admin_only", "admin_only", "admin_only"),
        "request_access": (None, None, None, None, None),
        "request_manager": (None, None, None, None, None),
        # The admin or any Group manager (issue #81); in this case no guest manages a Group.
        "dismiss_access_request": (None, "not_manager", "not_manager", "not_manager", "not_manager"),
        "dismiss_manager_request": (None, "not_manager", "not_manager", "not_manager", "not_manager"),
        "set_admin_name": (None, "admin_only", "admin_only", "admin_only", "admin_only"),
        "overview":       (None, "admin_only", "admin_only", "admin_only", "admin_only"),
        # No Circle address in tests, so the admin gets circle_unavailable.
        "read_circle":    ("circle_unavailable", "admin_only", "admin_only", "admin_only", "admin_only"),
        "duplicate_board": (None, None, "role_refused", "role_refused", "not_member"),
        "delete_board":   (None, None, "role_refused", "role_refused", "not_member"),
        "restore_board":  (None, None, "role_refused", "role_refused", "not_member"),
        "list_trash":     (None, None, None, None, None),
        "save_thumbnail": (None, None, None, "role_refused", "not_member"),
        # Never an error: a board the caller may not see is left out (issue #117).
        "get_thumbnails": (None, None, None, None, None),
        "housekeeping":   (None, "admin_only", "admin_only", "admin_only", "admin_only"),
        "start_vote":     (None, None, None, "role_refused", "not_member"),
        "clear_vote_results": (None, None, None, "role_refused", "not_member"),
        # Allowed to every member; with no round running they then get no_vote.
        # Who may end a round, and voting itself, are in test_votes.
        "end_vote":       ("no_vote", "no_vote", "no_vote", "no_vote", "not_member"),
        "vote":           ("no_vote", "no_vote", "no_vote", "no_vote", "not_member"),
    }

    ADMIN = {}  # the first column; test_admins runs the table again with a marked admin

    def test_every_row_of_the_role_table(self):
        people = (self.ADMIN, MIA, ANA, BEN, EVE)
        for name, expected in self.TABLE.items():
            for who, want in zip(people, expected):
                with self.subTest(call=name, who=who.get("email", "admin")):
                    if name == "remove_member":
                        self.add("ben@example.com", "viewer")  # put Ben back each time
                    if name in ("remove_person", "set_person"):
                        self.person("zed@example.com", "Zed", False)
                    if name in ("delete_board", "restore_board"):
                        # delete_board needs the board live, restore_board needs it in
                        # Trash, within its days (a board past them is refused).
                        with self.db() as conn:
                            conn.execute("UPDATE boards SET deleted_at = ? WHERE id = ?",
                                         (None if name == "delete_board" else int(time.time()), self.board))
                    if name in ("start_vote", "end_vote", "vote", "clear_vote_results", "save_thumbnail"):
                        # The board back out of Trash (restore_board's row put it
                        # there), and no round, so start_vote can start one each time.
                        with self.db() as conn:
                            conn.execute("UPDATE boards SET deleted_at = NULL")
                            conn.execute("DELETE FROM vote_rounds")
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


class PeopleTest(BoardCase):
    def test_a_first_call_adds_a_visit_row_named_from_the_email(self):
        # The Circle is dead in tests, so the name comes from the email (issue #65).
        r = self.ok(self.call("list_boards", role="guest", email="New@Example.com", caller_id="user_new"))
        self.assertEqual(r["my_name"], "New")
        self.assertFalse(r["is_manager"])
        self.assertFalse(r["is_admin"])
        caller_id, name, manager, source, seen = self.people_row("new@example.com")
        self.assertEqual((caller_id, name, manager, source), ("user_new", "New", 0, "visit"))
        self.assertIsNotNone(seen)
        self.ok(self.call("set_my_name", "event", payload={"display_name": " Nia "},
                          role="guest", email="new@example.com", caller_id="user_new"))
        r = self.call("list_boards", role="guest", email="new@example.com", caller_id="user_new")
        self.assertEqual(r["my_name"], "Nia")

    def test_a_circle_row_is_bound_on_the_first_call(self):
        self.assertEqual(self.people_row("cy@example.com")[:4], (None, "Cy", 0, "circle"))
        members = self.ok(self.add("cy@example.com", "viewer"))["member"]
        self.assertFalse(members["joined"])
        r = self.ok(self.call("list_boards", **CY))
        self.assertEqual(r["my_name"], "Cy", "a Circle name is never asked again")
        self.assertEqual([b["role"] for b in r["boards"]], ["viewer"])
        self.assertEqual(self.people_row("cy@example.com")[0], "user_cy")

    def test_a_circle_row_is_bound_by_email_to_the_first_pana_user_only(self):
        cy = self.pid("cy@example.com")
        self.ok(self.add("cy@example.com", "editor"))
        self.ok(self.call("list_boards", **CY))
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT id, caller_id FROM people WHERE email = 'cy@example.com'")
                             .fetchone(), (cy, "user_cy"), "the person id stays; the Pana user is bound to it")
        # Another Pana user with the same email is refused, on every call.
        other = dict(CY, caller_id="user_other")
        self.assertEqual(self.call("list_boards", **other)["error"], "identity_mismatch")
        r = self.call("get_board", params={"board_id": self.board, "cursor": ""}, **other)
        self.assertEqual(r["error"], "identity_mismatch")
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM people WHERE caller_id = 'user_other'").fetchone()[0],
                             0, "the refused user gets no row")
        self.assertEqual(self.ok(self.call("list_boards", **CY))["boards"][0]["role"], "editor")

    def test_another_pana_user_with_the_same_email_as_a_visit_row_is_refused(self):
        r = self.call("list_boards", **dict(ANA, caller_id="user_other"))
        self.assertEqual(r["error"], "identity_mismatch")

    def test_a_pana_user_whose_email_changed_is_still_the_same_person(self):
        ana = self.pid("ana@example.com")
        r = self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""},
                              role="guest", email="ana.new@example.com", caller_id="user_ana"))
        self.assertEqual(r["role"], "editor")
        self.assertEqual(self.pid("ana@example.com"), ana, "the stored email is not rewritten")
        self.assertEqual(self.pid("ana.new@example.com"), "Z" * 16, "and no second row is made")

    def test_email_is_matched_trimmed_and_lower_case(self):
        r = self.ok(self.call("list_boards", role="guest", email="  ANA@Example.COM ", caller_id="user_ana"))
        self.assertEqual(len(r["boards"]), 1)

    def test_seen_at_is_written_at_most_once_a_minute(self):
        with self.db() as conn:
            conn.execute("UPDATE people SET seen_at = 5 WHERE email = 'ana@example.com'")
        self.ok(self.call("list_boards", **ANA))
        first = self.people_row("ana@example.com")[4]
        self.assertGreater(first, 5)
        with self.db() as conn:
            conn.execute("UPDATE people SET seen_at = ? WHERE email = 'ana@example.com'", (first,))
        self.ok(self.call("list_boards", **ANA))
        self.assertEqual(self.people_row("ana@example.com")[4], first)

    def test_list_people(self):
        self.ok(self.call("set_my_name", "event", payload={"display_name": "Ana"}, **ANA))
        admin = self.ok(self.call("list_people"))["people"]
        ana = [p for p in admin if p["email"] == "ana@example.com"][0]
        self.assertEqual(set(ana), {"id", "email", "display_name", "joined", "color", "admin", "manager", "source", "seen_at",
                                    "groups", "access_requested_at", "access_note", "manager_requested_at"})
        self.assertEqual(ana["id"], self.pid("ana@example.com"))
        self.assertRegex(ana["id"], r"^[A-Za-z0-9]{16}$")
        mia = self.ok(self.call("list_people", **MIA))["people"]
        self.assertEqual(set(mia[0]), {"id", "display_name", "joined", "color"},
                         "an owner sees the picker fields only: no email")
        self.assertEqual(len(admin), len(mia))
        cy = [p for p in mia if p["id"] == self.pid("cy@example.com")][0]
        self.assertFalse(cy["joined"])

    def test_set_person_updates_the_name_and_ignores_the_old_manager_mark(self):
        # Since 0.14.0 Groups decide who creates boards (issue #76): the mark does nothing.
        r = self.ok(self.person("ana@example.com", "Ana T.", True))["person"]
        self.assertEqual((r["display_name"], r["manager"], r["source"], r["joined"]), ("Ana T.", False, "visit", True))
        self.assertFalse(self.ok(self.call("list_boards", **ANA))["is_manager"])
        self.assertEqual(self.call("create_board", "event", payload={"name": "N"}, **ANA)["error"], "not_in_group")
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT manager FROM people WHERE email = 'ana@example.com'").fetchone()[0],
                             0, "people.manager is not written any more")

    def test_set_person_with_an_empty_name_keeps_the_stored_one(self):
        r = self.ok(self.person("cy@example.com", "", False))["person"]
        self.assertEqual(r["display_name"], "Cy")
        # Ana was named from her email on her first visit (issue #65).
        r = self.ok(self.person("ana@example.com", "", False))["person"]
        self.assertEqual(r["display_name"], "Ana")

    def test_an_owner_who_left_the_group_no_longer_picks_people(self):
        # Taken out of the Group, Mia's board goes to the admin: she owns nothing, manages nothing.
        self.ok(self.call("list_people", **MIA))
        self.ok(self.ev("remove_group_person", {"group_id": self.start_group(), "person_id": self.pid("mia@example.com")}))
        self.assertEqual(self.call("list_people", **MIA)["error"], "not_manager")
        self.assertEqual(self.call("create_board", "event", payload={"name": "N"}, **MIA)["error"], "not_in_group")

    def test_an_owner_in_no_group_still_picks_people(self):
        # Handed a board, Ana owns it though she is in no Group: she runs its members.
        self.ok(self.ev("set_owner", {"board_id": self.board, "person_id": self.pid("ana@example.com")}, MIA))
        self.ok(self.call("list_people", **ANA))
        self.ok(self.add("cy@example.com", "viewer", who=ANA))
        self.assertEqual(self.call("create_board", "event", payload={"name": "N"}, **ANA)["error"], "not_in_group")

    def test_set_person_checks_inputs(self):
        for payload, code in (({"person_id": "x"}, "bad_input"), ({"person_id": "ana@example.com"}, "bad_input"),
                              ({"person_id": "Z" * 16}, "not_found"),
                              ({"display_name": "x" * 61}, "too_large")):
            body = {"person_id": self.pid("cy@example.com"), "display_name": "Cy", "manager": False}
            body.update(payload)
            with self.subTest(payload=payload):
                self.assertEqual(self.call("set_person", "event", payload=body).get("error"), code)

    def test_add_person_from_the_circle(self):
        r = self.ok(self.ev("add_person", {"email": " Zed@Example.com ", "display_name": " Zed "}))["person"]
        self.assertEqual((r["email"], r["display_name"], r["joined"], r["manager"], r["source"]),
                         ("zed@example.com", "Zed", False, False, "circle"))
        self.assertEqual(r["id"], self.pid("zed@example.com"))
        again = self.ok(self.ev("add_person", {"email": "zed@example.com", "display_name": "Other"}))["person"]
        self.assertEqual((again["id"], again["display_name"]), (r["id"], "Zed"), "safe to repeat")
        for payload, code in (({"email": "x"}, "bad_input"), ({"display_name": ""}, "bad_input"),
                              ({"display_name": "x" * 61}, "too_large")):
            body = {"email": "new@example.com", "display_name": "New"}
            body.update(payload)
            with self.subTest(payload=payload):
                self.assertEqual(self.ev("add_person", body).get("error"), code)

    def test_people_limit(self):
        with self.db() as conn:
            conn.executemany("INSERT INTO people (email, display_name, source, added_at) VALUES (?, 'P', 'circle', 1)",
                             [("p%d@example.com" % i,) for i in range(1000 - 5)])
        self.assertEqual(self.ev("add_person", {"email": "zed@example.com", "display_name": "Zed"})["error"],
                         "limit_reached")
        r = self.call("list_boards", role="guest", email="late@example.com", caller_id="user_late")
        self.assertEqual(r["error"], "limit_reached")
        self.ok(self.person("ana@example.com", "Ana", False))  # updating is still fine

    def test_remove_person(self):
        self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}, **ANA))
        folder = os.path.join(self.data, "presence", self.board)
        os.makedirs(folder)
        path = os.path.join(folder, "user_ana.json")
        open(path, "w").close()
        ana = self.pid("ana@example.com")
        self.assertEqual(self.ok(self.ev("remove_person", {"person_id": ana}))["removed"], ana)
        self.assertFalse(os.path.exists(path))
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM members WHERE person_id = ?", (ana,)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM members WHERE email = 'ana@example.com'").fetchone()[0], 0)
        self.assertIsNone(self.people_row("ana@example.com"))
        r = self.ok(self.call("list_boards", **ANA))
        self.assertEqual(r["boards"], [], "back as a new visit, with no boards")
        self.assertEqual(self.people_row("ana@example.com")[3], "visit")
        self.assertNotEqual(self.pid("ana@example.com"), ana, "a new person id")
        self.assertEqual(self.ev("remove_person", {"person_id": "Z" * 16})["error"], "not_found")

    def test_removing_an_owner_gives_their_boards_to_the_admin(self):
        self.ok(self.ev("remove_person", {"person_id": self.pid("mia@example.com")}))
        boards = self.ok(self.call("list_boards"))["boards"]
        self.assertEqual([b["role"] for b in boards], ["admin"])
        members = self.ok(self.call("list_members", params={"board_id": self.board}))["members"]
        self.assertTrue(members[0]["owner"], "the admin row is the owner now")
        self.assertEqual(len(members), 3, "the admin, Ana and Ben")
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT owner_id, owner_email FROM boards").fetchone(), (None, None))
        r = self.ok(self.call("list_boards", **MIA))
        self.assertEqual((r["boards"], r["is_manager"]), ([], False))


class ListBoardsTest(BoardCase):
    def test_each_person_sees_their_boards_with_their_role(self):
        other = self.ok(self.call("create_board", "event", payload={"name": "Private"}))["board"]["id"]
        admin = self.ok(self.call("list_boards"))
        self.assertTrue(admin["is_admin"])
        self.assertTrue(admin["is_manager"])
        self.assertIsNone(admin["admin_name"])
        self.ok(self.call("set_admin_name", "event", payload={"display_name": "Juan"}))
        self.assertEqual(self.call("list_boards", **ANA)["admin_name"], "Juan")
        self.assertEqual({(b["id"], b["role"]) for b in admin["boards"]}, {(self.board, "admin"), (other, "admin")})
        self.assertEqual([(b["id"], b["role"]) for b in self.ok(self.call("list_boards", **MIA))["boards"]],
                         [(self.board, "owner")])
        self.assertEqual([(b["id"], b["role"]) for b in self.ok(self.call("list_boards", **ANA))["boards"]],
                         [(self.board, "editor")])
        self.assertEqual([(b["id"], b["role"]) for b in self.ok(self.call("list_boards", **BEN))["boards"]],
                         [(self.board, "viewer")])
        self.assertEqual(self.ok(self.call("list_boards", **EVE))["boards"], [])

    def test_boards_in_trash_are_left_out(self):
        with self.db() as conn:
            conn.execute("UPDATE boards SET deleted_at = 1")
        self.assertEqual(self.ok(self.call("list_boards"))["boards"], [])
        self.assertEqual(self.ok(self.call("list_boards", **ANA))["boards"], [])

    def test_fields_and_order(self):
        newer = self.ok(self.call("create_board", "event", payload={"name": "Newer"}))["board"]["id"]
        with self.db() as conn:
            conn.execute("UPDATE boards SET created_at = 100 WHERE id = ?", (self.board,))
            conn.execute("UPDATE boards SET created_at = 200 WHERE id = ?", (newer,))
        r = self.ok(self.call("list_boards"))
        self.assertEqual(set(r), {"ok", "boards", "is_admin", "is_host_owner", "groups", "admin_name", "my_name", "my_id", "in_trash",
                                  "access_requested", "access_requests", "is_manager", "manager_requested",
                                  "manager_requests", "version"})
        boards = r["boards"]
        self.assertEqual([b["id"] for b in boards], [newer, self.board])
        self.assertEqual(set(boards[0]), {"id", "name", "role", "updated_at", "element_count", "group_id",
                                          "group_name", "members", "thumb_version", "board_version"})
        with self.db() as conn:
            conn.execute("INSERT INTO elements (board_id, id, type, data, z, version, updated_by, updated_at) "
                         "VALUES (?, 'aaaaaaaaaaaaaaaa', 'sticky', '{}', 'a0', 1, 'admin', 300)", (self.board,))
        boards = self.ok(self.call("list_boards"))["boards"]
        self.assertEqual(boards[0]["id"], self.board, "the newest element change counts")
        self.assertEqual(boards[0]["updated_at"], 300)


class OwnerTest(BoardCase):
    def owner_of(self):
        """The owner's email, after checking owner_email is in step with owner_id."""
        with self.db() as conn:
            owner_id, owner_email = conn.execute("SELECT owner_id, owner_email FROM boards WHERE id = ?",
                                                 (self.board,)).fetchone()
        self.assertEqual(owner_id, None if owner_email is None else self.pid(owner_email))
        return owner_email

    def owner(self, email, who=MIA):
        return self.ev("set_owner", {"board_id": self.board, "person_id": self.pid(email)}, who)

    def test_a_group_member_creates_and_owns_a_board(self):
        self.assertEqual(self.owner_of(), "mia@example.com")
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT role, email FROM members WHERE board_id = ? AND person_id = ?",
                                          (self.board, self.pid("mia@example.com"))).fetchone(),
                             ("editor", "mia@example.com"), "members.email stays in step")

    def test_the_admin_owns_the_boards_it_creates(self):
        r = self.ok(self.call("create_board", "event", payload={"name": "Mine"}))["board"]
        self.assertEqual(r["role"], "admin")
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT owner_id, owner_email FROM boards WHERE id = ?",
                                          (r["id"],)).fetchone(), (None, None))
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM members WHERE board_id = ?", (r["id"],)).fetchone()[0], 0)

    def test_the_owner_is_fixed(self):
        self.assertEqual(self.add("mia@example.com", "viewer")["error"], "owner_fixed")
        self.assertEqual(self.add("mia@example.com", "viewer", who={})["error"], "owner_fixed")
        r = self.ev("remove_member", {"board_id": self.board, "person_id": self.pid("mia@example.com")})
        self.assertEqual(r["error"], "owner_fixed")

    def test_hand_over_to_any_member(self):
        # Ben is a viewer in no Group: since 0.14.0 any member can receive the board (issue #76).
        self.assertEqual(self.owner("eve@example.com")["error"], "not_found", "only a member can be handed the board")
        self.assertEqual(self.ok(self.owner("ben@example.com"))["owner"], self.pid("ben@example.com"))
        self.assertEqual(self.owner_of(), "ben@example.com")
        self.assertEqual(self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}, **BEN))["role"],
                         "owner", "a role change applies at once")
        self.assertEqual(self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}, **MIA))["role"],
                         "editor", "the old owner becomes an editor")
        r = self.ev("remove_member", {"board_id": self.board, "person_id": self.pid("ana@example.com")}, MIA)
        self.assertEqual(r["error"], "role_refused", "the old owner can no longer manage members")
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT role FROM members WHERE board_id = ? AND person_id = ?",
                                          (self.board, self.pid("ben@example.com"))).fetchone()[0], "editor",
                             "a viewer handed the board becomes an editor underneath")

    def test_the_admin_hands_an_admin_board_to_a_member(self):
        b = self.ok(self.call("create_board", "event", payload={"name": "Mine"}))["board"]["id"]
        self.ok(self.add("mia@example.com", "viewer", who={}, board=b))
        self.ok(self.ev("set_owner", {"board_id": b, "person_id": self.pid("mia@example.com")}))
        roles = {x["id"]: x["role"] for x in self.ok(self.call("list_boards", **MIA))["boards"]}
        self.assertEqual(roles[b], "owner")

    def test_set_member_needs_a_person_in_the_list(self):
        self.assertEqual(self.add("nobody@example.com", "viewer")["error"], "not_in_people")


class IdentityPerBoardTest(BoardCase):
    def test_a_role_change_applies_at_once(self):
        get = lambda: self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}, **ANA))  # noqa: E731
        self.assertEqual(get()["role"], "editor")
        self.ok(self.add("ana@example.com", "viewer"))
        self.assertEqual(get()["role"], "viewer")


class TrashAndMissingTest(BoardCase):
    def test_board_in_trash_is_refused_to_everyone(self):
        with self.db() as conn:
            conn.execute("UPDATE boards SET deleted_at = 1")
        for who in ({}, MIA, ANA, BEN):
            for name in ("get_board", "list_members", "rename_board", "set_member", "remove_member", "set_owner"):
                if name not in ("get_board", "list_members") and who in (ANA, BEN):
                    continue
                with self.subTest(call=name, who=who.get("email", "admin")):
                    self.assertEqual(self.run_call(name, who).get("error"), "board_in_trash")

    def test_a_missing_board(self):
        missing = "A" * 16
        r = self.call("get_board", params={"board_id": missing, "cursor": ""})
        self.assertEqual(r["error"], "not_found")
        r = self.call("get_board", params={"board_id": missing, "cursor": ""}, **ANA)
        self.assertEqual(r["error"], "not_member", "a guest learns nothing about other boards")

    def test_the_admin_cannot_be_removed_or_given_a_role(self):
        for value in ("admin", "admin@example.com", "A" * 16):
            r = self.ev("remove_member", {"board_id": self.board, "person_id": value})
            self.assertIn(r["error"], ("bad_input", "not_found"))
        self.assertEqual(self.add("admin", "viewer")["error"], "bad_input")
        members = self.ok(self.call("list_members", params={"board_id": self.board}))["members"]
        self.assertTrue(members[0]["admin"])


class GuestNameTest(BoardCase):
    """A guest is never asked for a name: the Circle names them, else the email (issue #65)."""

    def circle(self, body, status=200):
        srv = CircleServer(body, status)
        self.addCleanup(srv.close)
        return {"WHITEBOARD_CIRCLE_URL": srv.url}

    def first(self, email, env=None, caller_id="user_new", name="list_boards"):
        return self.ok(self.call(name, role="guest", email=email, caller_id=caller_id, extra_env=env))

    def test_a_new_guest_in_the_circle_gets_the_circle_name(self):
        env = self.circle({"people": [{"name": "Camila Vargas", "email": "Camila.V@Example.com"}]})
        r = self.first("camila.v@example.com", env)
        self.assertEqual(r["my_name"], "Camila Vargas")
        self.assertEqual(self.people_row("camila.v@example.com")[1:4], ("Camila Vargas", 0, "visit"))

    def test_a_guest_not_in_the_circle_gets_a_name_from_the_email(self):
        env = self.circle({"people": [{"name": "Someone", "email": "someone@example.com"}]})
        self.assertEqual(self.first("camila.rojas-diaz+pana@example.com", env)["my_name"], "Camila Rojas Diaz")

    def test_an_empty_circle_name_falls_back_to_the_email(self):
        env = self.circle({"people": [{"name": "  ", "email": "jo_ann@example.com"}]})
        self.assertEqual(self.first("jo_ann@example.com", env)["my_name"], "Jo Ann")

    def test_a_failing_circle_never_breaks_a_first_visit(self):
        for i, env in enumerate([self.circle(b"not json"), self.circle({"x": 1}, 500),
                                 {"WHITEBOARD_CIRCLE_URL": "http://127.0.0.1:9/x"}]):
            r = self.first("guest%d@example.com" % i, env, caller_id="user_g%d" % i)
            self.assertEqual(r["my_name"], "Guest%d" % i)

    def test_a_long_name_is_cut_to_60_characters(self):
        env = self.circle({"people": [{"name": "N" * 80, "email": "long@example.com"}]})
        self.assertEqual(self.first("long@example.com", env)["my_name"], "N" * 60)
        self.assertEqual(len(self.first(("a" * 70) + "@example.com", caller_id="user_a")["my_name"]), 60)

    def test_an_existing_name_is_never_replaced(self):
        env = self.circle({"people": [{"name": "Circle Cy", "email": "cy@example.com"},
                                      {"name": "Circle Mia", "email": "mia@example.com"}]})
        self.assertEqual(self.ok(self.call("list_boards", extra_env=env, **CY))["my_name"], "Cy")
        self.assertEqual(self.ok(self.call("list_boards", extra_env=env, **MIA))["my_name"], "Mia")
        self.ok(self.call("set_my_name", "event", payload={"display_name": "Mimi"}, **MIA))
        self.assertEqual(self.ok(self.call("list_boards", extra_env=env, **MIA))["my_name"], "Mimi")

    def test_a_circle_row_without_a_name_is_named_when_bound(self):
        self.ok(self.call("add_person", "event", payload={"email": "dee.lee@example.com", "display_name": "X"}))
        with self.db() as conn:
            conn.execute("UPDATE people SET display_name = '' WHERE email = 'dee.lee@example.com'")
        self.assertEqual(self.first("dee.lee@example.com")["my_name"], "Dee Lee")
        self.assertEqual(self.people_row("dee.lee@example.com")[:4], ("user_new", "Dee Lee", 0, "circle"))

    def test_an_older_guest_without_a_name_gets_one_on_the_next_call(self):
        with self.db() as conn:
            conn.execute("UPDATE people SET display_name = '' WHERE email = 'ana@example.com'")
        env = self.circle({"people": [{"name": "Ana Torres", "email": "ana@example.com"}]})
        self.assertEqual(self.ok(self.call("list_boards", extra_env=env, **ANA))["my_name"], "Ana Torres")

    def test_pull_names_a_new_guest_from_the_email_without_the_circle(self):
        srv = CircleServer({"people": [{"name": "Zed Zee", "email": "zed@example.com"}]})
        self.addCleanup(srv.close)
        r = self.call("pull", params={"board_id": self.board, "since_version": "0", "presence": ""}, role="guest",
                      email="zed@example.com", caller_id="user_zed", extra_env={"WHITEBOARD_CIRCLE_URL": srv.url})
        self.assertEqual(r.get("error"), "not_member")
        self.assertEqual(srv.paths, [], "pull never reads the Circle")
        self.assertEqual(self.people_row("zed@example.com")[1], "Zed")


class EmailNameTest(TrickCase):
    install = False

    def test_email_name(self):
        import sys
        from helpers import BACKEND
        sys.path.insert(0, BACKEND)
        from core import caller
        for email, name in [("camila.rojas@pana.com", "Camila Rojas"), ("JDOE92@x.com", "Jdoe92"),
                            ("ana+work@x.com", "Ana"), ("a.-_b@x.com", "A B"), ("...@x.com", "..."),
                            (" Mia@x.com ", "Mia")]:
            self.assertEqual(caller.email_name(email), name, email)


class CircleInPickerTest(BoardCase):
    """The members picker offers the host's Circle (issue: Members shows the Circle)."""

    def setUp(self):
        super().setUp()
        self.srv = CircleServer({"people": [
            {"name": "Camila Vargas", "email": "Camila@Example.com"},
            {"name": "Cy", "email": "cy@example.com"},          # already in People
            {"name": "Carla Araújo", "email": "carla@example.com"}]})
        self.addCleanup(self.srv.close)
        self.env = {"WHITEBOARD_CIRCLE_URL": self.srv.url}

    def people(self, who):
        return self.ok(self.call("list_people", extra_env=self.env, **who))

    def key(self, name, who=None):
        return [c["key"] for c in self.people(who or {})["circle"] if c["display_name"] == name][0]

    def add_from_circle(self, key, role="editor", who=None):
        return self.call("add_circle_member", "event", extra_env=self.env, payload={
            "board_id": self.board, "circle_key": key, "role": role}, **(MIA if who is None else who))

    def test_list_people_offers_circle_people_not_yet_listed(self):
        r = self.people({})
        self.assertTrue(r["circle_ok"])
        self.assertEqual([c["display_name"] for c in r["circle"]], ["Camila Vargas", "Carla Araújo"])
        self.assertEqual(r["circle"][0]["email"], "camila@example.com", "the admin sees the email")
        mia = self.people(MIA)
        self.assertEqual(sorted(mia["circle"][0]), ["display_name", "key"], "a manager never sees the email")
        self.assertEqual(mia["circle"][0]["key"], r["circle"][0]["key"])
        self.assertRegex(mia["circle"][0]["key"], r"^[0-9a-f]{16}$")

    def test_a_failing_circle_leaves_the_people_list(self):
        r = self.ok(self.call("list_people", extra_env={"WHITEBOARD_CIRCLE_URL": "http://127.0.0.1:9/x"}))
        self.assertEqual((r["circle"], r["circle_ok"]), ([], False))
        self.assertIn("Cy", [p["display_name"] for p in r["people"]])

    def test_adding_from_the_circle_joins_people_and_the_board(self):
        key = self.key("Camila Vargas", MIA)
        m = self.ok(self.add_from_circle(key, "viewer"))["member"]
        self.assertEqual((m["display_name"], m["role"], m["joined"]), ("Camila Vargas", "viewer", False))
        self.assertEqual(self.people_row("camila@example.com")[:4], (None, "Camila Vargas", 0, "circle"))
        self.assertNotIn("Camila Vargas", [c["display_name"] for c in self.people(MIA)["circle"]])
        again = self.ok(self.add_from_circle(key, "editor"))["member"]
        self.assertEqual((again["id"], again["role"]), (m["id"], "editor"), "one person, role changed")
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM people WHERE email = 'camila@example.com'")
                             .fetchone()[0], 1)
        # Camila opens Whiteboard: she is bound by email and sees the board.
        r = self.ok(self.call("list_boards", role="guest", email="camila@example.com", caller_id="user_cam"))
        self.assertEqual([b["role"] for b in r["boards"]], ["editor"])

    def test_wrong_keys_and_roles(self):
        self.assertEqual(self.add_from_circle("f" * 16).get("error"), "not_in_circle")
        self.assertEqual(self.add_from_circle("CAMILA").get("error"), "bad_input")
        self.assertEqual(self.add_from_circle(self.key("Carla Araújo"), "owner").get("error"), "bad_input")
        self.assertEqual(self.add_from_circle(self.key("Carla Araújo"), who=ANA).get("error"), "role_refused")
        self.assertIsNone(self.people_row("carla@example.com"), "a refused call adds nobody")

    def test_people_limit_holds(self):
        with self.db() as conn:
            conn.executemany("INSERT INTO people (email, display_name, source, added_at) VALUES (?, 'P', 'circle', 1)",
                             [("p%d@example.com" % i,) for i in range(1000 - 5)])
        self.assertEqual(self.add_from_circle(self.key("Carla Araújo")).get("error"), "limit_reached")
        self.assertIsNone(self.people_row("carla@example.com"))

    def test_names_are_cleaned_once_per_email_and_never_show_an_email_to_a_manager(self):
        srv = CircleServer({"people": [
            {"name": "Dana\tVélez\n", "email": "dana@example.com"},
            {"name": "Dana again", "email": "DANA@example.com"},       # the same email twice
            {"name": "", "email": "juan.ramirez@example.com"}]})      # no name
        self.addCleanup(srv.close)
        self.env = {"WHITEBOARD_CIRCLE_URL": srv.url}
        mia = self.people(MIA)["circle"]
        self.assertEqual([c["display_name"] for c in mia], ["DanaVélez", ""],
                         "control characters dropped, one row per email, no email part for a manager")
        admin = self.people({})["circle"]
        self.assertEqual([c["display_name"] for c in admin], ["DanaVélez", "juan.ramirez"])
        m = self.ok(self.add_from_circle(mia[1]["key"]))["member"]
        self.assertEqual(m["display_name"], "", "shown as \"No name yet\" until their first visit")
        self.assertEqual(self.ok(self.call("list_boards", role="guest", email="juan.ramirez@example.com",
                                           caller_id="user_jr", extra_env=self.env))["my_name"],
                         "Juan Ramirez", "named from the email on their first visit (issue #65)")


class AccessRequestTest(BoardCase):
    """A person in no Group asks for access, with an optional note; the admin and
    the Group managers see it in People and answer by adding them to a Group, or
    dismiss it (issue #81; it replaced #66's request to make boards)."""

    def people(self, **who):
        return {p["id"]: p for p in self.ok(self.call("list_people", **who))["people"]}

    def ask(self, note="", who=None):
        return self.ok(self.ev("request_access", {"note": note}, who or ANA))

    def test_a_guest_asks_and_the_admin_sees_it(self):
        before = self.ok(self.call("list_boards", **ANA))
        self.assertFalse(before["access_requested"])
        self.assertEqual(self.ok(self.call("list_boards"))["access_requests"], 0)
        self.assertTrue(self.ask("  Client X workshop  ")["requested"])
        self.assertTrue(self.ok(self.call("list_boards", **ANA))["access_requested"])
        admin = self.ok(self.call("list_boards"))
        self.assertEqual((admin["access_requests"], admin["access_requested"]), (1, False))
        ana = self.people()[self.pid("ana@example.com")]
        self.assertIsInstance(ana["access_requested_at"], int)
        self.assertEqual(ana["access_note"], "Client X workshop", "the note is trimmed")
        ben = self.people()[self.pid("ben@example.com")]
        self.assertEqual((ben["access_requested_at"], ben["access_note"]), (None, ""))

    def test_the_note_is_optional_and_short(self):
        self.assertTrue(self.ask("")["requested"])
        self.assertEqual(self.people()[self.pid("ana@example.com")]["access_note"], "")
        self.assertEqual(self.ev("request_access", {"note": "x" * 201}, ANA)["error"], "too_large")
        self.assertEqual(self.ev("request_access", {"note": 5}, ANA)["error"], "bad_input")
        self.assertEqual(self.ev("request_access", {"note": "a\x07b"}, ANA)["error"], "bad_input")
        self.assertEqual(self.ev("request_access", {}, ANA)["error"], "bad_input", "note is required, may be empty")
        self.assertTrue(self.ask("y" * 200)["requested"])

    def test_asking_again_keeps_the_first_time_and_replaces_the_note(self):
        self.ask("first")
        with self.db() as conn:
            conn.execute("UPDATE people SET access_requested_at = 5 WHERE email = 'ana@example.com'")
        self.ask("second")
        ana = self.people()[self.pid("ana@example.com")]
        self.assertEqual((ana["access_requested_at"], ana["access_note"]), (5, "second"))

    def test_joining_a_group_answers_the_request(self):
        self.ask("design")
        self.join("ana@example.com")
        r = self.ok(self.call("list_boards", **ANA))
        self.assertEqual((r["is_manager"], r["access_requested"]), (True, False))
        self.assertEqual(len(r["groups"]), 1, "the list now offers New board")
        self.ok(self.call("create_board", "event", payload={"name": "Mine"}, **ANA))
        # Leaving the Group later does not bring the old request back.
        self.ok(self.ev("remove_group_person", {"group_id": self.start_group(), "person_id": self.pid("ana@example.com")}))
        self.assertFalse(self.ok(self.call("list_boards", **ANA))["access_requested"])
        self.assertEqual(self.ok(self.call("list_boards"))["access_requests"], 0)
        ana = self.people()[self.pid("ana@example.com")]
        self.assertEqual((ana["access_requested_at"], ana["access_note"]), (None, ""))

    def test_a_rename_keeps_the_request(self):
        self.ask()
        self.ok(self.person("ana@example.com", "Ana T.", False))
        self.assertTrue(self.ok(self.call("list_boards", **ANA))["access_requested"])

    def test_the_admin_dismisses_and_the_guest_can_ask_again(self):
        self.ask("please")
        r = self.ok(self.ev("dismiss_access_request", {"person_id": self.pid("ana@example.com")}))["person"]
        self.assertEqual((r["access_requested_at"], r["access_note"]), (None, ""))
        self.assertIn("email", r, "the admin gets the full row")
        self.assertFalse(self.ok(self.call("list_boards", **ANA))["access_requested"])
        self.ok(self.ev("dismiss_access_request", {"person_id": self.pid("ana@example.com")}))  # safe to repeat
        self.ask()
        self.assertTrue(self.ok(self.call("list_boards", **ANA))["access_requested"])

    def test_dismiss_checks_inputs(self):
        for person_id, code in (("x", "bad_input"), ("Z" * 16, "not_found")):
            with self.subTest(person_id=person_id):
                self.assertEqual(self.ev("dismiss_access_request", {"person_id": person_id}).get("error"), code)

    def test_people_in_a_group_and_the_admin_have_nothing_to_ask(self):
        self.assertFalse(self.ok(self.ev("request_access", {"note": "x"}, MIA))["requested"])
        self.assertFalse(self.ok(self.ev("request_access", {"note": "x"}))["requested"])
        self.assertFalse(self.ok(self.call("list_boards", **MIA))["access_requested"])
        self.assertEqual(self.ok(self.call("list_boards"))["access_requests"], 0)

    def test_removing_the_person_removes_the_request(self):
        self.ask()
        self.ok(self.ev("remove_person", {"person_id": self.pid("ana@example.com")}))
        self.assertEqual(self.ok(self.call("list_boards"))["access_requests"], 0)

    def test_the_old_calls_still_work_for_one_release(self):
        # A GUI still open on 0.13.x sends request_manager and dismiss_manager_request.
        self.ask("kept")
        self.assertTrue(self.ok(self.ev("request_manager", {}, ANA))["requested"])
        r = self.ok(self.call("list_boards", **ANA))
        self.assertEqual((r["manager_requested"], r["access_requested"]), (True, True))
        ana = self.people()[self.pid("ana@example.com")]
        self.assertEqual(ana["access_note"], "kept", "the old call keeps a note already sent")
        self.assertEqual(ana["manager_requested_at"], ana["access_requested_at"])
        self.assertEqual(self.ok(self.call("list_boards"))["manager_requests"], 1)
        r = self.ok(self.ev("dismiss_manager_request", {"person_id": self.pid("ana@example.com")}))["person"]
        self.assertEqual((r["manager"], r["manager_requested_at"]), (False, None))
        self.assertFalse(self.ok(self.ev("request_manager", {}, MIA))["requested"])


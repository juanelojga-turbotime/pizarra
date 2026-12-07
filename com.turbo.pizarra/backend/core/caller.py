"""Who is calling, the People list, and roles (pizarra-backend.md, section 11).

The platform sets TRICK_CALLER_* from a signed token; the guest's screen cannot
fake them. TRICK_CALLER_ROLE=owner is the platform's word for the person who runs
the host's Pana: in Pizarra, the admin. The admin is on every board, is not in
`people` and is not a row in `members`.

A guest is found in `people` by email. Their first call adds their row, or binds
the row the admin added from the Circle, to their Pana user id. A board's owner is
`boards.owner_email`; everyone else's role is their `members` row.

hot.py imports this module, so it imports only what hot.py may (section 3).
"""
import os
import sqlite3
import time

from core import db
from core.errors import Fail
from core import limits

ADMIN_ID = "admin"
RANK = {"viewer": 1, "editor": 2, "owner": 3, "admin": 4}
SEEN_EVERY = 60  # seconds between seen_at writes


def read_caller(environ=None):
    env = os.environ if environ is None else environ
    role = env.get("TRICK_CALLER_ROLE", "")
    if role == "owner":
        return {"role": "owner", "id": ADMIN_ID, "email": None, "permission": None}
    if role == "guest":
        return {
            "role": "guest",
            "id": env.get("TRICK_CALLER_ID", ""),
            "email": env.get("TRICK_CALLER_EMAIL", ""),
            "permission": env.get("TRICK_CALLER_PERMISSION", ""),
        }
    raise Fail("no_caller", "The platform gave no caller role.")


def is_admin(caller):
    return caller["role"] == "owner"


def admin_only(caller):
    if not is_admin(caller):
        raise Fail("admin_only", "Only the admin can do this.")


def norm_email(email):
    return (email or "").strip().lower()


def guest_key(caller):
    """(email, caller id) of a guest, or no_caller if the platform left one out."""
    email, caller_id = norm_email(caller["email"]), caller["id"]
    if not email or not caller_id:
        raise Fail("no_caller", "The platform gave no caller id or email.")
    return email, caller_id


def admin_name(conn):
    return conn.execute("SELECT display_name FROM host WHERE id = 1").fetchone()[0]


PERSON = "SELECT email, caller_id, display_name, manager, seen_at FROM people WHERE email = ?"


def _mismatch():
    return Fail("identity_mismatch",
                "This email or this Pana account is already linked to someone else "
                "in the People list. Ask the admin.")


def person(conn, caller, touch=True):
    """The caller's row in the People list, made or bound on their first call.

    Answers {"email", "caller_id", "display_name", "manager"}. The admin gets a
    row of their own making: email None, manager True. With touch, seen_at is
    written at most once a minute; pull and sync pass touch=False, so polling
    never writes to `people`.
    """
    if is_admin(caller):
        return {"email": None, "caller_id": ADMIN_ID, "display_name": admin_name(conn),
                "manager": True}
    email, caller_id = guest_key(caller)
    now = int(time.time())
    row = conn.execute(PERSON, (email,)).fetchone()
    if row is None or row[1] is None:
        try:
            with db.Write(conn):
                row = conn.execute(PERSON, (email,)).fetchone()  # again, inside the lock
                if row is None:
                    count = conn.execute("SELECT COUNT(*) FROM people").fetchone()[0]
                    if count >= limits.MAX_PEOPLE:
                        raise Fail("limit_reached",
                                   "The People list has at most %d people." % limits.MAX_PEOPLE)
                    conn.execute(
                        "INSERT INTO people (email, caller_id, display_name, manager, source, "
                        "added_at, seen_at) VALUES (?, ?, '', 0, 'visit', ?, ?)",
                        (email, caller_id, now, now))
                elif row[1] is None:
                    conn.execute("UPDATE people SET caller_id = ?, seen_at = ? WHERE email = ?",
                                 (caller_id, now, email))
                row = conn.execute(PERSON, (email,)).fetchone()
        except sqlite3.IntegrityError:
            # This Pana user is already bound to another email in the list.
            raise _mismatch()
    found_email, bound, name, manager, seen = row
    if bound != caller_id:
        raise _mismatch()
    if touch and (seen is None or now - seen >= SEEN_EVERY):
        with db.Write(conn):
            conn.execute("UPDATE people SET seen_at = ? WHERE email = ?", (now, email))
    return {"email": found_email, "caller_id": bound, "display_name": name,
            "manager": bool(manager)}


def me(conn, caller, touch=True):
    """The caller's person, found once per call and kept on the caller."""
    if "person" not in caller:
        caller["person"] = person(conn, caller, touch)
    return caller["person"]


def board_role(conn, caller, board_id, allow_trash=False, touch=True):
    """The caller's role on a board: "admin", "owner", "editor" or "viewer", or a Fail.

    A guest asking about a board they are not on gets not_member, whether or not
    the board exists, so a guest learns nothing about the host's other boards.
    """
    row = conn.execute("SELECT deleted_at, owner_email FROM boards WHERE id = ?",
                       (board_id,)).fetchone()
    if is_admin(caller):
        if row is None:
            raise Fail("not_found", "There is no such board.")
        role = "admin"
    else:
        email = me(conn, caller, touch)["email"]
        member = conn.execute(
            "SELECT role FROM members WHERE board_id = ? AND email = ?",
            (board_id, email)).fetchone() if row is not None else None
        if member is None:
            raise Fail("not_member", "You are not a member of this board.")
        role = "owner" if row[1] == email else member[0]
    if row[0] is not None and not allow_trash:
        raise Fail("board_in_trash", "This board is in Trash.")
    return role


def need(role, minimum):
    if RANK[role] < RANK[minimum]:
        raise Fail("role_refused", "Your role on this board does not allow this.")


def need_manager(conn, caller):
    """Managers and the admin only."""
    if not me(conn, caller)["manager"]:
        raise Fail("not_manager", "Only a manager or the admin can do this.")

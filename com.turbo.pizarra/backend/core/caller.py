"""Who is calling, the People list, and roles (whiteboard-backend.md, section 11).

The platform sets TRICK_CALLER_* from a signed token; the guest's screen cannot
fake them. TRICK_CALLER_ROLE=owner is the platform's word for the person who runs
the host's Pana: in Whiteboard, the Host owner, always an admin. The Host owner
is on every board, is not in `people` and is not a row in `members`.

Other admins (issue #122) are `people` rows with admin = 1. `me()` marks the
caller as an admin once their row is found, so is_admin() is true for them from
then on in the call; is_host_owner() is the check for code that relies on the
Host owner having no People row.

A guest is found in `people` by their Pana user id. On their first call the
email matches the row the admin added from the Circle and binds it to that user
id, or a new row is added; after that the email plays no part. A guest is
never asked for a name (issue #65): the row gets one when it is made or bound,
from the host's Circle when app.py can read it, else from the email (email_name).
Calls name a
person by `people.id`. A board's owner is `boards.owner_id`; everyone else's
role is their `members` row. A Group manager who is not the owner gets the role
"group_manager" on every board of their Group (issue #76), ranked like owner.

hot.py imports this module, so it imports only what hot.py may (section 3).
"""
import os
import re
import sqlite3
import time

from core import db
from core.errors import Fail
from core import limits

ADMIN_ID = "admin"
RANK = {"viewer": 1, "editor": 2, "owner": 3, "group_manager": 3, "admin": 4}
SEEN_EVERY = 60  # seconds between seen_at writes


def read_caller(environ=None):
    env = os.environ if environ is None else environ
    role = env.get("TRICK_CALLER_ROLE", "")
    if role == "owner":
        return {"role": "owner", "id": ADMIN_ID, "email": None, "permission": None, "admin": True}
    if role == "guest":
        return {
            "role": "guest",
            "id": env.get("TRICK_CALLER_ID", ""),
            "email": env.get("TRICK_CALLER_EMAIL", ""),
            "permission": env.get("TRICK_CALLER_PERMISSION", ""),
            "admin": False,  # set by me() when the person's row says so
        }
    raise Fail("no_caller", "The platform gave no caller role.")


def is_host_owner(caller):
    """The person who runs the host's Pana. Always an admin; has no People row."""
    return caller["role"] == "owner"


def is_admin(caller):
    """The Host owner, or a guest whose People row says admin (issue #122). For a
    guest this is true only once me() has found their row; run() and
    board_role() see to that before any check."""
    return is_host_owner(caller) or bool(caller.get("admin"))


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


def email_name(email):
    """A name made from the email's local part, for a guest the Circle does not
    name: "camila.rojas+x@pana.com" is "Camila Rojas". Never empty for a real
    email; at most MAX_DISPLAY_NAME characters."""
    local = norm_email(email).split("@")[0].split("+")[0]
    words = [w.capitalize() for w in re.split(r"[._\-]+", local) if w]
    return (" ".join(words) or local)[:limits.MAX_DISPLAY_NAME]


def admin_name(conn):
    return conn.execute("SELECT display_name FROM host WHERE id = 1").fetchone()[0]


PERSON = "SELECT id, email, caller_id, display_name, seen_at, admin FROM people WHERE "


def _mismatch():
    return Fail("identity_mismatch",
                "The person in the People list with this email is already linked to "
                "another Pana user. Ask the admin.")


def _bind(conn, email, caller_id, now, name):
    """The first call of a Pana user not yet in the list: bind the row the admin
    added from the Circle (matched by email), or add a visit row. `name` (from
    the Circle, else email_name) goes only into a row that has no name yet."""
    try:
        with db.Write(conn):
            row = conn.execute(PERSON + "caller_id = ?", (caller_id,)).fetchone()  # again, inside the lock
            if row is not None:
                return row
            row = conn.execute(PERSON + "email = ?", (email,)).fetchone()
            if row is None:
                count = conn.execute("SELECT COUNT(*) FROM people").fetchone()[0]
                if count >= limits.MAX_PEOPLE:
                    raise Fail("limit_reached",
                               "The People list has at most %d people." % limits.MAX_PEOPLE)
                conn.execute(
                    "INSERT INTO people (id, email, caller_id, display_name, manager, source, "
                    "added_at, seen_at) VALUES (?, ?, ?, ?, 0, 'visit', ?, ?)",
                    (db.new_id(), email, caller_id, name, now, now))
            elif row[2] is None:
                conn.execute("UPDATE people SET caller_id = ?, seen_at = ?, "
                             "display_name = CASE WHEN display_name = '' THEN ? ELSE display_name END "
                             "WHERE email = ?", (caller_id, now, name, email))
            else:
                # The email's row is already another Pana user's.
                raise _mismatch()
            return conn.execute(PERSON + "caller_id = ?", (caller_id,)).fetchone()
    except sqlite3.IntegrityError:
        raise _mismatch()


def person(conn, caller, touch=True, name_for=None):
    """The caller's row in the People list, made or bound on their first call.

    A guest is found by their Pana user id (TRICK_CALLER_ID). Only when that
    user is not in the list yet does the email count: it binds the row the
    admin added from the Circle, or a new visit row is added. After that the
    email is never read again, so a changed Pana email keeps the same person.

    Answers {"id", "email", "caller_id", "display_name", "admin"}. The Host owner
    gets a row of their own making: id and email None. `people.manager` is not read since
    0.14.0: Groups decide who creates boards (issue #76). With touch,
    seen_at is written at most once a minute; pull and sync pass touch=False,
    so polling never writes to `people`.

    name_for(email) names a guest whose row is new or has no name yet: app.py
    passes a Circle lookup that never fails. Without it (hot.py) the name is
    email_name, and a nameless old row is left for the next app.py call.
    """
    if is_host_owner(caller):
        return {"id": None, "email": None, "caller_id": ADMIN_ID,
                "display_name": admin_name(conn), "admin": True}
    email, caller_id = guest_key(caller)
    now = int(time.time())
    row = conn.execute(PERSON + "caller_id = ?", (caller_id,)).fetchone()
    if row is None:
        # Named before the write lock: the Circle is a network read.
        row = _bind(conn, email, caller_id, now, _name(name_for, email))
    person_id, found_email, bound, name, seen, admin = row
    if not name and name_for is not None:
        # A guest who came before issue #65 and never typed a name.
        name = _name(name_for, found_email or email)
        with db.Write(conn):
            conn.execute("UPDATE people SET display_name = ? WHERE id = ? AND display_name = ''",
                         (name, person_id))
    if touch and (seen is None or now - seen >= SEEN_EVERY):
        with db.Write(conn):
            conn.execute("UPDATE people SET seen_at = ? WHERE id = ?", (now, person_id))
    return {"id": person_id, "email": found_email, "caller_id": bound, "display_name": name,
            "admin": bool(admin)}


def _name(name_for, email):
    return ((name_for(email) if name_for else "") or email_name(email))[:limits.MAX_DISPLAY_NAME]


def me(conn, caller, touch=True, name_for=None):
    """The caller's person, found once per call and kept on the caller. A guest
    whose row says admin is an admin for the rest of the call (issue #122)."""
    if "person" not in caller:
        caller["person"] = person(conn, caller, touch, name_for)
        mark_admin(caller)
    return caller["person"]


def look_up_admin(conn, caller):
    """For a call that skips the People row (overview, probe): marks a guest as an
    admin from their row, if they have one, without adding or binding it."""
    if not is_host_owner(caller) and caller.get("id"):
        row = conn.execute("SELECT admin FROM people WHERE caller_id = ?", (caller["id"],)).fetchone()
        caller["admin"] = bool(row and row[0])


def mark_admin(caller):
    """Sets caller["admin"] from the person found by me(). The Host owner always is."""
    caller["admin"] = is_host_owner(caller) or bool(caller["person"].get("admin"))


# One indexed query per call: the board, the caller's members row and, when they
# manage the board's Group, their group_people row (whiteboard-backend.md, section 11).
ROLE_OF = ("SELECT b.deleted_at, b.owner_id, m.role, gp.person_id IS NOT NULL FROM boards b "
           "LEFT JOIN members m ON m.board_id = b.id AND m.person_id = ? "
           "LEFT JOIN group_people gp ON gp.group_id = b.group_id AND gp.person_id = ? AND gp.manager = 1 "
           "WHERE b.id = ?")


def board_role(conn, caller, board_id, allow_trash=False, touch=True):
    """The caller's role on a board: "admin", "owner", "group_manager", "editor"
    or "viewer", or a Fail.

    The owner is "owner". A manager of the board's Group is "group_manager", even
    with a members row as editor or viewer: being added never takes rights away.
    Anyone else is their members row. A guest who is none of these gets
    not_member, whether or not the board exists, so a guest learns nothing about
    the host's other boards.
    """
    if not is_host_owner(caller):
        me(conn, caller, touch)  # finds the guest, so a marked admin counts (hot.py too)
    if is_admin(caller):
        row = conn.execute("SELECT deleted_at FROM boards WHERE id = ?", (board_id,)).fetchone()
        if row is None:
            raise Fail("not_found", "There is no such board.")
        role = "admin"
    else:
        person_id = me(conn, caller, touch)["id"]
        row = conn.execute(ROLE_OF, (person_id, person_id, board_id)).fetchone()
        if row is None:
            raise Fail("not_member", "You are not a member of this board.")
        deleted_at, owner_id, member_role, manages = row
        if owner_id is not None and owner_id == person_id:
            role = "owner"
        elif manages:
            role = "group_manager"
        elif member_role is not None:
            role = member_role
        else:
            raise Fail("not_member", "You are not a member of this board.")
    if row[0] is not None and not allow_trash:
        raise Fail("board_in_trash", "This board is in Trash.")
    return role


def need(role, minimum):
    if RANK[role] < RANK[minimum]:
        raise Fail("role_refused", "Your role on this board does not allow this.")


def my_groups(conn, caller):
    """The caller's Groups by name: [(id, name, manager)]. Every Group for the
    admin, with manager True. Empty for a person in no Group."""
    if is_admin(caller):
        rows = conn.execute("SELECT id, name, 1 FROM groups ORDER BY name COLLATE NOCASE, id").fetchall()
    else:
        rows = conn.execute("SELECT g.id, g.name, gp.manager FROM groups g "
                            "JOIN group_people gp ON gp.group_id = g.id AND gp.person_id = ? "
                            "ORDER BY g.name COLLATE NOCASE, g.id", (me(conn, caller)["id"],)).fetchall()
    return [(i, n, bool(m)) for i, n, m in rows]


def manages_a_group(conn, caller):
    """The admin, or a manager of at least one Group."""
    if is_admin(caller):
        return True
    return conn.execute("SELECT 1 FROM group_people WHERE person_id = ? AND manager = 1 LIMIT 1",
                        (me(conn, caller)["id"],)).fetchone() is not None

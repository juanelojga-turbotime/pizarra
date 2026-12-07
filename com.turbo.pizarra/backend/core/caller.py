"""Who is calling, and their role on a board (pizarra-backend.md, section 11).

The platform sets TRICK_CALLER_* from a signed token; the guest's screen cannot
fake them. The host (TRICK_CALLER_ROLE=owner) is an editor on every board and is
not a row in `members`. A guest is found by email, and their Pana user id is bound
to that row on their first call to the board.
"""
import os

from core import db
from core.errors import Fail

HOST_ID = "host"
RANK = {"viewer": 1, "editor": 2}


def read_caller(environ=None):
    env = os.environ if environ is None else environ
    role = env.get("TRICK_CALLER_ROLE", "")
    if role == "owner":
        return {"role": "owner", "id": HOST_ID, "email": None, "permission": None}
    if role == "guest":
        return {
            "role": "guest",
            "id": env.get("TRICK_CALLER_ID", ""),
            "email": env.get("TRICK_CALLER_EMAIL", ""),
            "permission": env.get("TRICK_CALLER_PERMISSION", ""),
        }
    raise Fail("no_caller", "The platform gave no caller role.")


def is_host(caller):
    return caller["role"] == "owner"


def host_only(caller):
    if not is_host(caller):
        raise Fail("host_only", "Only the host can do this.")


def norm_email(email):
    return (email or "").strip().lower()


def guest_key(caller):
    """(email, caller id) of a guest, or no_caller if the platform left one out."""
    email, caller_id = norm_email(caller["email"]), caller["id"]
    if not email or not caller_id:
        raise Fail("no_caller", "The platform gave no caller id or email.")
    return email, caller_id


def board_role(conn, caller, board_id, allow_trash=False):
    """The caller's role on a board ("editor" or "viewer"), or a Fail.

    A guest asking about a board they are not on gets not_member, whether or not
    the board exists, so a guest learns nothing about the host's other boards.
    """
    row = conn.execute("SELECT deleted_at FROM boards WHERE id = ?", (board_id,)).fetchone()
    if is_host(caller):
        if row is None:
            raise Fail("not_found", "There is no such board.")
        role = "editor"
    else:
        email, caller_id = guest_key(caller)
        member = conn.execute(
            "SELECT caller_id, role FROM members WHERE board_id = ? AND email = ?",
            (board_id, email)).fetchone() if row is not None else None
        if member is None:
            raise Fail("not_member", "You are not a member of this board.")
        bound, role = member
        if bound is None:
            with db.Write(conn):
                conn.execute(
                    "UPDATE members SET caller_id = ? WHERE board_id = ? AND email = ? AND caller_id IS NULL",
                    (caller_id, board_id, email))
                bound = conn.execute(
                    "SELECT caller_id FROM members WHERE board_id = ? AND email = ?",
                    (board_id, email)).fetchone()[0]
        if bound != caller_id:
            raise Fail("identity_mismatch",
                       "Another Pana account is linked to this email on this board.")
    if row[0] is not None and not allow_trash:
        raise Fail("board_in_trash", "This board is in Trash.")
    return role


def need(role, minimum):
    if RANK[role] < RANK[minimum]:
        raise Fail("role_refused", "Your role on this board does not allow this.")

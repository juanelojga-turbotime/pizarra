"""The dispatcher for every call except pull and sync (whiteboard-backend.md, section 3).

scripts/run.sh starts it as `python3 -I backend/app.py <name>`. One function per
call. main() reads the caller, runs the call, and prints one JSON document with
exit 0, whatever happens. Tracebacks go to stderr, which only the server log sees.
"""
import base64
import binascii
import hashlib
import json
import os
import re
import sqlite3
import sys
import time
import traceback

# -I leaves the script's own folder off sys.path, so add it for `core`.
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from core import clock, db, groups, housekeeping as hk, limits, presence, readtext, votes  # noqa: E402
from core.caller import (ADMIN_ID, admin_name, admin_only, board_role, is_admin, is_host_owner,  # noqa: E402
                         look_up_admin, manages_a_group, me, my_groups, need, norm_email, read_caller)
from core.errors import Fail, check_text, internal  # noqa: E402
from core.inputs import (board_id_of, is_board_id, is_element_id, loads, param, payload,  # noqa: E402
                         person_id_of, version_of)
from core.model import element_out, join  # noqa: E402

TRICK_DIR = os.path.dirname(HERE)
SLOW_SECONDS = 1.0


# ---- calls ----

def manifest_version():
    try:
        with open(os.path.join(TRICK_DIR, "manifest.json"), encoding="utf-8") as f:
            return json.load(f).get("version", "unknown")
    except (OSError, ValueError):
        return "unknown"


def overview(caller):
    """Cheap health check for Backstage. Admin only. Must answer on a fresh install."""
    admin_only(caller)
    conn = db.connect()
    try:
        boards = conn.execute(
            "SELECT COUNT(*) FROM boards WHERE deleted_at IS NULL").fetchone()[0]
        elements = conn.execute(
            "SELECT COUNT(*) FROM elements WHERE deleted = 0").fetchone()[0]
        schema = db.user_version(conn)
    finally:
        conn.close()
    size = 0
    for suffix in ("", "-wal"):
        try:
            size += os.path.getsize(db.db_path() + suffix)
        except OSError:
            pass
    return {"trick": "com.turbo.pizarra", "version": manifest_version(),
            "schema_version": schema, "boards": boards, "elements": elements,
            "db_bytes": size}


def env_sizes():
    """Sizes only. The environment holds the server's secrets, so no value leaves."""
    total, largest, largest_is_trick = 0, 0, False
    for key, value in os.environb.items():
        size = len(key) + len(value) + 2  # "KEY=VALUE\0"
        total += size
        if size > largest:
            largest, largest_is_trick = size, key.startswith(b"TRICK_")
    names = sorted(k for k in os.environ if k.startswith("TRICK_"))
    return {"env_bytes": total, "env_vars": len(os.environb),
            "largest_var_bytes": largest, "largest_var_is_trick": largest_is_trick,
            "trick_vars": names}


def probe(caller):
    """What the platform gives this call. Any caller: a guest must see their own values.
    The database and data folder are read last and their failures are reported, not
    raised, so the caller values still come back when storage is the problem."""
    schema, db_error = None, None
    try:
        conn = db.connect()
        try:
            schema = db.user_version(conn)
        finally:
            conn.close()
    except Exception as err:  # reported to the probe screen, never raised
        db_error = type(err).__name__
        traceback.print_exc(file=sys.stderr)
    try:
        with open(os.path.join(db.data_dir(), "install.json"), encoding="utf-8") as f:
            install = json.load(f)
    except (OSError, ValueError, RuntimeError):
        install = None
    out = {
        "role": caller["role"],
        "caller_id": caller["id"],
        "caller_email": caller["email"],
        "caller_permission": caller["permission"],
        "trick_id": os.environ.get("TRICK_ID"),
        "version": manifest_version(),
        "python": sys.version.split()[0],
        "sqlite": sqlite3.sqlite_version,
        "schema_version": schema,
        "db_error": db_error,
        "install": install,
        "time": int(time.time()),
    }
    out.update(env_sizes())
    if is_admin(caller):
        out["app_support"] = os.environ.get("TRICK_APP_SUPPORT")
    return out


def probe_echo(caller):
    """Answers the length of one string field. Step 1 uses it to find the real cap."""
    raw = os.environ.get("TRICK_PAYLOAD_TEXT")
    if raw is None:
        raise Fail("bad_input", "text is missing.")
    try:
        text = json.loads(raw)
    except ValueError:
        raise Fail("bad_input", "text is not JSON.")
    if not isinstance(text, str):
        raise Fail("bad_input", "text must be a string.")
    return {"length": len(text), "encoded_bytes": len(raw.encode("utf-8"))}


# ---- inputs (whiteboard-backend.md, section 3, "Reading inputs") ----

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def email_of(value):
    if not isinstance(value, str):
        raise Fail("bad_input", "email must be a string.")
    email = norm_email(value)
    if len(email) > limits.MAX_EMAIL or not EMAIL.match(email):
        raise Fail("bad_input", "email is not an email address.")
    return email


def role_of(value):
    if value not in ("editor", "viewer"):
        raise Fail("bad_input", "role must be editor or viewer.")
    return value


# ---- boards and members (whiteboard-backend.md, section 10) ----

UPDATED_AT = ("COALESCE((SELECT MAX(e.updated_at) FROM elements e WHERE e.board_id = b.id), "
              "b.created_at)")


def board_row(id_, name, role, updated_at, element_count, group_id=None, group_name=None,
              thumb_version=None, board_version=0):
    """A board for the list. thumb_version: the Board version of its stored
    thumbnail, or None (issue #117); the list fetches the picture by it.
    board_version: the board's own Board version (issue #175), so the list
    knows when the picture is out of date."""
    return {"id": id_, "name": name, "role": role, "updated_at": updated_at,
            "element_count": element_count, "group_id": group_id, "group_name": group_name,
            "thumb_version": thumb_version, "board_version": board_version}


# The Members of the boards not in Trash, with each board's owner, for the
# board cards' Member row (issue #115). The admin's form reads every board; a
# guest's (GUEST_SEES) only the boards list_boards returns them.
CARD_MEMBERS = ("SELECT m.board_id, p.id, p.display_name, m.role, p.caller_id, b.owner_id, p.email "
                "FROM members m JOIN people p ON p.id = m.person_id "
                "JOIN boards b ON b.id = m.board_id WHERE b.deleted_at IS NULL")

ROLE_ORDER = {"owner": 0, "editor": 1, "viewer": 2}


def card_members(rows, me_id):
    """{board id: [{"name", "color"}]}: each board's Members without the caller,
    the Owner first, then Editors, then Viewers, each by name. The Admin and
    Group managers are not in the members table unless added, so they never
    show. The colour is the person's own colour, from their email, as the
    members panel, People and "Who is here" give it (person_color)."""
    by_board = {}
    for board_id, pid, name, role, caller_id, owner_id, email in rows:
        if pid == me_id:
            continue
        rank = ROLE_ORDER["owner" if pid == owner_id else role]
        by_board.setdefault(board_id, []).append(
            (rank, (name or "").lower(), pid, {"name": name or "", "color": person_color(caller_id or pid, email)}))
    return {b: [m for *_, m in sorted(ms, key=lambda x: x[:3])] for b, ms in by_board.items()}


def or_none(name):
    return name or None


# A list_boards row: the board, the caller's role on it, its Group, the
# Board version of its thumbnail and the board's own Board version.
BOARD_ROW = ("SELECT b.id, b.name, %s, " + UPDATED_AT + ", b.element_count, b.group_id, g.name, "
             "t.board_version, b.version FROM boards b LEFT JOIN groups g ON g.id = b.group_id "
             "LEFT JOIN thumbnails t ON t.board_id = b.id ")

# A guest sees board b when they are a Member of it or manage its Group (:p is
# their person id). The same rule as GUEST_BOARDS, as one condition.
GUEST_SEES = ("(EXISTS (SELECT 1 FROM members sm WHERE sm.board_id = b.id AND sm.person_id = :p) "
              "OR EXISTS (SELECT 1 FROM group_people sg WHERE sg.group_id = b.group_id "
              "AND sg.person_id = :p AND sg.manager = 1))")

# The boards a guest sees (issue #76): those they are a member of, and every
# board of the Groups they manage. Their role is as board_role gives it.
GUEST_BOARDS = (BOARD_ROW % "CASE WHEN b.owner_id = :p THEN 'owner' WHEN gp.person_id IS NOT NULL "
                "THEN 'group_manager' ELSE m.role END" +
                "LEFT JOIN members m ON m.board_id = b.id AND m.person_id = :p "
                "LEFT JOIN group_people gp ON gp.group_id = b.group_id AND gp.person_id = :p AND gp.manager = 1 "
                "WHERE b.deleted_at IS NULL AND (m.person_id IS NOT NULL OR gp.person_id IS NOT NULL)")

# People with an open access request: in no Group, request not cleared (issue #81).
WAITING = ("SELECT COUNT(*) FROM people p WHERE p.access_requested_at IS NOT NULL "
           "AND NOT EXISTS (SELECT 1 FROM group_people gp WHERE gp.person_id = p.id)")


def list_boards(caller):
    """Boards the caller sees, not in Trash: every board for the admin; for a
    guest, the boards they are a member of and every board of the Groups they
    manage. Each with its Group and its Members without the caller
    (card_members). A guest's first call adds them to the People
    list (in run(), before this)."""
    with db.Opened() as conn:
        mine = me(conn, caller)
        admin = is_admin(caller)
        if admin:
            rows = conn.execute(BOARD_ROW % "'admin'" + "WHERE b.deleted_at IS NULL").fetchall()
        else:
            rows = conn.execute(GUEST_BOARDS, {"p": mine["id"]}).fetchall()
        groups_in = my_groups(conn, caller)
        manager = any(m for _, _, m in groups_in)
        name_of_admin = admin_name(conn)
        if admin:
            member_rows = conn.execute(CARD_MEMBERS).fetchall()
        else:
            member_rows = conn.execute(CARD_MEMBERS + " AND " + GUEST_SEES, {"p": mine["id"]}).fetchall()
        members = card_members(member_rows, mine["id"])
        in_trash = conn.execute("SELECT COUNT(*) FROM boards b WHERE " + TRASH_OF[admin],
                                trash_args(conn, caller)).fetchone()[0]
        requests = conn.execute(WAITING).fetchone()[0] if admin or manager else 0
        requested = False
        if not admin and not groups_in:
            requested = conn.execute("SELECT access_requested_at IS NOT NULL FROM people WHERE id = ?",
                                     (mine["id"],)).fetchone()[0] == 1
    boards = [dict(board_row(*r), members=members.get(r[0], [])) for r in rows]
    boards.sort(key=lambda b: (-b["updated_at"], b["name"].lower(), b["id"]))
    return {"boards": boards, "is_admin": admin, "is_host_owner": is_host_owner(caller),
            "groups": [{"id": i, "name": n, "manager": m} for i, n, m in groups_in],
            "admin_name": or_none(name_of_admin), "my_name": or_none(mine["display_name"]),
            "my_id": mine["id"],
            "in_trash": in_trash, "access_requested": requested, "access_requests": requests,
            # For one Release, for a GUI still open on 0.13.x: whoever is in a
            # Group may create boards, as a manager could.
            "is_manager": admin or bool(groups_in), "manager_requested": requested,
            "manager_requests": requests,
            "version": manifest_version()}


def get_board(caller):
    """One page of live elements, by id. The first page (empty cursor) carries the
    board's name, the caller's role and as_of, the board version to pull from
    after the last page. Each page stays under about MAX_REPLY_BYTES."""
    board_id = board_id_of(param("board_id"))
    cursor = param("cursor")
    if cursor and not is_element_id(cursor):
        raise Fail("bad_input", "cursor is not an element id.")
    with db.Opened() as conn:
        role = board_role(conn, caller, board_id)
        # One read transaction, so as_of and the page come from one WAL snapshot.
        conn.execute("BEGIN")
        try:
            name, as_of = conn.execute(
                "SELECT name, version FROM boards WHERE id = ?", (board_id,)).fetchone()
            rows = conn.execute(
                "SELECT id, type, data, z, version, updated_by, via, deleted FROM elements "
                "WHERE board_id = ? AND deleted = 0 AND id > ? ORDER BY id",
                (board_id, cursor))
            elements, size, next_cursor = [], 2000, None
            for row in rows:
                el = element_out(*row)
                el_size = len(json.dumps(el, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) + 1
                if elements and size + el_size > limits.MAX_REPLY_BYTES:
                    next_cursor = elements[-1]["id"]
                    break
                elements.append(el)
                size += el_size
            rows.close()
        finally:
            conn.execute("COMMIT")
    return {"board": {"id": board_id, "name": name}, "role": role, "as_of": as_of,
            "elements": elements, "next_cursor": next_cursor}


def read_board_text(caller):
    """The board as plain text, for a Pana (core/readtext.py). `version` is the
    board version it was read at, to send as since_version in a later sync;
    `bounds` is the box around the content, to place a recipe beside it."""
    board_id = board_id_of(param("board_id"))
    with db.Opened() as conn:
        role = board_role(conn, caller, board_id)
        conn.execute("BEGIN")
        try:
            name, version = conn.execute(
                "SELECT name, version FROM boards WHERE id = ?", (board_id,)).fetchone()
            elements = [join(*row) for row in conn.execute(
                "SELECT id, type, z, data FROM elements WHERE board_id = ? AND deleted = 0",
                (board_id,))]
            vote = votes.state(conn, board_id, caller, role)
        finally:
            conn.execute("COMMIT")
    text, truncated = readtext.board_text(name, elements, vote)
    return {"board": {"id": board_id, "name": name}, "role": role, "version": version,
            "bounds": readtext.bounds(elements), "text": text, "truncated": truncated}


# `manager`, kept one Release for a GUI still open on 0.13.x: manages any Group.
MANAGES = "EXISTS (SELECT 1 FROM group_people gp WHERE gp.person_id = p.id AND gp.manager = 1)"

MEMBERS = ("SELECT p.id, p.display_name, m.role, " + MANAGES + ", p.caller_id IS NOT NULL, p.email "
           "FROM members m JOIN people p ON p.id = m.person_id WHERE m.board_id = ?")


def person_color(person_id, email):
    """A person's own colour, the one presence gives them (before a board's
    collision shift): from their email, so it is the same on every screen."""
    return presence.color_of(presence.color_key(person_id, email))


def member_out(person_id, name, role, manager, joined, owner_id, email=None):
    """One member row. No email: the screen names people, it never shows an
    email; `color` comes from it."""
    owner = person_id == owner_id
    return {"admin": False, "owner": owner, "id": person_id, "display_name": name,
            "role": "owner" if owner else role, "manager": bool(manager), "joined": bool(joined),
            "color": person_color(person_id, email)}


# The managers of a board's Group: fixed rows in the members panel (issue #78).
GROUP_MANAGERS = ("SELECT p.id, p.display_name, p.caller_id IS NOT NULL, g.name, p.email FROM boards b "
                  "JOIN groups g ON g.id = b.group_id "
                  "JOIN group_people gp ON gp.group_id = b.group_id AND gp.manager = 1 "
                  "JOIN people p ON p.id = gp.person_id WHERE b.id = ?")


def list_members(caller):
    """The admin row first, then the board's Group managers other than the owner
    (fixed rows, `group_manager` true, `member` when they also have a members
    row, which then is not listed again but shows as `member_role`; issue #78),
    then the owner, then the
    other members by display name. Names and joined come from the People list;
    `manager`, kept one Release, is "manages a Group". `me` is the caller's
    person id, or "admin" for the Host owner (another admin has a person id)."""
    board_id = board_id_of(param("board_id"))
    with db.Opened() as conn:
        board_role(conn, caller, board_id)
        owner_id = board_owner(conn, board_id)
        name_of_admin = admin_name(conn)
        rows = conn.execute(MEMBERS, (board_id,)).fetchall()
        mine = None if is_host_owner(caller) else me(conn, caller)["id"]
        managers = conn.execute(GROUP_MANAGERS, (board_id,)).fetchall()
    on_board = {r[0]: r[2] for r in rows}
    by_name = lambda m: (m["display_name"].lower(), m["id"])  # noqa: E731
    fixed = sorted(({"admin": False, "owner": False, "group_manager": True, "id": pid,
                     "display_name": name, "group_name": group, "role": "group_manager",
                     "manager": True, "joined": bool(joined), "member": pid in on_board,
                     "member_role": on_board.get(pid), "color": person_color(pid, email)}
                    for pid, name, joined, group, email in managers if pid != owner_id), key=by_name)
    shown = {m["id"] for m in fixed}
    others = [member_out(*r[:5], owner_id, email=r[5]) for r in rows if r[0] not in shown]
    owner = [m for m in others if m["owner"]]
    rest = sorted((m for m in others if not m["owner"]), key=by_name)
    admin_row = {"admin": True, "owner": owner_id is None, "id": None,
                 "display_name": name_of_admin, "role": "admin", "manager": True, "joined": True,
                 "color": presence.color_of(ADMIN_ID)}
    return {"members": [admin_row] + fixed + owner + rest, "me": "admin" if mine is None else mine}


def group_named(conn, group_id):
    return conn.execute("SELECT name FROM groups WHERE id = ?", (group_id,)).fetchone()[0]


def board_group(conn, caller, value):
    """The Group a new board goes to (create_board, duplicate_board). A guest must
    be in it (not_in_group). An empty value is the caller's first Group by name
    (their one Group, mostly): the GUI has no Group picker until issue #78, so a
    person in several Groups can still create boards. The admin's empty value is
    the first Group of all by name, and on a host with no Group at all the
    starting Group is made. Inside db.Write."""
    if value != "":
        group_id = group_id_of(value)
        if is_admin(caller):
            group_exists(conn, group_id)
        elif conn.execute("SELECT 1 FROM group_people WHERE group_id = ? AND person_id = ?",
                          (group_id, me(conn, caller)["id"])).fetchone() is None:
            raise Fail("not_in_group", "You are not in this Group, so you can't create a board in it.")
        return group_id
    mine = my_groups(conn, caller)
    if is_admin(caller):
        return mine[0][0] if mine else groups.start_group(conn)
    if not mine:
        raise Fail("not_in_group", "You are not in any Group, so you can't create boards. Ask the admin.")
    return mine[0][0]


def group_id_param():
    """group_id as sent: a Group id, or empty for the default. A missing field
    (a GUI tab or a Pana still on 0.13.x) counts as empty."""
    if os.environ.get("TRICK_PAYLOAD_GROUP_ID") is None:
        return ""
    value = payload("group_id")
    if value == "":
        return ""
    if not isinstance(value, str):
        raise Fail("bad_input", "group_id must be a string.")
    return value


def create_board(caller):
    """A new empty board in a Group, owned by the caller. A member of that Group,
    or the admin (issue #76)."""
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    wanted = group_id_param()
    now = int(time.time())
    with db.Opened() as conn:
        owner = None if is_host_owner(caller) else me(conn, caller)
        with db.Write(conn):
            group_id = board_group(conn, caller, wanted)
            board_id = db.new_id()
            # owner_email stays in step with owner_id, so 0.2.1 can still read it.
            conn.execute("INSERT INTO boards (id, name, created_at, owner_id, owner_email, group_id) "
                         "VALUES (?, ?, ?, ?, ?, ?)", (board_id, name, now, owner and owner["id"],
                                                       owner and owner["email"], group_id))
            if owner is not None:
                conn.execute("INSERT INTO members (board_id, email, person_id, display_name, role) "
                             "VALUES (?, ?, ?, '', 'editor')", (board_id, owner["email"], owner["id"]))
            group_name = group_named(conn, group_id)
    return {"board": board_row(board_id, name, "admin" if owner is None else "owner", now, 0,
                               group_id, group_name)}


def rename_board(caller):
    board_id = board_id_of(payload("board_id"))
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            conn.execute("UPDATE boards SET name = ? WHERE id = ?", (name, board_id))
    return {"board": {"id": board_id, "name": name}}


# ---- board thumbnails (whiteboard-backend.md, section 10, "Thumbnails"; issue #117) ----

# The first bytes of the two formats a thumbnail may have.
def thumb_type(data):
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    return None


def thumb_image(value):
    """(bytes, type) from save_thumbnail's base64 image, or None for an empty
    one (clear the picture). Refuses an image over MAX_THUMB_BYTES, and anything
    that is not WebP or JPEG."""
    if not isinstance(value, str):
        raise Fail("bad_input", "image is not a string.")
    if value == "":
        return None
    if len(value) > (limits.MAX_THUMB_BYTES + 2) // 3 * 4:
        raise Fail("too_large", "The thumbnail is larger than %d bytes." % limits.MAX_THUMB_BYTES)
    try:
        data = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        raise Fail("bad_input", "image is not base64.")
    if len(data) > limits.MAX_THUMB_BYTES:
        raise Fail("too_large", "The thumbnail is larger than %d bytes." % limits.MAX_THUMB_BYTES)
    kind = thumb_type(data)
    if kind is None:
        raise Fail("bad_input", "image is not WebP or JPEG.")
    return data, kind


def save_thumbnail(caller):
    """Stores the board's picture, drawn in a browser, or clears it when the
    image is empty (an empty board). Anyone who may change the board's content.
    A save for an older Board version than the stored picture's is ignored, so
    a slow browser never puts back an older picture."""
    board_id = board_id_of(payload("board_id"))
    board_version = version_of(payload("board_version"), "board_version")
    image = thumb_image(payload("image"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "editor")
        with db.Write(conn):
            current = conn.execute("SELECT version FROM boards WHERE id = ?", (board_id,)).fetchone()[0]
            if board_version > current:
                raise Fail("bad_input", "board_version is newer than the board.")
            row = conn.execute("SELECT board_version FROM thumbnails WHERE board_id = ?", (board_id,)).fetchone()
            if row is not None and board_version < row[0]:
                return {"saved": False, "thumb_version": row[0]}
            if image is None:
                conn.execute("DELETE FROM thumbnails WHERE board_id = ?", (board_id,))
                return {"saved": True, "thumb_version": None}
            conn.execute("INSERT OR REPLACE INTO thumbnails (board_id, image, type, board_version, saved_at) "
                         "VALUES (?, ?, ?, ?, ?)", (board_id, image[0], image[1], board_version, int(clock.now())))
    return {"saved": True, "thumb_version": board_version}


THUMBS = ("SELECT t.board_id, t.board_version, t.type, t.image FROM thumbnails t "
          "JOIN boards b ON b.id = t.board_id WHERE b.deleted_at IS NULL AND t.board_id IN (%s)")


def get_thumbnails(caller):
    """The pictures of up to THUMB_BATCH boards (board_ids, by commas). Boards
    the caller may not see, in Trash, with no picture or with a malformed id are
    left out: never an error for the whole call."""
    wanted = [i for i in param("board_ids").split(",") if i]
    if len(wanted) > limits.THUMB_BATCH:
        raise Fail("bad_input", "At most %d board ids." % limits.THUMB_BATCH)
    ids = sorted({i for i in wanted if is_board_id(i)})
    if not ids:
        return {"thumbnails": []}
    args = {"b%d" % n: i for n, i in enumerate(ids)}
    sql = THUMBS % ", ".join(":" + k for k in args)
    with db.Opened() as conn:
        if not is_admin(caller):
            sql += " AND " + GUEST_SEES
            args["p"] = me(conn, caller)["id"]
        rows = conn.execute(sql, args).fetchall()
    return {"thumbnails": [{"board_id": b, "board_version": v, "type": t,
                            "image": base64.b64encode(img).decode("ascii")} for b, v, t, img in rows]}


# ---- duplicate, Trash and housekeeping (whiteboard-backend.md, sections 10 and 14) ----

# The boards in Trash a caller may see: every one for the admin, else the ones
# they own and those of the Groups they manage (issue #76).
TRASH_OF = {True: "b.deleted_at IS NOT NULL",
            False: "b.deleted_at IS NOT NULL AND (b.owner_id = ? OR b.group_id IN "
                   "(SELECT group_id FROM group_people WHERE person_id = ? AND manager = 1))"}


def trash_args(conn, caller):
    if is_admin(caller):
        return ()
    person_id = me(conn, caller)["id"]
    return (person_id, person_id)


def duplicate_board(caller):
    """A new board with the live elements of this one, same ids, board version 1.
    No members, votes or tombstones are copied; the thumbnail is (copy_thumbnail).
    The caller owns the copy, so it
    needs the owner's role on the board (a Group manager has it) and to be in the
    copy's Group. An empty group_id keeps the original's Group when the caller is
    in it (or is the admin), else picks as create_board does."""
    board_id = board_id_of(payload("board_id"))
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    wanted = group_id_param()
    now = int(time.time())
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        owner = None if is_host_owner(caller) else me(conn, caller)
        with db.Write(conn):
            if wanted == "":
                original = conn.execute("SELECT group_id FROM boards WHERE id = ?", (board_id,)).fetchone()[0]
                if original is not None and (owner is None or conn.execute(
                        "SELECT 1 FROM group_people WHERE group_id = ? AND person_id = ?",
                        (original, owner["id"])).fetchone() is not None):
                    wanted = original
            group_id = board_group(conn, caller, wanted)
            new_id = db.new_id()
            count = conn.execute("SELECT COUNT(*) FROM elements WHERE board_id = ? AND deleted = 0",
                                 (board_id,)).fetchone()[0]
            conn.execute("INSERT INTO boards (id, name, created_at, version, element_count, owner_id, owner_email, "
                         "group_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                         (new_id, name, now, 1 if count else 0, count, owner and owner["id"],
                          owner and owner["email"], group_id))
            conn.execute("INSERT INTO elements (board_id, id, type, data, z, version, updated_by, via, "
                         "updated_at, deleted) SELECT ?, id, type, data, z, 1, updated_by, via, ?, 0 "
                         "FROM elements WHERE board_id = ? AND deleted = 0", (new_id, now, board_id))
            if owner is not None:
                conn.execute("INSERT INTO members (board_id, email, person_id, display_name, role) "
                             "VALUES (?, ?, ?, '', 'editor')", (new_id, owner["email"], owner["id"]))
            thumb_version = copy_thumbnail(conn, board_id, new_id, 1 if count else 0, now)
            group_name = group_named(conn, group_id)
    return {"board": board_row(new_id, name, "admin" if owner is None else "owner", now, count,
                               group_id, group_name, thumb_version, 1 if count else 0)}


def copy_thumbnail(conn, board_id, new_id, new_version, now):
    """Gives the copy the original's thumbnail (issue #119) and answers the
    copy's thumb_version, or None when nothing was copied. A picture of the
    original's current Board version shows the copy as it is, so it gets the
    copy's Board version. An out-of-date picture gets 0, so the browser still
    sees it as out of date and draws it again. An empty copy gets no picture."""
    if new_version == 0:
        return None
    row = conn.execute("SELECT t.image, t.type, t.board_version = b.version FROM thumbnails t "
                       "JOIN boards b ON b.id = t.board_id WHERE t.board_id = ?", (board_id,)).fetchone()
    if row is None:
        return None
    version = new_version if row[2] else 0
    conn.execute("INSERT INTO thumbnails (board_id, image, type, board_version, saved_at) "
                 "VALUES (?, ?, ?, ?, ?)", (new_id, row[0], row[1], version, now))
    return version


def delete_board(caller):
    """The board goes to Trash. Everyone on it gets board_in_trash on their next call."""
    board_id = board_id_of(payload("board_id"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        now = int(clock.now())
        with db.Write(conn):
            conn.execute("UPDATE boards SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL", (now, board_id))
    return {"board": trash_row(board_id, now, now)}


def restore_board(caller):
    """Takes the board out of Trash. A board not in Trash is left as it is."""
    board_id = board_id_of(payload("board_id"))
    with db.Opened() as conn:
        role = board_role(conn, caller, board_id, allow_trash=True)
        need(role, "owner")
        with db.Write(conn):
            # Past its days in Trash, housekeeping may already be deleting it:
            # a restore now could bring back half a board.
            deleted_at = conn.execute("SELECT deleted_at FROM boards WHERE id = ?", (board_id,)).fetchone()[0]
            if deleted_at is not None and days_left(deleted_at, clock.now()) <= 0:
                raise Fail("not_found", "This board's days in Trash are over.")
            conn.execute("UPDATE boards SET deleted_at = NULL WHERE id = ?", (board_id,))
            row = conn.execute(BOARD_ROW % "?" + "WHERE b.id = ?", (role, board_id)).fetchone()
    return {"board": board_row(*row)}


def days_left(deleted_at, now):
    """Days before housekeeping deletes the board for good, rounded up: 15 just
    after the delete, 1 on its last day, 0 once it is due."""
    return max(0, -(-(deleted_at + limits.TRASH_DAYS * 86400 - int(now)) // 86400))


def trash_row(board_id, deleted_at, now, name=None, element_count=None):
    row = {"id": board_id, "deleted_at": deleted_at, "days_left": days_left(deleted_at, now)}
    if name is not None:
        row.update({"name": name, "element_count": element_count})
    return row


def list_trash(caller):
    """Boards in Trash that the caller owns or that are in a Group they manage
    (every one, for the admin), newest deletion first, with the days left before
    they are gone for good."""
    now = clock.now()
    with db.Opened() as conn:
        admin = is_admin(caller)
        rows = conn.execute("SELECT b.id, b.name, b.deleted_at, b.element_count FROM boards b WHERE "
                            + TRASH_OF[admin] + " ORDER BY b.deleted_at DESC, b.id",
                            trash_args(conn, caller)).fetchall()
    return {"boards": [trash_row(i, d, now, n, c) for i, n, d, c in rows]}


def housekeeping(caller):
    """Runs housekeeping now, for the weekly routine. Admin only."""
    admin_only(caller)
    with db.Opened() as conn:
        conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
                     (hk.LAST_RUN, str(int(clock.now()))))
        return hk.run(conn, HOUSEKEEPING_BUDGET)


HOUSEKEEPING_BUDGET = 20.0  # seconds: the call itself must answer within the platform's 30 s


def set_admin_name(caller):
    admin_only(caller)
    name = check_text(payload("display_name"), "display_name", limits.MAX_DISPLAY_NAME)
    with db.Opened() as conn:
        with db.Write(conn):
            conn.execute("UPDATE host SET display_name = ? WHERE id = 1", (name,))
    return {"display_name": name}


def set_my_name(caller):
    """The caller's own name in the People list. The Host owner's name is the host row."""
    name = check_text(payload("display_name"), "display_name", limits.MAX_DISPLAY_NAME)
    with db.Opened() as conn:
        with db.Write(conn):
            if is_host_owner(caller):
                conn.execute("UPDATE host SET display_name = ? WHERE id = 1", (name,))
            else:
                conn.execute("UPDATE people SET display_name = ? WHERE id = ?",
                             (name, me(conn, caller)["id"]))
    return {"display_name": name}


# ---- Screen language (set by a Pana from its boss's most used chat language) ----
LANGUAGES = ("en", "es", "pt")


def language_key(conn, caller):
    """The languages row key: 'admin' for the Host owner, else the People id."""
    return ADMIN_ID if is_host_owner(caller) else me(conn, caller)["id"]


def set_language(caller):
    """The caller's screen language, for every board and the list. Any caller,
    for themselves only. An empty lang clears it: the screen follows the browser."""
    lang = str(payload("lang") or "").strip().lower()
    if lang and lang not in LANGUAGES:
        raise Fail("bad_input", "lang must be one of en, es, pt, or empty to clear it.")
    with db.Opened() as conn:
        with db.Write(conn):
            key = language_key(conn, caller)
            if lang:
                conn.execute("INSERT OR REPLACE INTO languages (person_id, lang, set_at) VALUES (?, ?, ?)",
                             (key, lang, int(clock.now())))
            else:
                conn.execute("DELETE FROM languages WHERE person_id = ?", (key,))
    return {"lang": lang or None}


def get_language(caller):
    """The caller's screen language, or null when no Pana has set it."""
    with db.Opened() as conn:
        row = conn.execute("SELECT lang FROM languages WHERE person_id = ?",
                           (language_key(conn, caller),)).fetchone()
    return {"lang": row[0] if row else None}


def board_owner(conn, board_id):
    """The owner's person id, or None when the admin owns the board."""
    return conn.execute("SELECT owner_id FROM boards WHERE id = ?", (board_id,)).fetchone()[0]


def set_member(caller):
    """Adds a person from the People list to a board, or changes their role."""
    board_id = board_id_of(payload("board_id"))
    person_id = person_id_of(payload("person_id"))
    role = role_of(payload("role"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            return put_member(conn, board_id, person_id, role)


def add_circle_member(caller):
    """Adds a person from the host's Circle to a board in one step: into the
    People list first (not yet bound, as add_person does), then as a member.
    The picker names them by circle_key, so a manager never sees the email."""
    board_id = board_id_of(payload("board_id"))
    key = payload("circle_key")
    if not isinstance(key, str) or not re.match(r"^[0-9a-f]{16}$", key):
        raise Fail("bad_input", "circle_key must be 16 hex characters.")
    role = role_of(payload("role"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
    match = [(n, e) for n, e in fetch_circle() if circle_key(e) == key]
    if not match:
        raise Fail("not_in_circle", "This person is not in the host's Circle any more.")
    name, email = match[0]
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            person_id = person_from_circle(conn, email, name)[0]
            return put_member(conn, board_id, person_id, role)


def put_member(conn, board_id, person_id, role):
    """Adds the person to the board, or changes their role. Inside db.Write."""
    found = conn.execute("SELECT email, display_name, caller_id IS NOT NULL, " + MANAGES +
                         " FROM people p WHERE id = ?", (person_id,)).fetchone()
    if found is None:
        raise Fail("not_in_people", "This person is not in the People list.")
    email, name, joined, manager = found
    if person_id == board_owner(conn, board_id):
        raise Fail("owner_fixed", "The owner's role changes only by handing the board over.")
    row = conn.execute("SELECT role FROM members WHERE board_id = ? AND person_id = ?",
                       (board_id, person_id)).fetchone()
    if row is None:
        count = conn.execute("SELECT COUNT(*) FROM members WHERE board_id = ?",
                             (board_id,)).fetchone()[0]
        if count >= limits.MAX_MEMBERS:
            raise Fail("limit_reached", "A board has at most %d members." % limits.MAX_MEMBERS)
        # members.email stays in step with person_id, so 0.2.1 can still read it.
        conn.execute("INSERT INTO members (board_id, email, person_id, display_name, role) "
                     "VALUES (?, ?, ?, '', ?)", (board_id, email, person_id, role))
    else:
        conn.execute("UPDATE members SET role = ? WHERE board_id = ? AND person_id = ?",
                     (role, board_id, person_id))
    return {"member": member_out(person_id, name, role, manager, joined, None, email=email)}


def caller_id_of(conn, person_id):
    row = conn.execute("SELECT caller_id FROM people WHERE id = ?", (person_id,)).fetchone()
    return row[0] if row else None


def remove_member(caller):
    """Deletes the row and the person's presence file. The admin is not a row, and
    the owner is refused, so neither can be removed."""
    board_id = board_id_of(payload("board_id"))
    person_id = person_id_of(payload("person_id"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            if person_id == board_owner(conn, board_id):
                raise Fail("owner_fixed", "The owner can't be removed. Hand the board over first.")
            row = conn.execute("SELECT 1 FROM members WHERE board_id = ? AND person_id = ?",
                               (board_id, person_id)).fetchone()
            if row is None:
                raise Fail("not_found", "There is no such member on this board.")
            conn.execute("DELETE FROM members WHERE board_id = ? AND person_id = ?",
                         (board_id, person_id))
            gone = caller_id_of(conn, person_id)
    presence.remove(board_id, gone)
    return {"removed": person_id}


def set_owner(caller):
    """Hands the board to any other member (no manager mark needed since 0.14.0,
    issue #76). The board stays in its Group. The old owner keeps their editor
    row; a viewer handed the board becomes an editor."""
    board_id = board_id_of(payload("board_id"))
    person_id = person_id_of(payload("person_id"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            row = conn.execute("SELECT 1 FROM members WHERE board_id = ? AND person_id = ?",
                               (board_id, person_id)).fetchone()
            if row is None:
                raise Fail("not_found", "There is no such member on this board.")
            email = conn.execute("SELECT email FROM people WHERE id = ?", (person_id,)).fetchone()[0]
            conn.execute("UPDATE members SET role = 'editor' WHERE board_id = ? AND person_id = ?",
                         (board_id, person_id))
            conn.execute("UPDATE boards SET owner_id = ?, owner_email = ? WHERE id = ?",
                         (person_id, email, board_id))
    return {"owner": person_id}


# ---- the People list (whiteboard-backend.md, sections 10 and 11) ----

def person_out(row, full, requests=False):
    """One person. Only the admin (full) gets the email, as a second line that
    tells two people apart, the source, the last visit and the person's Groups.
    The admin and Group managers (requests) also get an open access request
    (issue #81; null and '' when there is none)."""
    person_id, email, name, joined, source, seen, requested, note, manager, in_groups, admin = row
    p = {"id": person_id, "display_name": name, "joined": bool(joined),
         "color": person_color(person_id, email)}
    if full:
        p.update({"email": email, "source": source, "seen_at": seen, "admin": bool(admin),
                  "groups": [{"id": g, "manager": bool(m)} for g, m in json.loads(in_groups or "[]")],
                  # For one Release, for a GUI still open on 0.13.x.
                  "manager": bool(manager), "manager_requested_at": requested})
    if full or requests:
        p.update({"access_requested_at": requested, "access_note": note or ""})
    return p


# The open access request shows only while the person is in no Group (issue #81).
PEOPLE = ("SELECT p.id, p.email, p.display_name, p.caller_id IS NOT NULL, p.source, p.seen_at, "
          "CASE WHEN EXISTS (SELECT 1 FROM group_people gp WHERE gp.person_id = p.id) THEN NULL "
          "ELSE p.access_requested_at END, "
          "CASE WHEN EXISTS (SELECT 1 FROM group_people gp WHERE gp.person_id = p.id) THEN NULL "
          "ELSE p.access_note END, " + MANAGES + ", "
          "(SELECT json_group_array(json_array(gp.group_id, gp.manager)) FROM group_people gp "
          "WHERE gp.person_id = p.id), p.admin FROM people p")


def list_people(caller):
    """Every person, by display name. Group managers use it to add people to a
    Group and as the members picker; so does the owner of a live board who
    manages no Group."""
    with db.Opened() as conn:
        mine = me(conn, caller)
        manager = manages_a_group(conn, caller)
        if not manager:
            owns = conn.execute("SELECT 1 FROM boards WHERE owner_id = ? AND deleted_at IS NULL LIMIT 1",
                                (mine["id"],)).fetchone()
            if not owns:
                raise Fail("not_manager", "Only a Group manager, the owner of a board or the admin can do this.")
        rows = conn.execute(PEOPLE + " ORDER BY p.display_name COLLATE NOCASE, p.id").fetchall()
    full = is_admin(caller)
    listed = {r[1] for r in rows}
    try:
        circle = [c for c in fetch_circle(LIST_CIRCLE_TIMEOUT) if c[1] not in listed]
        circle_ok = True
    except Fail:
        circle, circle_ok = [], False
    return {"people": [person_out(r, full, manager) for r in rows],
            "circle": [circle_out(n, e, full) for n, e in circle],
            "circle_ok": circle_ok}


def circle_key(email):
    """An opaque key for a Circle entry, so the picker never needs the email."""
    return hashlib.sha256(norm_email(email).encode("utf-8")).hexdigest()[:16]


def circle_out(name, email, full):
    c = {"key": circle_key(email), "display_name": name}
    if full:
        c["display_name"] = circle_name(name, email)
        c["email"] = email
    return c


def bool_of(value, what):
    if not isinstance(value, bool):
        raise Fail("bad_input", "%s must be true or false." % what)
    return value


def add_person(caller):
    """Adds a person from the host's Circle to the People list, not yet bound.
    The email comes from read_circle, never typed: it only matches the person
    on their first call. Adding someone already listed answers their row."""
    admin_only(caller)
    email = email_of(payload("email"))
    name = check_text(payload("display_name"), "display_name", limits.MAX_DISPLAY_NAME)
    with db.Opened() as conn:
        with db.Write(conn):
            row = person_from_circle(conn, email, name)
    return {"person": person_out(row, True)}


def person_from_circle(conn, email, name):
    """The People row for a Circle email, added (not yet bound) if missing.
    Runs inside the caller's db.Write."""
    row = conn.execute(PEOPLE + " WHERE p.email = ?", (email,)).fetchone()
    if row is None:
        count = conn.execute("SELECT COUNT(*) FROM people").fetchone()[0]
        if count >= limits.MAX_PEOPLE:
            raise Fail("limit_reached", "The People list has at most %d people." % limits.MAX_PEOPLE)
        conn.execute("INSERT INTO people (id, email, display_name, manager, source, added_at) "
                     "VALUES (?, ?, ?, 0, 'circle', ?)", (db.new_id(), email, name, int(time.time())))
        row = conn.execute(PEOPLE + " WHERE p.email = ?", (email,)).fetchone()
    return row


def set_person(caller):
    """Changes the name of a person in the list. An empty name keeps the stored
    one. `manager` is still sent by a GUI on 0.13.x and is ignored since 0.14.0:
    Groups decide who creates boards (issue #76)."""
    admin_only(caller)
    person_id = person_id_of(payload("person_id"))
    name = check_text(payload("display_name"), "display_name", limits.MAX_DISPLAY_NAME, empty_ok=True)
    with db.Opened() as conn:
        with db.Write(conn):
            row = conn.execute("SELECT display_name FROM people WHERE id = ?", (person_id,)).fetchone()
            if row is None:
                raise Fail("not_found", "There is no such person in the People list.")
            conn.execute("UPDATE people SET display_name = ? WHERE id = ?", (name or row[0], person_id))
            row = conn.execute(PEOPLE + " WHERE p.id = ?", (person_id,)).fetchone()
    return {"person": person_out(row, True)}


def in_a_group(conn, person_id):
    return conn.execute("SELECT 1 FROM group_people WHERE person_id = ? LIMIT 1",
                        (person_id,)).fetchone() is not None


def set_admin(caller):
    """Marks or unmarks a person in the list as an admin (issue #122). Any admin,
    on anyone in the list, themself included. The Host owner is not in the list,
    so nobody can unmark them. Safe to repeat."""
    admin_only(caller)
    person_id = person_id_of(payload("person_id"))
    admin = bool_of(payload("admin"), "admin")
    with db.Opened() as conn:
        with db.Write(conn):
            done = conn.execute("UPDATE people SET admin = ? WHERE id = ?", (int(admin), person_id)).rowcount
            if not done:
                raise Fail("not_found", "There is no such person in the People list.")
            row = conn.execute(PEOPLE + " WHERE p.id = ?", (person_id,)).fetchone()
    return {"person": person_out(row, True)}


def request_access(caller, note=None):
    """A person in no Group asks to be added to one (issue #81), with an optional
    note of at most MAX_ACCESS_NOTE characters. The first time is kept; asking
    again replaces the note. The admin and anyone in a Group already create
    boards, so for them nothing is stored and `requested` is false."""
    if note is None:
        note = check_text(payload("note"), "note", limits.MAX_ACCESS_NOTE, empty_ok=True)
    if is_admin(caller):
        return {"requested": False}
    with db.Opened() as conn:
        mine = me(conn, caller)
        with db.Write(conn):
            if in_a_group(conn, mine["id"]):
                return {"requested": False}
            conn.execute("UPDATE people SET access_requested_at = COALESCE(access_requested_at, ?), "
                         "access_note = ? WHERE id = ?", (int(time.time()), note, mine["id"]))
    return {"requested": True}


def request_manager(caller):
    """Kept one Release for a GUI on 0.13.x (issue #66): request_access with no
    note. A note already sent stays."""
    if is_admin(caller):
        return {"requested": False}
    with db.Opened() as conn:
        mine = me(conn, caller)
        row = conn.execute("SELECT access_note FROM people WHERE id = ?", (mine["id"],)).fetchone()
    return request_access(caller, note=(row[0] or "") if row else "")


def dismiss_access_request(caller):
    """Says no to a person's access request: it is cleared and the person can ask
    again later. The admin or any Group manager, since a Group manager could
    answer the same request by adding the person to their Group (issue #81).
    Safe to repeat. Answers `person`, as list_people shows it to the caller."""
    person_id = person_id_of(payload("person_id"))
    with db.Opened() as conn:
        if not manages_a_group(conn, caller):
            raise Fail("not_manager", "Only the admin or a Group manager can do this.")
        with db.Write(conn):
            if conn.execute("SELECT 1 FROM people WHERE id = ?", (person_id,)).fetchone() is None:
                raise Fail("not_found", "There is no such person in the People list.")
            conn.execute("UPDATE people SET access_requested_at = NULL, access_note = NULL WHERE id = ?",
                         (person_id,))
            row = conn.execute(PEOPLE + " WHERE p.id = ?", (person_id,)).fetchone()
    return {"person": person_out(row, is_admin(caller), True)}


def remove_person(caller):
    """Takes a person off every board, out of every Group and out of the People
    list, another admin included. Their boards go to the Host owner and stay in their Groups. Whiteboard cannot
    stop the Pana share: if they call again, they are added again, as a new visit."""
    admin_only(caller)
    person_id = person_id_of(payload("person_id"))
    with db.Opened() as conn:
        with db.Write(conn):
            row = conn.execute("SELECT caller_id FROM people WHERE id = ?", (person_id,)).fetchone()
            if row is None:
                raise Fail("not_found", "There is no such person in the People list.")
            boards = [r[0] for r in conn.execute("SELECT board_id FROM members WHERE person_id = ?",
                                                 (person_id,))]
            conn.execute("DELETE FROM members WHERE person_id = ?", (person_id,))
            conn.execute("DELETE FROM group_people WHERE person_id = ?", (person_id,))
            conn.execute("UPDATE boards SET owner_id = NULL, owner_email = NULL WHERE owner_id = ?",
                         (person_id,))
            conn.execute("DELETE FROM languages WHERE person_id = ?", (person_id,))
            conn.execute("DELETE FROM people WHERE id = ?", (person_id,))
    for board_id in boards:
        presence.remove(board_id, row[0])
    return {"removed": person_id}


# ---- Groups (issue #75, whiteboard-backend.md, section 10) ----
# A Group is a named set of people from the People list. The admin creates,
# renames and deletes Groups and picks their managers. The admin and a Group's
# managers put people in it and take them out. What a Group gives a person on
# boards (issue #76): its members create boards in it, its managers get the role
# group_manager on every board in it (core/caller.py, board_role).

def group_id_of(value):
    if not is_board_id(value):  # a Group id has the same shape as a board id
        raise Fail("bad_input", "group_id is not a Group id.")
    return value


def group_name_of(value):
    return check_text(value, "name", limits.MAX_GROUP_NAME)


def person_ids_of(value):
    """person_ids: a JSON list of person ids, sent as a string like sync's changes."""
    if not isinstance(value, str):
        raise Fail("bad_input", "person_ids must be a JSON list in a string.")
    try:
        ids = loads(value)
    except ValueError:
        raise Fail("bad_input", "person_ids is not JSON.")
    if not isinstance(ids, list) or not ids:
        raise Fail("bad_input", "person_ids must be a list with at least one person id.")
    out = []
    for value in ids:
        person_id = person_id_of(value)
        if person_id not in out:
            out.append(person_id)
            if len(out) > limits.MAX_GROUP_PEOPLE:  # counted once duplicates are left out
                raise Fail("too_large", "person_ids has more than %d ids." % limits.MAX_GROUP_PEOPLE)
    return out


def name_free(conn, name, group_id=None):
    """name_taken when another Group has this name, case ignored."""
    row = conn.execute("SELECT id FROM groups WHERE name = ? COLLATE NOCASE AND id IS NOT ?",
                       (name, group_id)).fetchone()
    if row is not None:
        raise Fail("name_taken", "Another Group already has this name.")


def group_exists(conn, group_id):
    if conn.execute("SELECT 1 FROM groups WHERE id = ?", (group_id,)).fetchone() is None:
        raise Fail("not_found", "There is no such Group.")


def manages(conn, caller, group_id):
    """The admin passes; a guest passes when they are a manager of this Group."""
    if is_admin(caller):
        return True
    row = conn.execute("SELECT manager FROM group_people WHERE group_id = ? AND person_id = ?",
                       (group_id, me(conn, caller)["id"])).fetchone()
    return bool(row and row[0])


def need_group_manager(conn, caller, group_id):
    """The admin, or a manager of this Group. Anyone else gets not_manager,
    whether or not the Group exists, so a guest learns nothing about other Groups."""
    if is_admin(caller):
        group_exists(conn, group_id)
    elif not manages(conn, caller, group_id):
        raise Fail("not_manager", "Only the admin or a manager of this Group can do this.")


def group_out(conn, row, manager):
    """One Group, as list_groups answers it. `manager`: whether the caller manages
    it (always, for the admin). Only then does the Group carry `people`."""
    group_id, name = row
    count = conn.execute("SELECT COUNT(*) FROM group_people WHERE group_id = ?",
                         (group_id,)).fetchone()[0]
    boards = conn.execute("SELECT COUNT(*) FROM boards WHERE group_id = ? AND deleted_at IS NULL",
                          (group_id,)).fetchone()[0]
    rows = conn.execute(
        "SELECT p.id, p.display_name, gp.manager, p.caller_id IS NOT NULL FROM group_people gp "
        "JOIN people p ON p.id = gp.person_id WHERE gp.group_id = ? "
        "ORDER BY gp.manager DESC, p.display_name COLLATE NOCASE, p.id", (group_id,)).fetchall()
    g = {"id": group_id, "name": name, "count": count, "boards": boards,
         "managers": [{"id": r[0], "display_name": r[1]} for r in rows if r[2]],
         "manager": bool(manager)}
    if manager:
        g["people"] = [{"id": r[0], "display_name": r[1], "manager": bool(r[2]), "joined": bool(r[3])}
                       for r in rows]
    return g


def one_group(conn, caller, group_id):
    row = conn.execute("SELECT id, name FROM groups WHERE id = ?", (group_id,)).fetchone()
    return group_out(conn, row, manages(conn, caller, group_id))


def list_groups(caller):
    """Every Group, with its people, for the admin. Anyone else gets the Groups
    they are in, with the people only of those they manage."""
    with db.Opened() as conn:
        if is_admin(caller):
            rows = conn.execute("SELECT id, name, 1 FROM groups "
                                "ORDER BY name COLLATE NOCASE, id").fetchall()
        else:
            rows = conn.execute("SELECT g.id, g.name, gp.manager FROM groups g "
                                "JOIN group_people gp ON gp.group_id = g.id AND gp.person_id = ? "
                                "ORDER BY g.name COLLATE NOCASE, g.id", (me(conn, caller)["id"],)).fetchall()
        groups = [group_out(conn, r[:2], r[2]) for r in rows]
    return {"groups": groups}


def create_group(caller):
    """A new empty Group. Admin only."""
    admin_only(caller)
    name = group_name_of(payload("name"))
    with db.Opened() as conn:
        with db.Write(conn):
            count = conn.execute("SELECT COUNT(*) FROM groups").fetchone()[0]
            if count >= limits.MAX_GROUPS:
                raise Fail("limit_reached", "The host has at most %d Groups." % limits.MAX_GROUPS)
            name_free(conn, name)
            group_id = db.new_id()
            conn.execute("INSERT INTO groups (id, name, created_at) VALUES (?, ?, ?)",
                         (group_id, name, int(time.time())))
            group = one_group(conn, caller, group_id)
    return {"group": group}


def rename_group(caller):
    admin_only(caller)
    group_id = group_id_of(payload("group_id"))
    name = group_name_of(payload("name"))
    with db.Opened() as conn:
        with db.Write(conn):
            group_exists(conn, group_id)
            name_free(conn, name, group_id)
            conn.execute("UPDATE groups SET name = ? WHERE id = ?", (name, group_id))
            group = one_group(conn, caller, group_id)
    return {"group": group}


def delete_group(caller):
    """Deletes a Group and its people rows. Refused while any board, Trash
    included, is in it: boards do not move between Groups in this version."""
    admin_only(caller)
    group_id = group_id_of(payload("group_id"))
    with db.Opened() as conn:
        with db.Write(conn):
            group_exists(conn, group_id)
            boards = conn.execute("SELECT COUNT(*) FROM boards WHERE group_id = ?",
                                  (group_id,)).fetchone()[0]
            if boards:
                raise Fail("group_not_empty",
                           "This Group still has %d boards, Trash included." % boards)
            conn.execute("DELETE FROM groups WHERE id = ?", (group_id,))  # group_people cascades
    return {"deleted": group_id}


def set_group_manager(caller):
    """Marks or unmarks a person in the Group as one of its managers. Admin only.
    Unmarking keeps them in the Group as a member."""
    admin_only(caller)
    group_id = group_id_of(payload("group_id"))
    person_id = person_id_of(payload("person_id"))
    manager = bool_of(payload("manager"), "manager")
    with db.Opened() as conn:
        with db.Write(conn):
            group_exists(conn, group_id)
            done = conn.execute("UPDATE group_people SET manager = ? WHERE group_id = ? AND person_id = ?",
                                (int(manager), group_id, person_id)).rowcount
            if not done:
                raise Fail("not_in_group", "This person is not in the Group.")
            group = one_group(conn, caller, group_id)
    return {"group": group}


def add_group_person(caller):
    """Puts people from the People list in the Group, as members. The admin or
    the Group's managers. Every id must be in the People list, or nothing is
    added. Someone already in it is left as they are. Adding a person answers
    their access request (issue #81), so it is cleared."""
    group_id = group_id_of(payload("group_id"))
    person_ids = person_ids_of(payload("person_ids"))
    with db.Opened() as conn:
        with db.Write(conn):
            need_group_manager(conn, caller, group_id)
            for person_id in person_ids:
                if conn.execute("SELECT 1 FROM people WHERE id = ?", (person_id,)).fetchone() is None:
                    raise Fail("not_in_people", "A person is not in the People list: %s." % person_id)
            now = int(time.time())
            for person_id in person_ids:
                conn.execute("INSERT OR IGNORE INTO group_people (group_id, person_id, manager, added_at) "
                             "VALUES (?, ?, 0, ?)", (group_id, person_id, now))
                conn.execute("UPDATE people SET access_requested_at = NULL, access_note = NULL "
                             "WHERE id = ?", (person_id,))
            count = conn.execute("SELECT COUNT(*) FROM group_people WHERE group_id = ?",
                                 (group_id,)).fetchone()[0]
            if count > limits.MAX_GROUP_PEOPLE:  # rolled back by db.Write
                raise Fail("limit_reached", "A Group has at most %d people." % limits.MAX_GROUP_PEOPLE)
            group = one_group(conn, caller, group_id)
    return {"group": group}


def remove_group_person(caller):
    """Takes a person out of the Group. The admin or the Group's managers. A
    Group manager may take themself out, and a member who is not a manager;
    taking out another Group manager is the admin's alone, since only the admin
    picks managers. The boards they own in the Group go to the admin and stay in
    it; their members rows stay."""
    group_id = group_id_of(payload("group_id"))
    person_id = person_id_of(payload("person_id"))
    with db.Opened() as conn:
        with db.Write(conn):
            need_group_manager(conn, caller, group_id)
            row = conn.execute("SELECT manager FROM group_people WHERE group_id = ? AND person_id = ?",
                               (group_id, person_id)).fetchone()
            if row is None:
                raise Fail("not_in_group", "This person is not in the Group.")
            if row[0] and not is_admin(caller) and person_id != me(conn, caller)["id"]:
                raise Fail("admin_only", "Only the admin can take a Group manager out of the Group.")
            conn.execute("DELETE FROM group_people WHERE group_id = ? AND person_id = ?",
                         (group_id, person_id))
            conn.execute("UPDATE boards SET owner_id = NULL, owner_email = NULL "
                         "WHERE group_id = ? AND owner_id = ?", (group_id, person_id))
            group = one_group(conn, caller, group_id)
    return {"group": group}


CIRCLE_PATH = "/tricks/com.pana.panas/_api/queries/get_circle"
CIRCLE_TIMEOUT = 5
LIST_CIRCLE_TIMEOUT = 2  # list_people answers without the Circle rather than wait
CIRCLE_DEFAULT_PORT = "8443"


def circle_url():
    """Where the host's own server answers get_circle, over the loopback.
    WHITEBOARD_CIRCLE_URL overrides it (tests, dev/server.py). Otherwise the port
    is WEBHOOK_PORT, which every handler inherits from the server, with the
    platform's own default as the fallback (pana-platform.md, section 3)."""
    url = os.environ.get("WHITEBOARD_CIRCLE_URL", "")
    if url:
        return url
    port = os.environ.get("WEBHOOK_PORT", "")
    if not port.isdigit():
        port = CIRCLE_DEFAULT_PORT
    return "http://127.0.0.1:%s%s" % (port, CIRCLE_PATH)


def fetch_circle(timeout=CIRCLE_TIMEOUT):
    """The Circle's people as [(name, email)], once per email, or circle_unavailable.
    The name is cleaned of control characters and can be empty: only the admin's
    screens fall back to the email (circle_name), so no one else sees part of it."""
    import urllib.request
    url = circle_url()
    try:
        with urllib.request.urlopen(url, timeout=timeout) as reply:
            body = json.loads(reply.read(4 * 1024 * 1024).decode("utf-8"))
    except Exception as err:  # any failure at all: the route is not documented for tricks
        print("whiteboard: read_circle: %s" % type(err).__name__, file=sys.stderr)
        raise Fail("circle_unavailable", "The host's Circle could not be read.")
    people = body.get("people") if isinstance(body, dict) else body
    if not isinstance(people, list):
        raise Fail("circle_unavailable", "The host's Circle answered in an unknown shape.")
    out = []
    seen = set()
    for p in people:
        if not isinstance(p, dict):
            continue
        email = norm_email(p.get("email") if isinstance(p.get("email"), str) else "")
        name = p.get("display_name", p.get("name", ""))
        name = name if isinstance(name, str) else ""
        name = "".join(c for c in name if ord(c) >= 32 and ord(c) != 127).strip()[:limits.MAX_DISPLAY_NAME]
        if email and email not in seen and len(email) <= limits.MAX_EMAIL and EMAIL.match(email):
            seen.add(email)
            out.append((name, email))
    return out


def circle_name_of(email):
    """The Circle's name for an email, or "" when the Circle has none or cannot
    be read: a guest's first visit never fails or waits long on the Circle."""
    try:
        circle = fetch_circle(LIST_CIRCLE_TIMEOUT)
    except Fail:
        return ""
    email = norm_email(email)
    return next((n for n, e in circle if e == email), "")


def circle_name(name, email):
    """A Circle name for the admin, who also sees the email: never empty."""
    return name or email.split("@")[0]


def read_circle(caller):
    admin_only(caller)
    circle = fetch_circle()
    with db.Opened() as conn:
        listed = {r[0] for r in conn.execute("SELECT email FROM people")}
    return {"people": [{"display_name": circle_name(n, e), "email": e, "listed": e in listed} for n, e in circle]}


# ---- voting (whiteboard-backend.md, section 10, "Voting") ----

def vote_call(caller, act):
    """Runs one voting act in a write transaction on a live board the caller is
    on, and answers the caller's `vote` object, so their counter moves at once.
    Voting never touches elements, so the board version stays."""
    board_id = board_id_of(payload("board_id"))
    with db.Opened() as conn:
        role = board_role(conn, caller, board_id)
        with db.Write(conn):
            act(conn, board_id, role)
            vote = votes.state(conn, board_id, caller, role)
    return {"vote": vote}


def start_vote(caller):
    prompt, votes_each, minutes = payload("prompt"), payload("votes_each"), payload("minutes")
    return vote_call(caller, lambda conn, b, role: votes.start(conn, b, caller, role, prompt, votes_each, minutes))


def end_vote(caller):
    return vote_call(caller, lambda conn, b, role: votes.end(conn, b, caller, role))


def vote(caller):
    element_id, delta, via = payload("element_id"), payload("delta"), payload("via")

    def act(conn, b, role):
        votes.cast(conn, b, caller, element_id, delta, via)
        # Everyone here who can vote has used all their votes: the round ends
        # a little later by itself. One file per caller, whoever wrote it last
        # (the person or their Pana); the read-only phone view cannot vote.
        present = {d.get("caller", "") for d in presence.read_all(b) if not d.get("phone")}
        present.discard("")
        present.add(caller["id"])
        votes.note_all_voted(conn, b, present)
    return vote_call(caller, act)


def clear_vote_results(caller):
    return vote_call(caller, lambda conn, b, role: votes.clear(conn, b, role))


# name -> (function, "query" or "event")
CALLS = {
    "overview": (overview, "query"),
    "probe": (probe, "query"),
    "probe_echo": (probe_echo, "event"),
    "list_boards": (list_boards, "query"),
    "get_board": (get_board, "query"),
    "read_board_text": (read_board_text, "query"),
    "list_members": (list_members, "query"),
    "list_people": (list_people, "query"),
    "read_circle": (read_circle, "query"),
    "create_board": (create_board, "event"),
    "rename_board": (rename_board, "event"),
    "set_admin_name": (set_admin_name, "event"),
    "set_my_name": (set_my_name, "event"),
    "set_language": (set_language, "event"),
    "get_language": (get_language, "query"),
    "set_member": (set_member, "event"),
    "remove_member": (remove_member, "event"),
    "set_owner": (set_owner, "event"),
    "duplicate_board": (duplicate_board, "event"),
    "delete_board": (delete_board, "event"),
    "restore_board": (restore_board, "event"),
    "list_trash": (list_trash, "query"),
    "save_thumbnail": (save_thumbnail, "event"),
    "get_thumbnails": (get_thumbnails, "query"),
    "housekeeping": (housekeeping, "event"),
    "add_person": (add_person, "event"),
    "add_circle_member": (add_circle_member, "event"),
    "set_person": (set_person, "event"),
    "set_admin": (set_admin, "event"),
    "remove_person": (remove_person, "event"),
    "request_access": (request_access, "event"),
    "dismiss_access_request": (dismiss_access_request, "event"),
    # Kept one Release, for a GUI still open on 0.13.x (issue #66).
    "request_manager": (request_manager, "event"),
    "dismiss_manager_request": (dismiss_access_request, "event"),
    "list_groups": (list_groups, "query"),
    "create_group": (create_group, "event"),
    "rename_group": (rename_group, "event"),
    "delete_group": (delete_group, "event"),
    "set_group_manager": (set_group_manager, "event"),
    "add_group_person": (add_group_person, "event"),
    "remove_group_person": (remove_group_person, "event"),
    "start_vote": (start_vote, "event"),
    "end_vote": (end_vote, "event"),
    "vote": (vote, "event"),
    "clear_vote_results": (clear_vote_results, "event"),
}

# Calls that do not find the caller in the People list first: the probe must
# answer even when storage is broken, and the health check is the admin's.
NO_PERSON = {"overview", "probe", "probe_echo"}


# ---- the wrapper ----

def run(name):
    entry = CALLS.get(name)
    if entry is None:
        raise Fail("bad_input", "Unknown call: %s." % name[:60])
    fn, kind = entry
    given = "event" if os.environ.get("TRICK_EVENT") else "query"
    if kind != given:
        raise Fail("bad_input", "%s is a %s, not a %s." % (name, kind, given))
    caller = read_caller()
    if not is_host_owner(caller):
        # Every call adds or binds the guest's People row (section 11), named
        # from the Circle or the email (issue #65); me() also marks an admin
        # (issue #122). overview, the admin's health check, only looks the
        # mark up; the probe calls touch nothing.
        if name == "overview":
            with db.Opened() as conn:
                look_up_admin(conn, caller)
        elif name not in NO_PERSON:
            with db.Opened() as conn:
                me(conn, caller, name_for=circle_name_of)
    out = {"ok": True}
    out.update(fn(caller))
    return out


def housekeep_inline(name):
    """Section 14, "Inside normal calls": when the last run is more than an hour
    old, this call claims the run and cleans for about INLINE_BUDGET seconds,
    after its own answer is made and before it is printed. Never fails the call."""
    if name in NO_PERSON or name == "housekeeping" or not os.environ.get("TRICK_APP_SUPPORT"):
        return
    try:
        with db.Opened() as conn:
            if hk.claim(conn):
                hk.run(conn, hk.INLINE_BUDGET)
    except Exception:
        traceback.print_exc(file=sys.stderr)


def main(argv=None):
    argv = sys.argv if argv is None else argv
    name = argv[1] if len(argv) > 1 else ""
    started = time.time()
    try:
        out = run(name)
    except Fail as fail:
        out = fail.reply()
    except Exception:
        traceback.print_exc(file=sys.stderr)
        out = internal()
    housekeep_inline(name)
    taken = time.time() - started
    if taken > SLOW_SECONDS:
        print("whiteboard slow call: %s %.2fs" % (name, taken), file=sys.stderr)
    sys.stdout.write(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    sys.stdout.write("\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())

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

from core import clock, db, housekeeping as hk, limits, presence, readtext, timers, votes  # noqa: E402
from core.caller import (ADMIN_ID, admin_name, board_role, host_only, is_admin, is_host,  # noqa: E402
                         look_up_admin, me, need, norm_email, read_caller)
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
    """Cheap health check for Backstage. The Host only. Must answer on a fresh install."""
    host_only(caller)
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


def board_row(id_, name, role, via, updated_at, element_count, group_id=None, group_name=None,
              group_role=None, thumb_version=None, board_version=0):
    """A board for the list. via: how the caller reaches it ("owner", "row",
    "group" or "all"; step 17). The Group's fields are all null for "No group".
    thumb_version: the Board version of its stored thumbnail, or None (issue
    #117). board_version: the board's own Board version (issue #175)."""
    return {"id": id_, "name": name, "role": role, "via": via, "updated_at": updated_at,
            "element_count": element_count, "group_id": group_id,
            "group_name": group_name if group_id else None,
            "group_role": group_role if group_id else None,
            "thumb_version": thumb_version, "board_version": board_version}


# A list_boards row: the board, the caller's Role on it and how they reach it
# (two %s), its Group, the Board version of its thumbnail and its own Board version.
BOARD_ROW = ("SELECT b.id, b.name, %s, %s, " + UPDATED_AT + ", b.element_count, b.group_id, g.name, "
             "b.group_role, t.board_version, b.version FROM boards b "
             "LEFT JOIN groups g ON g.id = b.group_id "
             "LEFT JOIN thumbnails t ON t.board_id = b.id ")

# A Collaborator sees board b when they own it, have a row on it, or are in its
# Group (:p is their person id). The same rule as the joins below, as one condition.
SEES = ("(b.owner_id = :p "
        "OR EXISTS (SELECT 1 FROM members sm WHERE sm.board_id = b.id AND sm.person_id = :p) "
        "OR EXISTS (SELECT 1 FROM group_people sg WHERE sg.group_id = b.group_id AND sg.person_id = :p "
        "AND NOT EXISTS (SELECT 1 FROM board_excluded bx WHERE bx.board_id = b.id AND bx.person_id = :p)))")

# A Collaborator's Role and via, as board_role gives the Role (core/caller.py).
GUEST_ROLE = ("CASE WHEN b.owner_id = :p THEN 'owner' WHEN m.role IS NOT NULL THEN m.role "
              "ELSE b.group_role END")
GUEST_VIA = "CASE WHEN b.owner_id = :p THEN 'owner' WHEN m.role IS NOT NULL THEN 'row' ELSE 'group' END"
GUEST_JOINS = ("LEFT JOIN members m ON m.board_id = b.id AND m.person_id = :p "
               "LEFT JOIN group_people gp ON gp.group_id = b.group_id AND gp.person_id = :p "
               "AND NOT EXISTS (SELECT 1 FROM board_excluded bx WHERE bx.board_id = b.id AND bx.person_id = :p) ")
GUEST_WHERE = "WHERE b.deleted_at IS NULL AND (b.owner_id = :p OR m.person_id IS NOT NULL OR gp.person_id IS NOT NULL)"
# An Admin reaches every board; via still says whether it is theirs, a row's or a Group's.
ADMIN_VIA = ("CASE WHEN b.owner_id = :p THEN 'owner' "
             "WHEN EXISTS (SELECT 1 FROM members sm WHERE sm.board_id = b.id AND sm.person_id = :p) THEN 'row' "
             "WHEN EXISTS (SELECT 1 FROM group_people sg WHERE sg.group_id = b.group_id "
             "AND sg.person_id = :p AND NOT EXISTS (SELECT 1 FROM board_excluded bx WHERE bx.board_id = b.id AND bx.person_id = :p)) THEN 'group' ELSE 'all' END")
# The Host has no row and is in no Group: their own boards have no owner_id.
HOST_VIA = "CASE WHEN b.owner_id IS NULL THEN 'owner' ELSE 'all' END"


def board_rows(conn, caller, extra="", args=None):
    """The list_boards rows the caller sees, not in Trash, as tuples for
    board_row. `extra` narrows them (" AND b.id = :b")."""
    a = {"p": None if is_host(caller) else me(conn, caller)["id"]}
    a.update(args or {})
    if is_host(caller):
        sql = BOARD_ROW % ("'host'", HOST_VIA) + "WHERE b.deleted_at IS NULL"
    elif is_admin(caller):
        sql = BOARD_ROW % ("'admin'", ADMIN_VIA) + "WHERE b.deleted_at IS NULL"
    else:
        sql = BOARD_ROW % (GUEST_ROLE, GUEST_VIA) + GUEST_JOINS + GUEST_WHERE
    return conn.execute(sql + extra, a).fetchall()


# Everyone with access to each board not in Trash, for the board cards' Member
# row (issue #115): the Owner, the own rows (not the Owner's, if one is left from
# before 0.16.0), and the board's Group people with no row of their own, with
# the Group's Role. The Host and Admins with no row are not in it.
CARD_MEMBERS = (
    "SELECT * FROM ("
    "SELECT b.id AS board_id, p.id, p.display_name, 'owner', p.caller_id, p.email FROM boards b "
    "JOIN people p ON p.id = b.owner_id WHERE b.deleted_at IS NULL "
    "UNION ALL "
    "SELECT m.board_id, p.id, p.display_name, m.role, p.caller_id, p.email FROM members m "
    "JOIN people p ON p.id = m.person_id JOIN boards b ON b.id = m.board_id "
    "WHERE b.deleted_at IS NULL AND m.person_id IS NOT b.owner_id "
    "UNION ALL "
    "SELECT b.id, p.id, p.display_name, b.group_role, p.caller_id, p.email FROM boards b "
    "JOIN group_people gp ON gp.group_id = b.group_id JOIN people p ON p.id = gp.person_id "
    "WHERE b.deleted_at IS NULL AND p.id IS NOT b.owner_id AND NOT EXISTS "
    "(SELECT 1 FROM members om WHERE om.board_id = b.id AND om.person_id = p.id) "
    "AND NOT EXISTS (SELECT 1 FROM board_excluded bx WHERE bx.board_id = b.id AND bx.person_id = p.id)"
    ") x")

ROLE_ORDER = {"owner": 0, "editor": 1, "viewer": 2}


def card_members(conn, caller, me_id, board_id=None):
    """{board id: [{"name", "color"}]}: each board's people with access, without
    the caller, the Owner first, then Editors, then Viewers, each by name, each
    person once. A Collaborator's call reads only the boards they see (SEES).
    The colour is the person's own colour, from their email (person_color)."""
    sql, args = CARD_MEMBERS, {"p": me_id}
    where = []
    if board_id is not None:
        where.append("x.board_id = :b")
        args["b"] = board_id
    if not is_admin(caller):
        where.append("x.board_id IN (SELECT b.id FROM boards b WHERE " + SEES + ")")
    if where:
        sql += " WHERE " + " AND ".join(where)
    by_board, seen = {}, set()
    for bid, pid, name, role, caller_id, email in conn.execute(sql, args).fetchall():
        if pid == me_id or (bid, pid) in seen:
            continue
        seen.add((bid, pid))
        by_board.setdefault(bid, []).append(
            (ROLE_ORDER[role], (name or "").lower(), pid,
             {"name": name or "", "color": person_color(caller_id or pid, email)}))
    return {b: [m for *_, m in sorted(ms, key=lambda x: x[:3])] for b, ms in by_board.items()}


def one_board(conn, caller, board_id):
    """One board as a list_boards row, with its card members."""
    me_id = None if is_host(caller) else me(conn, caller)["id"]
    row = board_rows(conn, caller, " AND b.id = :b", {"b": board_id})[0]
    return dict(board_row(*row), members=card_members(conn, caller, me_id, board_id).get(board_id, []))


def or_none(name):
    return name or None


def all_groups(conn):
    return conn.execute("SELECT id, name FROM groups ORDER BY name COLLATE NOCASE, id").fetchall()


def list_boards(caller):
    """Boards the caller sees, not in Trash: every board for the Host and
    Admins; for a Collaborator, the boards they own, the boards with a row for
    them and the boards of their Groups. Each with its Group, `via` and its
    people (card_members). A Collaborator's first call adds them to People (in
    run(), before this)."""
    with db.Opened() as conn:
        mine = me(conn, caller)
        rows = board_rows(conn, caller)
        members = card_members(conn, caller, mine["id"])
        in_trash = conn.execute("SELECT COUNT(*) FROM boards b WHERE " + TRASH_OF[is_admin(caller)],
                                trash_args(conn, caller)).fetchone()[0]
        groups_all = all_groups(conn)
        name_of_admin = admin_name(conn)
    boards = [dict(board_row(*r), members=members.get(r[0], [])) for r in rows]
    boards.sort(key=lambda b: (-b["updated_at"], b["name"].lower(), b["id"]))
    return {"boards": boards, "is_host": is_host(caller), "is_admin": is_admin(caller),
            "groups": [{"id": i, "name": n} for i, n in groups_all],
            "admin_name": or_none(name_of_admin), "my_name": or_none(mine["display_name"]),
            "my_id": mine["id"], "in_trash": in_trash, "version": manifest_version()}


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


MEMBERS = ("SELECT p.id, p.display_name, m.role, p.caller_id IS NOT NULL, p.email "
           "FROM members m JOIN people p ON p.id = m.person_id WHERE m.board_id = ?")


def person_color(person_id, email):
    """A person's own colour, the one presence gives them (before a board's
    collision shift): from their email, so it is the same on every screen."""
    return presence.color_of(presence.color_key(person_id, email))


def member_out(person_id, name, role, joined, owner_id, email=None, via_group=None):
    """One row in "Who has access". A person is who their email says (Camila,
    14 Dec 2026): the row shows the email first, the name second. `via_group`:
    the Group's name when the person has access through the board's Group."""
    owner = person_id == owner_id
    return {"host": False, "owner": owner, "id": person_id, "display_name": name,
            "email": email or "", "role": "owner" if owner else role, "joined": bool(joined),
            "via_group": via_group, "color": person_color(person_id, email)}


GROUP_PEOPLE = ("SELECT p.id, p.display_name, p.caller_id IS NOT NULL, p.email, "
                "EXISTS (SELECT 1 FROM members m WHERE m.board_id = ? AND m.person_id = p.id) "
                "FROM group_people gp JOIN people p ON p.id = gp.person_id WHERE gp.group_id = ? "
                "AND NOT EXISTS (SELECT 1 FROM board_excluded bx WHERE bx.board_id = ? AND bx.person_id = p.id) "
                "ORDER BY p.display_name COLLATE NOCASE, p.id")


def list_members(caller):
    """"Who has access": the Host row first, then the Owner (the Host row is
    the Owner when the Host owns the board), then the own rows by display name;
    Admins only when they have a row or own the board. `group`: the board's
    Group with its Role and its people, or null. `me` is the caller's person
    id, or "admin" for the Host."""
    board_id = board_id_of(param("board_id"))
    with db.Opened() as conn:
        board_role(conn, caller, board_id)
        owner_id, group_id, group_role = conn.execute(
            "SELECT owner_id, group_id, group_role FROM boards WHERE id = ?", (board_id,)).fetchone()
        name_of_admin = admin_name(conn)
        rows = conn.execute(MEMBERS, (board_id,)).fetchall()
        owner_row = None
        if owner_id is not None:
            owner_row = conn.execute("SELECT id, display_name, 'owner', caller_id IS NOT NULL, email "
                                     "FROM people WHERE id = ?", (owner_id,)).fetchone()
        group = None
        if group_id is not None:
            name = conn.execute("SELECT name FROM groups WHERE id = ?", (group_id,)).fetchone()
            people = conn.execute(GROUP_PEOPLE, (board_id, group_id, board_id)).fetchall()
            group = {"id": group_id, "name": name[0] if name else "", "role": group_role,
                     "people": [{"id": pid, "display_name": n, "email": email, "joined": bool(j),
                                 "own_row": bool(own), "color": person_color(pid, email)}
                                for pid, n, j, email, own in people]}
        mine = None if is_host(caller) else me(conn, caller)["id"]
    by_name = lambda m: (m["display_name"].lower(), m["id"])  # noqa: E731
    rest = sorted((member_out(pid, n, r, j, owner_id, email=e) for pid, n, r, j, e in rows if pid != owner_id),
                  key=by_name)
    owner = [member_out(*owner_row[:4], owner_id, email=owner_row[4])] if owner_row else []
    host_row = {"host": True, "owner": owner_id is None, "id": None, "display_name": name_of_admin,
                "role": "host", "joined": True, "color": presence.color_of(ADMIN_ID)}
    return {"members": [host_row] + owner + rest, "group": group, "me": "admin" if mine is None else mine}


def group_id_param(name="group_id"):
    """group_id as sent: a Group id, or "" for "No group". A missing field (a
    tab or a Pana still on 0.13.x) counts as empty."""
    if os.environ.get("TRICK_PAYLOAD_" + name.upper()) is None:
        return ""
    value = payload(name)
    if value == "" or value is None:
        return ""
    return group_id_of(value)


def create_board(caller):
    """A new empty board owned by the caller, in the Group picked or "No group".
    Any Group may be picked; the caller need not be in it (step 17). No members
    row is made for the Owner."""
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    group_id = group_id_param() or None
    now = int(time.time())
    with db.Opened() as conn:
        owner = None if is_host(caller) else me(conn, caller)
        with db.Write(conn):
            if group_id is not None:
                group_exists(conn, group_id)
            board_id = db.new_id()
            # owner_email stays in step with owner_id, so 0.2.1 can still read it.
            conn.execute("INSERT INTO boards (id, name, created_at, owner_id, owner_email, group_id, "
                         "group_role) VALUES (?, ?, ?, ?, ?, ?, 'editor')",
                         (board_id, name, now, owner and owner["id"], owner and owner["email"], group_id))
        board = one_board(conn, caller, board_id)
    return {"board": board}


def group_role_param():
    """group_role as sent: "" or "editor". A Group always gets "can edit" since
    11 Dec 2026, so "viewer" is refused."""
    value = payload("group_role")
    if value not in ("", None, "editor"):
        raise Fail("bad_input", "A Group always gets can edit: group_role must be editor or empty.")


def set_board_group(caller):
    """Sets the board's Group ("No group" when empty). The Group always gets
    "can edit". Owner of the board. Applies on everyone's next call. Safe to repeat."""
    board_id = board_id_of(payload("board_id"))
    if os.environ.get("TRICK_PAYLOAD_GROUP_ID") is None:
        raise Fail("bad_input", "group_id is missing.")
    group_id = group_id_param() or None
    group_role_param()
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            votes.refuse_change(conn, board_id)
            if group_id is not None:
                group_exists(conn, group_id)
            conn.execute("UPDATE boards SET group_id = ?, group_role = 'editor' WHERE id = ?",
                         (group_id, board_id))
            # A new Group starts with everyone in it; removals were for the old one.
            conn.execute("DELETE FROM board_excluded WHERE board_id = ?", (board_id,))
        board = one_board(conn, caller, board_id)
    return {"board": board}


def rename_board(caller):
    board_id = board_id_of(payload("board_id"))
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            votes.refuse_change(conn, board_id)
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
            sql += " AND " + SEES
            args["p"] = me(conn, caller)["id"]
        rows = conn.execute(sql, args).fetchall()
    return {"thumbnails": [{"board_id": b, "board_version": v, "type": t,
                            "image": base64.b64encode(img).decode("ascii")} for b, v, t, img in rows]}


# ---- duplicate, Trash and housekeeping (whiteboard-backend.md, sections 10 and 14) ----

# The boards in Trash a caller may see: every one for the Host and Admins, else
# the ones they own.
TRASH_OF = {True: "b.deleted_at IS NOT NULL",
            False: "b.deleted_at IS NOT NULL AND b.owner_id = ?"}


def trash_args(conn, caller):
    if is_admin(caller):
        return ()
    return (me(conn, caller)["id"],)


def duplicate_board(caller):
    """A new board with the live elements of this one, same ids, board version 1.
    Content only: no members, "No group", no votes or tombstones; the thumbnail
    is copied (copy_thumbnail). The caller owns the copy, also the Host or an
    Admin duplicating someone else's board. A group_id from an old tab is ignored."""
    board_id = board_id_of(payload("board_id"))
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    now = int(time.time())
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        owner = None if is_host(caller) else me(conn, caller)
        with db.Write(conn):
            new_id = db.new_id()
            count = conn.execute("SELECT COUNT(*) FROM elements WHERE board_id = ? AND deleted = 0",
                                 (board_id,)).fetchone()[0]
            # A Group always gets "can edit", so the copy stores editor too.
            conn.execute("INSERT INTO boards (id, name, created_at, version, element_count, owner_id, owner_email, "
                         "group_role) VALUES (?, ?, ?, ?, ?, ?, ?, 'editor')",
                         (new_id, name, now, 1 if count else 0, count, owner and owner["id"],
                          owner and owner["email"]))
            conn.execute("INSERT INTO elements (board_id, id, type, data, z, version, updated_by, via, "
                         "updated_at, deleted) SELECT ?, id, type, data, z, 1, updated_by, via, ?, 0 "
                         "FROM elements WHERE board_id = ? AND deleted = 0", (new_id, now, board_id))
            copy_thumbnail(conn, board_id, new_id, 1 if count else 0, now)
        board = one_board(conn, caller, new_id)
    return {"board": board}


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
            votes.refuse_change(conn, board_id)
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
        board = one_board(conn, caller, board_id)
    return {"board": board}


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
    """Boards in Trash that the caller owns (every one, for the Host and
    Admins), newest deletion first, with the days left before
    they are gone for good."""
    now = clock.now()
    with db.Opened() as conn:
        admin = is_admin(caller)
        rows = conn.execute("SELECT b.id, b.name, b.deleted_at, b.element_count FROM boards b WHERE "
                            + TRASH_OF[admin] + " ORDER BY b.deleted_at DESC, b.id",
                            trash_args(conn, caller)).fetchall()
    return {"boards": [trash_row(i, d, now, n, c) for i, n, d, c in rows]}


def housekeeping(caller):
    """Runs housekeeping now, for the weekly routine. The Host only."""
    host_only(caller)
    with db.Opened() as conn:
        conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
                     (hk.LAST_RUN, str(int(clock.now()))))
        return hk.run(conn, HOUSEKEEPING_BUDGET)


HOUSEKEEPING_BUDGET = 20.0  # seconds: the call itself must answer within the platform's 30 s


def set_admin_name(caller):
    host_only(caller)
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
            if is_host(caller):
                conn.execute("UPDATE host SET display_name = ? WHERE id = 1", (name,))
            else:
                conn.execute("UPDATE people SET display_name = ? WHERE id = ?",
                             (name, me(conn, caller)["id"]))
    return {"display_name": name}


# ---- Screen language (set by a Pana from its boss's most used chat language) ----
LANGUAGES = ("en", "es", "pt")


def language_key(conn, caller):
    """The languages row key: 'admin' for the Host, else the People id."""
    return ADMIN_ID if is_host(caller) else me(conn, caller)["id"]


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
    """The owner's person id, or None when the Host owns the board."""
    return conn.execute("SELECT owner_id FROM boards WHERE id = ?", (board_id,)).fetchone()[0]


def set_member(caller):
    """Adds a person from the People list to a board, or changes their role."""
    board_id = board_id_of(payload("board_id"))
    person_id = person_id_of(payload("person_id"))
    role = role_of(payload("role"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            votes.refuse_change(conn, board_id)
            return put_member(conn, board_id, person_id, role)


def add_circle_member(caller):
    """Adds a person from the host's Circle to a board in one step: into the
    People list first (not yet bound, as add_person does), then as a member.
    The picker names them by circle_key, so only the Host ever sees an email."""
    board_id = board_id_of(payload("board_id"))
    key = circle_key_of(payload("circle_key"))
    role = role_of(payload("role"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        votes.refuse_change(conn, board_id)
    match = [(n, e) for n, e in fetch_circle() if circle_key(e) == key]
    if not match:
        raise Fail("not_in_circle", "This person is not in the host's Circle any more.")
    name, email = match[0]
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            votes.refuse_change(conn, board_id)
            person_id = person_from_circle(conn, email, name)[0]
            return put_member(conn, board_id, person_id, role)


def put_member(conn, board_id, person_id, role):
    """Adds the person to the board, or changes their role. Inside db.Write."""
    found = conn.execute("SELECT email, display_name, caller_id IS NOT NULL FROM people p WHERE id = ?",
                         (person_id,)).fetchone()
    if found is None:
        raise Fail("not_in_people", "This person is not in the People list.")
    email, name, joined = found
    if person_id == board_owner(conn, board_id):
        raise Fail("owner_fixed", "The board's Owner always edits; their Role does not change.")
    conn.execute("DELETE FROM board_excluded WHERE board_id = ? AND person_id = ?", (board_id, person_id))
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
    return {"member": member_out(person_id, name, role, joined, None, email=email)}


def caller_id_of(conn, person_id):
    row = conn.execute("SELECT caller_id FROM people WHERE id = ?", (person_id,)).fetchone()
    return row[0] if row else None


def remove_member(caller):
    """Takes the person's own row off the board (they keep the Group's access, if
    any); a Group person with no own row loses the Group's access to this board
    alone (a board_excluded row). Then their presence file. The Host is not a row and the Owner is
    refused, so neither can be removed. No row: nothing changes, still ok."""
    board_id = board_id_of(payload("board_id"))
    person_id = person_id_of(payload("person_id"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            votes.refuse_change(conn, board_id)
            if person_id == board_owner(conn, board_id):
                raise Fail("owner_fixed", "The board's Owner can't be removed from it.")
            had_row = conn.execute("DELETE FROM members WHERE board_id = ? AND person_id = ?",
                                   (board_id, person_id)).rowcount
            # An own row removed: they fall back to the Group's access ("Use group
            # access"). No own row: a Group person removed alone is excluded.
            in_group = not had_row and conn.execute(
                "SELECT 1 FROM boards b JOIN group_people gp ON gp.group_id = b.group_id "
                "WHERE b.id = ? AND gp.person_id = ?", (board_id, person_id)).fetchone()
            if in_group:
                conn.execute("INSERT OR IGNORE INTO board_excluded (board_id, person_id) VALUES (?, ?)",
                             (board_id, person_id))
            gone = caller_id_of(conn, person_id)
    presence.remove(board_id, gone)
    return {"removed": person_id}


# ---- People (whiteboard-backend.md, sections 10 and 11) ----

def person_out(row, full):
    """One person. Only the Host (full) gets the email, as a second line that
    tells two people apart, the source, the last visit, the Admin mark and the
    person's Group ids, and how many boards they own, Trash included: the count
    remove_person would answer (issue #185)."""
    person_id, email, name, joined, source, seen, in_groups, admin, owned = row
    p = {"id": person_id, "display_name": name, "email": email, "joined": bool(joined),
         "color": person_color(person_id, email)}
    if full:
        p.update({"source": source, "seen_at": seen, "admin": bool(admin),
                  "groups": json.loads(in_groups or "[]"), "owned": owned})
    return p


PEOPLE = ("SELECT p.id, p.email, p.display_name, p.caller_id IS NOT NULL, p.source, p.seen_at, "
          "(SELECT json_group_array(gp.group_id) FROM group_people gp WHERE gp.person_id = p.id), "
          "p.admin, (SELECT COUNT(*) FROM boards b WHERE b.owner_id = p.id) FROM people p")


def list_people(caller):
    """Every person, by display name, for anyone: the picker in "Who has access",
    and for the Host, People and "Add people" to a Group. Plus the Host's
    Circle people not yet in People."""
    with db.Opened() as conn:
        rows = conn.execute(PEOPLE + " ORDER BY p.display_name COLLATE NOCASE, p.id").fetchall()
    full = is_host(caller)
    listed = {r[1] for r in rows}
    try:
        circle = [c for c in fetch_circle(LIST_CIRCLE_TIMEOUT) if c[1] not in listed]
        circle_ok = True
    except Fail:
        circle, circle_ok = [], False
    return {"people": [person_out(r, full) for r in rows],
            "circle": [circle_out(n, e, full) for n, e in circle],
            "circle_ok": circle_ok}


def circle_key(email):
    """An opaque key for a Circle entry, so the picker never needs the email."""
    return hashlib.sha256(norm_email(email).encode("utf-8")).hexdigest()[:16]


def circle_key_of(value):
    if not isinstance(value, str) or not re.match(r"^[0-9a-f]{16}$", value):
        raise Fail("bad_input", "circle_key must be 16 hex characters.")
    return value


def circle_out(name, email, full):
    c = {"key": circle_key(email), "display_name": name, "email": email}
    if full:
        c["display_name"] = circle_name(name, email)
    return c


def bool_of(value, what):
    if not isinstance(value, bool):
        raise Fail("bad_input", "%s must be true or false." % what)
    return value


def add_person(caller):
    """Adds a person from the Host's Circle to People, not yet bound. The email
    comes from read_circle, never typed: it only matches the person on their
    first call. Adding someone already listed answers their row."""
    host_only(caller)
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
    """Changes the name of a person in People. An empty name keeps the stored
    one. `manager`, still in the schema, is ignored since 0.14.0."""
    host_only(caller)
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


def set_admin(caller):
    """Marks or unmarks a person in People as an Admin. The Host only (step 17).
    The Host is not in People, so nobody can unmark them. Takes effect on the
    person's next call. Safe to repeat."""
    host_only(caller)
    person_id = person_id_of(payload("person_id"))
    admin = bool_of(payload("admin"), "admin")
    with db.Opened() as conn:
        with db.Write(conn):
            done = conn.execute("UPDATE people SET admin = ? WHERE id = ?", (int(admin), person_id)).rowcount
            if not done:
                raise Fail("not_found", "There is no such person in the People list.")
            row = conn.execute(PEOPLE + " WHERE p.id = ?", (person_id,)).fetchone()
    return {"person": person_out(row, True)}


def remove_person(caller):
    """Takes a person off every board, out of every Group and out of People, an
    Admin included. The Host becomes the Owner of the boards they owned, Trash
    included; the boards keep their Group and other rows. Whiteboard cannot
    stop the Pana share: if they call again, they come back as a new visit with
    access to no board. Answers how many boards the Host now owns from them."""
    host_only(caller)
    person_id = person_id_of(payload("person_id"))
    with db.Opened() as conn:
        with db.Write(conn):
            row = conn.execute("SELECT caller_id FROM people WHERE id = ?", (person_id,)).fetchone()
            if row is None:
                raise Fail("not_found", "There is no such person in the People list.")
            boards = [r[0] for r in conn.execute(
                "SELECT board_id FROM members WHERE person_id = ? UNION "
                "SELECT b.id FROM boards b JOIN group_people gp ON gp.group_id = b.group_id "
                "WHERE gp.person_id = ? UNION SELECT id FROM boards WHERE owner_id = ?",
                (person_id, person_id, person_id))]
            conn.execute("DELETE FROM members WHERE person_id = ?", (person_id,))
            conn.execute("DELETE FROM board_excluded WHERE person_id = ?", (person_id,))
            conn.execute("DELETE FROM group_people WHERE person_id = ?", (person_id,))
            owned = conn.execute("UPDATE boards SET owner_id = NULL, owner_email = NULL WHERE owner_id = ?",
                                 (person_id,)).rowcount
            conn.execute("DELETE FROM languages WHERE person_id = ?", (person_id,))
            conn.execute("DELETE FROM people WHERE id = ?", (person_id,))
    for board_id in boards:
        presence.remove(board_id, row[0])
    return {"removed": person_id, "boards": owned}


# ---- Groups (whiteboard-backend.md, sections 4 and 10) ----
# A Group is a named set of people from People. Only the Host creates, renames
# and deletes Groups and decides who is in them. A board belongs to one Group at
# most (`boards.group_id`), and everyone in it gets the board's group_role
# (core/caller.py, board_role). Groups have no managers since 0.16.0.

def group_id_of(value):
    if not is_board_id(value):  # a Group id has the same shape as a board id
        raise Fail("bad_input", "group_id is not a Group id.")
    return value


def group_name_of(value):
    return check_text(value, "name", limits.MAX_GROUP_NAME)


def json_list(value, what):
    """A JSON list sent as a string, like sync's changes. "" or "[]" is empty."""
    if value == "" or value is None:
        return []
    if not isinstance(value, str):
        raise Fail("bad_input", "%s must be a JSON list in a string." % what)
    try:
        items = loads(value)
    except ValueError:
        raise Fail("bad_input", "%s is not JSON." % what)
    if not isinstance(items, list):
        raise Fail("bad_input", "%s must be a JSON list." % what)
    if len(items) > limits.MAX_GROUP_PEOPLE:
        raise Fail("too_large", "%s has more than %d items." % (what, limits.MAX_GROUP_PEOPLE))
    return items


def unique(values):
    out = []
    for v in values:
        if v not in out:
            out.append(v)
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


def group_out(conn, row):
    """One Group, as list_groups answers it: its people, how many, and how many
    boards use it, Trash included (the count delete_group would answer)."""
    group_id, name = row
    boards = conn.execute("SELECT COUNT(*) FROM boards WHERE group_id = ?", (group_id,)).fetchone()[0]
    rows = conn.execute(
        "SELECT p.id, p.display_name, p.caller_id IS NOT NULL, p.email FROM group_people gp "
        "JOIN people p ON p.id = gp.person_id WHERE gp.group_id = ? "
        "ORDER BY p.display_name COLLATE NOCASE, p.id", (group_id,)).fetchall()
    return {"id": group_id, "name": name, "count": len(rows), "boards": boards,
            "people": [{"id": r[0], "display_name": r[1], "joined": bool(r[2]),
                        "color": person_color(r[0], r[3])} for r in rows]}


def one_group(conn, group_id):
    return group_out(conn, conn.execute("SELECT id, name FROM groups WHERE id = ?", (group_id,)).fetchone())


def list_groups(caller):
    """Every Group by name, with its people, for anyone: any Collaborator may
    put their board in any Group."""
    with db.Opened() as conn:
        return {"groups": [group_out(conn, r) for r in all_groups(conn)]}


def create_group(caller):
    """A new empty Group. The Host only."""
    host_only(caller)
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
            group = one_group(conn, group_id)
    return {"group": group}


def rename_group(caller):
    host_only(caller)
    group_id = group_id_of(payload("group_id"))
    name = group_name_of(payload("name"))
    with db.Opened() as conn:
        with db.Write(conn):
            group_exists(conn, group_id)
            name_free(conn, name, group_id)
            conn.execute("UPDATE groups SET name = ? WHERE id = ?", (name, group_id))
            group = one_group(conn, group_id)
    return {"group": group}


def delete_group(caller):
    """Deletes a Group at any time, in one write transaction: its boards, Trash
    included, get "No group" (their group_role is left as it was), then its
    people rows and the Group go. Answers how many boards lost the Group."""
    host_only(caller)
    group_id = group_id_of(payload("group_id"))
    with db.Opened() as conn:
        with db.Write(conn):
            group_exists(conn, group_id)
            boards = conn.execute("UPDATE boards SET group_id = NULL WHERE group_id = ?",
                                  (group_id,)).rowcount
            conn.execute("DELETE FROM group_people WHERE group_id = ?", (group_id,))
            conn.execute("DELETE FROM groups WHERE id = ?", (group_id,))
    return {"deleted": group_id, "boards": boards}


def add_group_person(caller):
    """Puts people in the Group: person ids from People, and Circle keys, which
    are added to People first (as add_circle_member does). Either list may be
    empty. Every id must be in People and every key in the Circle, or nothing is
    added. Someone already in it is left as they are. The Host only."""
    host_only(caller)
    group_id = group_id_of(payload("group_id"))
    person_ids = unique(person_id_of(v) for v in json_list(payload("person_ids"), "person_ids"))
    keys = unique(circle_key_of(v) for v in json_list(
        payload("circle_keys") if os.environ.get("TRICK_PAYLOAD_CIRCLE_KEYS") is not None else "",
        "circle_keys"))
    found = []
    if keys:
        circle = {circle_key(e): (n, e) for n, e in fetch_circle()}
        for key in keys:
            if key not in circle:
                raise Fail("not_in_circle", "A person is not in the host's Circle any more.")
            found.append(circle[key])
    with db.Opened() as conn:
        with db.Write(conn):
            group_exists(conn, group_id)
            for person_id in person_ids:
                if conn.execute("SELECT 1 FROM people WHERE id = ?", (person_id,)).fetchone() is None:
                    raise Fail("not_in_people", "A person is not in the People list: %s." % person_id)
            for name, email in found:  # rolled back by db.Write if anything fails below
                person_id = person_from_circle(conn, email, name)[0]
                if person_id not in person_ids:
                    person_ids.append(person_id)
            now = int(time.time())
            for person_id in person_ids:
                conn.execute("INSERT OR IGNORE INTO group_people (group_id, person_id, manager, added_at) "
                             "VALUES (?, ?, 0, ?)", (group_id, person_id, now))
            count = conn.execute("SELECT COUNT(*) FROM group_people WHERE group_id = ?",
                                 (group_id,)).fetchone()[0]
            if count > limits.MAX_GROUP_PEOPLE:
                raise Fail("limit_reached", "A Group has at most %d people." % limits.MAX_GROUP_PEOPLE)
            group = one_group(conn, group_id)
    return {"group": group}


def remove_group_person(caller):
    """Takes a person out of the Group. Only the access that came through the
    Group goes: their own boards and own rows stay. The Host only."""
    host_only(caller)
    group_id = group_id_of(payload("group_id"))
    person_id = person_id_of(payload("person_id"))
    with db.Opened() as conn:
        with db.Write(conn):
            group_exists(conn, group_id)
            done = conn.execute("DELETE FROM group_people WHERE group_id = ? AND person_id = ?",
                                (group_id, person_id)).rowcount
            if not done:
                raise Fail("not_in_group", "This person is not in the Group.")
            group = one_group(conn, group_id)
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
    The name is cleaned of control characters and can be empty: only the Host's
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
    """A Circle name for the Host, who also sees the email: never empty."""
    return name or email.split("@")[0]


def read_circle(caller):
    host_only(caller)
    circle = fetch_circle()
    with db.Opened() as conn:
        listed = {r[0] for r in conn.execute("SELECT email FROM people")}
    return {"people": [{"display_name": circle_name(n, e), "email": e, "listed": e in listed} for n, e in circle]}


# ---- shared timer and voting (whiteboard-backend.md, section 10) ----

def update_timer(caller):
    board_id = board_id_of(payload("board_id"))
    with db.Opened() as conn:
        with db.Write(conn):
            board_role(conn, caller, board_id)
            return timers.update(conn, board_id, payload("action"), payload("revision"), payload("minutes"))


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


def show_vote_results(caller):
    round_id = payload("round_id")
    return vote_call(caller, lambda conn, b, role: votes.show(conn, b, role, round_id))


def list_votes(caller):
    """Past votes (#216): every ended round of the board, newest first, with
    totals only. A query: nothing is written."""
    board_id = board_id_of(param("board_id"))
    with db.Opened() as conn:
        board_role(conn, caller, board_id)
        return {"votes": votes.history(conn, board_id)}


# name -> (function, "query" or "event")
CALLS = {
    "overview": (overview, "query"),
    "probe": (probe, "query"),
    "probe_echo": (probe_echo, "event"),
    "list_boards": (list_boards, "query"),
    "get_board": (get_board, "query"),
    "read_board_text": (read_board_text, "query"),
    "list_votes": (list_votes, "query"),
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
    "set_board_group": (set_board_group, "event"),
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
    "list_groups": (list_groups, "query"),
    "create_group": (create_group, "event"),
    "rename_group": (rename_group, "event"),
    "delete_group": (delete_group, "event"),
    "add_group_person": (add_group_person, "event"),
    "remove_group_person": (remove_group_person, "event"),
    "update_timer": (update_timer, "event"),
    "start_vote": (start_vote, "event"),
    "end_vote": (end_vote, "event"),
    "vote": (vote, "event"),
    "clear_vote_results": (clear_vote_results, "event"),
    "show_vote_results": (show_vote_results, "event"),
}

# Calls that do not find the caller in the People list first: the probe must
# answer even when storage is broken, and the health check is the Host's.
NO_PERSON = {"overview", "probe", "probe_echo"}


# ---- the wrapper ----

def run(name):
    entry = CALLS.get(name)
    if entry is None:
        # Also the calls removed in 0.16.0 (set_owner, the access requests and
        # Group managers): an old tab reloads on this code.
        raise Fail("unknown_call", "Unknown call: %s." % name[:60])
    fn, kind = entry
    given = "event" if os.environ.get("TRICK_EVENT") else "query"
    if kind != given:
        raise Fail("bad_input", "%s is a %s, not a %s." % (name, kind, given))
    caller = read_caller()
    if not is_host(caller):
        # Every call adds or binds the Collaborator's People row (section 11),
        # named from the Circle or the email (issue #65); me() also marks an
        # Admin (issue #122). overview, the Host's health check, only looks the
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

"""The dispatcher for every call except pull and sync (pizarra-backend.md, section 3).

scripts/run.sh starts it as `python3 -I backend/app.py <name>`. One function per
call. main() reads the caller, runs the call, and prints one JSON document with
exit 0, whatever happens. Tracebacks go to stderr, which only the server log sees.
"""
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

from core import db, limits, presence  # noqa: E402
from core.caller import (admin_name, admin_only, board_role, is_admin, me, need,  # noqa: E402
                         need_manager, norm_email, read_caller)
from core.errors import Fail, check_text, internal  # noqa: E402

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


# ---- inputs (pizarra-backend.md, section 3, "Reading inputs") ----

BOARD_ID = re.compile(r"^[A-Za-z0-9]{16}$")
ELEMENT_ID = re.compile(r"^[A-Za-z0-9_-]{16,32}$")
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def param(name):
    """A query parameter, raw. A missing one is an empty string."""
    value = os.environ.get("TRICK_PARAM_" + name.upper(), "")
    if len(value.encode("utf-8", "surrogateescape")) > limits.MAX_FIELD_BYTES:
        raise Fail("too_large", "%s is too large." % name)
    return value


def payload(name):
    """An event field, JSON-decoded once. Every field the schema names is required."""
    raw = os.environ.get("TRICK_PAYLOAD_" + name.upper())
    if raw is None:
        raise Fail("bad_input", "%s is missing." % name)
    if len(raw.encode("utf-8", "surrogateescape")) > limits.MAX_FIELD_BYTES:
        raise Fail("too_large", "%s is too large." % name)
    try:
        return json.loads(raw)
    except ValueError:
        raise Fail("bad_input", "%s is not JSON." % name)


def board_id_of(value):
    if not isinstance(value, str) or not BOARD_ID.match(value):
        raise Fail("bad_input", "board_id is not a board id.")
    return value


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


# ---- boards and members (pizarra-backend.md, section 10) ----

UPDATED_AT = ("COALESCE((SELECT MAX(e.updated_at) FROM elements e WHERE e.board_id = b.id), "
              "b.created_at)")


def board_row(id_, name, role, updated_at, element_count):
    return {"id": id_, "name": name, "role": role, "updated_at": updated_at,
            "element_count": element_count}


def or_none(name):
    return name or None


def list_boards(caller):
    """Boards the caller belongs to, not in Trash; every board for the admin.
    A guest's first call adds them to the People list (in run(), before this)."""
    with db.Opened() as conn:
        if is_admin(caller):
            rows = conn.execute(
                "SELECT b.id, b.name, 'admin', %s, b.element_count FROM boards b "
                "WHERE b.deleted_at IS NULL" % UPDATED_AT).fetchall()
        else:
            email = me(conn, caller)["email"]
            rows = conn.execute(
                "SELECT b.id, b.name, CASE WHEN b.owner_email = m.email THEN 'owner' ELSE m.role END, "
                "%s, b.element_count FROM boards b "
                "JOIN members m ON m.board_id = b.id AND m.email = ? "
                "WHERE b.deleted_at IS NULL" % UPDATED_AT, (email,)).fetchall()
        mine = me(conn, caller)
        name_of_admin = admin_name(conn)
    boards = [board_row(*r) for r in rows]
    boards.sort(key=lambda b: (-b["updated_at"], b["name"].lower(), b["id"]))
    return {"boards": boards, "is_admin": is_admin(caller), "is_manager": mine["manager"],
            "admin_name": or_none(name_of_admin), "my_name": or_none(mine["display_name"])}


def element_out(id_, type_, data, z, version, updated_by, via):
    el = json.loads(data)
    el.update({"id": id_, "type": type_, "z": z, "version": version,
               "updated_by": updated_by, "via": via})
    return el


def get_board(caller):
    """One page of live elements, by id. The first page (empty cursor) carries the
    board's name, the caller's role and as_of, the board version to pull from
    after the last page. Each page stays under about MAX_REPLY_BYTES."""
    board_id = board_id_of(param("board_id"))
    cursor = param("cursor")
    if cursor and not ELEMENT_ID.match(cursor):
        raise Fail("bad_input", "cursor is not an element id.")
    with db.Opened() as conn:
        role = board_role(conn, caller, board_id)
        # One read transaction, so as_of and the page come from one WAL snapshot.
        conn.execute("BEGIN")
        try:
            name, as_of = conn.execute(
                "SELECT name, version FROM boards WHERE id = ?", (board_id,)).fetchone()
            rows = conn.execute(
                "SELECT id, type, data, z, version, updated_by, via FROM elements "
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


MEMBERS = ("SELECT m.email, COALESCE(p.display_name, ''), m.role, COALESCE(p.manager, 0), "
           "p.caller_id IS NOT NULL FROM members m LEFT JOIN people p ON p.email = m.email "
           "WHERE m.board_id = ?")


def member_out(email, name, role, manager, joined, owner_email):
    owner = email == owner_email
    return {"admin": False, "owner": owner, "email": email, "display_name": name,
            "role": "owner" if owner else role, "manager": bool(manager), "joined": bool(joined)}


def list_members(caller):
    """The admin row first, then the owner, then the other members by display name.
    Names, manager marks and joined come from the People list."""
    board_id = board_id_of(param("board_id"))
    with db.Opened() as conn:
        board_role(conn, caller, board_id)
        owner_email = conn.execute("SELECT owner_email FROM boards WHERE id = ?",
                                   (board_id,)).fetchone()[0]
        name_of_admin = admin_name(conn)
        rows = conn.execute(MEMBERS, (board_id,)).fetchall()
        mine = None if is_admin(caller) else me(conn, caller)["email"]
    others = [member_out(*r, owner_email) for r in rows]
    owner = [m for m in others if m["owner"]]
    rest = sorted((m for m in others if not m["owner"]),
                  key=lambda m: (m["display_name"].lower(), m["email"]))
    admin_row = {"admin": True, "owner": owner_email is None, "email": None,
                 "display_name": name_of_admin, "role": "admin", "manager": True, "joined": True}
    return {"members": [admin_row] + owner + rest, "me": "admin" if mine is None else mine}


def create_board(caller):
    """A new empty board, owned by the caller. Managers and the admin only."""
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    now = int(time.time())
    with db.Opened() as conn:
        need_manager(conn, caller)
        owner = None if is_admin(caller) else me(conn, caller)["email"]
        with db.Write(conn):
            board_id = db.new_id()
            conn.execute("INSERT INTO boards (id, name, created_at, owner_email) VALUES (?, ?, ?, ?)",
                         (board_id, name, now, owner))
            if owner is not None:
                conn.execute("INSERT INTO members (board_id, email, display_name, role) "
                             "VALUES (?, ?, '', 'editor')", (board_id, owner))
    return {"board": board_row(board_id, name, "admin" if owner is None else "owner", now, 0)}


def rename_board(caller):
    board_id = board_id_of(payload("board_id"))
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            conn.execute("UPDATE boards SET name = ? WHERE id = ?", (name, board_id))
    return {"board": {"id": board_id, "name": name}}


def set_admin_name(caller):
    admin_only(caller)
    name = check_text(payload("display_name"), "display_name", limits.MAX_DISPLAY_NAME)
    with db.Opened() as conn:
        with db.Write(conn):
            conn.execute("UPDATE host SET display_name = ? WHERE id = 1", (name,))
    return {"display_name": name}


def set_my_name(caller):
    """The caller's own name in the People list. The admin's name is the host row."""
    name = check_text(payload("display_name"), "display_name", limits.MAX_DISPLAY_NAME)
    with db.Opened() as conn:
        with db.Write(conn):
            if is_admin(caller):
                conn.execute("UPDATE host SET display_name = ? WHERE id = 1", (name,))
            else:
                conn.execute("UPDATE people SET display_name = ? WHERE email = ?",
                             (name, me(conn, caller)["email"]))
    return {"display_name": name}


def board_owner(conn, board_id):
    return conn.execute("SELECT owner_email FROM boards WHERE id = ?", (board_id,)).fetchone()[0]


def set_member(caller):
    """Adds a person from the People list to a board, or changes their role."""
    board_id = board_id_of(payload("board_id"))
    email = email_of(payload("email"))
    role = role_of(payload("role"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            person_row = conn.execute("SELECT display_name, caller_id IS NOT NULL FROM people "
                                      "WHERE email = ?", (email,)).fetchone()
            if person_row is None:
                raise Fail("not_in_people", "This person is not in the People list.")
            if email == board_owner(conn, board_id):
                raise Fail("owner_fixed", "The owner's role changes only by handing the board over.")
            row = conn.execute("SELECT role FROM members WHERE board_id = ? AND email = ?",
                               (board_id, email)).fetchone()
            if row is None:
                count = conn.execute("SELECT COUNT(*) FROM members WHERE board_id = ?",
                                     (board_id,)).fetchone()[0]
                if count >= limits.MAX_MEMBERS:
                    raise Fail("limit_reached", "A board has at most %d members." % limits.MAX_MEMBERS)
                conn.execute("INSERT INTO members (board_id, email, display_name, role) "
                             "VALUES (?, ?, '', ?)", (board_id, email, role))
            else:
                conn.execute("UPDATE members SET role = ? WHERE board_id = ? AND email = ?",
                             (role, board_id, email))
            manager = conn.execute("SELECT manager FROM people WHERE email = ?", (email,)).fetchone()[0]
    return {"member": member_out(email, person_row[0], role, manager, person_row[1], None)}


def caller_id_of(conn, email):
    row = conn.execute("SELECT caller_id FROM people WHERE email = ?", (email,)).fetchone()
    return row[0] if row else None


def remove_member(caller):
    """Deletes the row and the person's presence file. The admin is not a row, and
    the owner is refused, so neither can be removed."""
    board_id = board_id_of(payload("board_id"))
    email = email_of(payload("email"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            if email == board_owner(conn, board_id):
                raise Fail("owner_fixed", "The owner can't be removed. Hand the board over first.")
            row = conn.execute("SELECT 1 FROM members WHERE board_id = ? AND email = ?",
                               (board_id, email)).fetchone()
            if row is None:
                raise Fail("not_found", "There is no such member on this board.")
            conn.execute("DELETE FROM members WHERE board_id = ? AND email = ?", (board_id, email))
            gone = caller_id_of(conn, email)
    presence.remove(board_id, gone)
    return {"removed": email}


def set_owner(caller):
    """Hands the board to another member who is a manager. The old owner keeps
    their editor row; a viewer handed the board becomes an editor."""
    board_id = board_id_of(payload("board_id"))
    email = email_of(payload("email"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "owner")
        with db.Write(conn):
            row = conn.execute("SELECT 1 FROM members WHERE board_id = ? AND email = ?",
                               (board_id, email)).fetchone()
            if row is None:
                raise Fail("not_found", "There is no such member on this board.")
            manager = conn.execute("SELECT manager FROM people WHERE email = ?", (email,)).fetchone()
            if not manager or not manager[0]:
                raise Fail("not_manager", "A board can only be handed to a manager.")
            conn.execute("UPDATE members SET role = 'editor' WHERE board_id = ? AND email = ?",
                         (board_id, email))
            conn.execute("UPDATE boards SET owner_email = ? WHERE id = ?", (email, board_id))
    return {"owner": email}


# ---- the People list (pizarra-backend.md, sections 10 and 11) ----

def list_people(caller):
    """Every person, by display name. Managers use it as the members picker; so
    does an owner whose manager mark was taken away, who still runs their boards."""
    with db.Opened() as conn:
        if not me(conn, caller)["manager"]:
            owns = conn.execute("SELECT 1 FROM boards WHERE owner_email = ? AND deleted_at IS NULL LIMIT 1",
                                (me(conn, caller)["email"],)).fetchone()
            if not owns:
                need_manager(conn, caller)
        rows = conn.execute(
            "SELECT email, display_name, caller_id IS NOT NULL, manager, source, seen_at "
            "FROM people ORDER BY display_name COLLATE NOCASE, email").fetchall()
    full = is_admin(caller)
    people = []
    for email, name, joined, manager, source, seen in rows:
        p = {"email": email, "display_name": name, "joined": bool(joined)}
        if full:
            p.update({"manager": bool(manager), "source": source, "seen_at": seen})
        people.append(p)
    return {"people": people}


def bool_of(value, what):
    if not isinstance(value, bool):
        raise Fail("bad_input", "%s must be true or false." % what)
    return value


def set_person(caller):
    """Adds a person to the People list (as from the Circle, not yet bound), or
    changes the name and manager mark of one already there. An empty name keeps
    the stored one, so the Manager switch never names someone who has not typed
    their own name yet."""
    admin_only(caller)
    email = email_of(payload("email"))
    name = check_text(payload("display_name"), "display_name", limits.MAX_DISPLAY_NAME, empty_ok=True)
    manager = bool_of(payload("manager"), "manager")
    now = int(time.time())
    with db.Opened() as conn:
        with db.Write(conn):
            row = conn.execute("SELECT caller_id, source, seen_at, display_name FROM people "
                               "WHERE email = ?", (email,)).fetchone()
            if row is not None and not name:
                name = row[3]
            if row is None:
                if not name:
                    raise Fail("bad_input", "display_name must not be empty.")
                count = conn.execute("SELECT COUNT(*) FROM people").fetchone()[0]
                if count >= limits.MAX_PEOPLE:
                    raise Fail("limit_reached", "The People list has at most %d people." % limits.MAX_PEOPLE)
                conn.execute("INSERT INTO people (email, display_name, manager, source, added_at) "
                             "VALUES (?, ?, ?, 'circle', ?)", (email, name, int(manager), now))
                row = (None, "circle", None)
            else:
                conn.execute("UPDATE people SET display_name = ?, manager = ? WHERE email = ?",
                             (name, int(manager), email))
    return {"person": {"email": email, "display_name": name, "joined": row[0] is not None,
                       "manager": manager, "source": row[1], "seen_at": row[2]}}


def remove_person(caller):
    """Takes a person off every board and out of the People list. Their boards
    go to the admin. Pizarra cannot stop the Pana share: if they call again,
    they are added again, as a new visit."""
    admin_only(caller)
    email = email_of(payload("email"))
    with db.Opened() as conn:
        with db.Write(conn):
            row = conn.execute("SELECT caller_id FROM people WHERE email = ?", (email,)).fetchone()
            if row is None:
                raise Fail("not_found", "There is no such person in the People list.")
            boards = [r[0] for r in conn.execute("SELECT board_id FROM members WHERE email = ?",
                                                 (email,))]
            conn.execute("DELETE FROM members WHERE email = ?", (email,))
            conn.execute("UPDATE boards SET owner_email = NULL WHERE owner_email = ?", (email,))
            conn.execute("DELETE FROM people WHERE email = ?", (email,))
    for board_id in boards:
        presence.remove(board_id, row[0])
    return {"removed": email}


CIRCLE_PATH = "/tricks/com.pana.panas/_api/queries/get_circle"
CIRCLE_TIMEOUT = 5
CIRCLE_DEFAULT_PORT = "8443"


def circle_url():
    """Where the host's own server answers get_circle, over the loopback.
    PIZARRA_CIRCLE_URL overrides it (tests, dev/server.py). Otherwise the port
    is WEBHOOK_PORT, which every handler inherits from the server, with the
    platform's own default as the fallback (pana-platform.md, section 3)."""
    url = os.environ.get("PIZARRA_CIRCLE_URL", "")
    if url:
        return url
    port = os.environ.get("WEBHOOK_PORT", "")
    if not port.isdigit():
        port = CIRCLE_DEFAULT_PORT
    return "http://127.0.0.1:%s%s" % (port, CIRCLE_PATH)


def fetch_circle():
    """The Circle's people as [(name, email)], or circle_unavailable."""
    import urllib.request
    url = circle_url()
    try:
        with urllib.request.urlopen(url, timeout=CIRCLE_TIMEOUT) as reply:
            body = json.loads(reply.read(4 * 1024 * 1024).decode("utf-8"))
    except Exception as err:  # any failure at all: the route is not documented for tricks
        print("pizarra: read_circle: %s" % type(err).__name__, file=sys.stderr)
        raise Fail("circle_unavailable", "The host's Circle could not be read.")
    people = body.get("people") if isinstance(body, dict) else body
    if not isinstance(people, list):
        raise Fail("circle_unavailable", "The host's Circle answered in an unknown shape.")
    out = []
    for p in people:
        if not isinstance(p, dict):
            continue
        email = norm_email(p.get("email") if isinstance(p.get("email"), str) else "")
        name = p.get("display_name", p.get("name", ""))
        name = name.strip()[:limits.MAX_DISPLAY_NAME] if isinstance(name, str) else ""
        if email and len(email) <= limits.MAX_EMAIL and EMAIL.match(email):
            out.append((name or email.split("@")[0], email))
    return out


def read_circle(caller):
    admin_only(caller)
    circle = fetch_circle()
    with db.Opened() as conn:
        listed = {r[0] for r in conn.execute("SELECT email FROM people")}
    return {"people": [{"display_name": n, "email": e, "listed": e in listed} for n, e in circle]}


# name -> (function, "query" or "event")
CALLS = {
    "overview": (overview, "query"),
    "probe": (probe, "query"),
    "probe_echo": (probe_echo, "event"),
    "list_boards": (list_boards, "query"),
    "get_board": (get_board, "query"),
    "list_members": (list_members, "query"),
    "list_people": (list_people, "query"),
    "read_circle": (read_circle, "query"),
    "create_board": (create_board, "event"),
    "rename_board": (rename_board, "event"),
    "set_admin_name": (set_admin_name, "event"),
    "set_my_name": (set_my_name, "event"),
    "set_member": (set_member, "event"),
    "remove_member": (remove_member, "event"),
    "set_owner": (set_owner, "event"),
    "set_person": (set_person, "event"),
    "remove_person": (remove_person, "event"),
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
    if name not in NO_PERSON and not is_admin(caller):
        # Every call adds or binds the guest's People row (section 11).
        with db.Opened() as conn:
            me(conn, caller)
    out = {"ok": True}
    out.update(fn(caller))
    return out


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
    taken = time.time() - started
    if taken > SLOW_SECONDS:
        print("pizarra slow call: %s %.2fs" % (name, taken), file=sys.stderr)
    sys.stdout.write(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    sys.stdout.write("\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())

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
from core.caller import board_role, host_only, is_host, guest_key, need, norm_email, read_caller  # noqa: E402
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
    """Cheap health check for Backstage. Host only. Must answer on a fresh install."""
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
    if caller["role"] == "owner":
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


def list_boards(caller):
    """Boards the caller belongs to, not in Trash; all of them for the host.
    A guest's rows bound to another Pana user are left out, and nothing is bound
    here: binding happens on the first call to the board itself."""
    with db.Opened() as conn:
        if is_host(caller):
            rows = conn.execute(
                "SELECT b.id, b.name, 'editor', %s, b.element_count FROM boards b "
                "WHERE b.deleted_at IS NULL" % UPDATED_AT).fetchall()
        else:
            email, caller_id = guest_key(caller)
            rows = conn.execute(
                "SELECT b.id, b.name, m.role, %s, b.element_count FROM boards b "
                "JOIN members m ON m.board_id = b.id "
                "WHERE b.deleted_at IS NULL AND m.email = ? "
                "AND (m.caller_id IS NULL OR m.caller_id = ?)" % UPDATED_AT,
                (email, caller_id)).fetchall()
        host_name = conn.execute("SELECT display_name FROM host WHERE id = 1").fetchone()[0]
    boards = [board_row(*r) for r in rows]
    boards.sort(key=lambda b: (-b["updated_at"], b["name"].lower(), b["id"]))
    return {"boards": boards, "is_host": is_host(caller), "host_name": host_name}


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


def list_members(caller):
    """The host row first, then the members by display name."""
    board_id = board_id_of(param("board_id"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "editor")
        host_name = conn.execute("SELECT display_name FROM host WHERE id = 1").fetchone()[0]
        rows = conn.execute(
            "SELECT email, display_name, role, caller_id IS NOT NULL FROM members "
            "WHERE board_id = ? ORDER BY display_name COLLATE NOCASE, email",
            (board_id,)).fetchall()
    members = [{"host": True, "email": None, "display_name": host_name, "role": "editor",
                "joined": True}]
    members += [{"host": False, "email": e, "display_name": n, "role": r, "joined": bool(j)}
                for e, n, r, j in rows]
    me = "host" if is_host(caller) else norm_email(caller["email"])
    return {"members": members, "me": me}


def create_board(caller):
    host_only(caller)
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    now = int(time.time())
    with db.Opened() as conn:
        with db.Write(conn):
            board_id = db.new_id()
            conn.execute("INSERT INTO boards (id, name, created_at) VALUES (?, ?, ?)",
                         (board_id, name, now))
    return {"board": board_row(board_id, name, "editor", now, 0)}


def rename_board(caller):
    board_id = board_id_of(payload("board_id"))
    name = check_text(payload("name"), "name", limits.MAX_NAME)
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "editor")
        with db.Write(conn):
            conn.execute("UPDATE boards SET name = ? WHERE id = ?", (name, board_id))
    return {"board": {"id": board_id, "name": name}}


def set_host_name(caller):
    host_only(caller)
    name = check_text(payload("display_name"), "display_name", limits.MAX_DISPLAY_NAME)
    with db.Opened() as conn:
        with db.Write(conn):
            conn.execute("UPDATE host SET display_name = ? WHERE id = 1", (name,))
    return {"display_name": name}


def set_member(caller):
    """Adds a member, or changes the display name and role of one. A new row
    starts with no caller id; it is bound on the person's first call."""
    board_id = board_id_of(payload("board_id"))
    email = email_of(payload("email"))
    name = check_text(payload("display_name"), "display_name", limits.MAX_DISPLAY_NAME)
    role = role_of(payload("role"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "editor")
        with db.Write(conn):
            row = conn.execute("SELECT caller_id FROM members WHERE board_id = ? AND email = ?",
                               (board_id, email)).fetchone()
            if row is None:
                count = conn.execute("SELECT COUNT(*) FROM members WHERE board_id = ?",
                                     (board_id,)).fetchone()[0]
                if count >= limits.MAX_MEMBERS:
                    raise Fail("limit_reached", "A board has at most %d members." % limits.MAX_MEMBERS)
                conn.execute("INSERT INTO members (board_id, email, display_name, role) "
                             "VALUES (?, ?, ?, ?)", (board_id, email, name, role))
                joined = False
            else:
                conn.execute("UPDATE members SET display_name = ?, role = ? "
                             "WHERE board_id = ? AND email = ?", (name, role, board_id, email))
                joined = row[0] is not None
    return {"member": {"host": False, "email": email, "display_name": name, "role": role,
                       "joined": joined}}


def remove_member(caller):
    """Deletes the row and the person's presence file. The host is not a row, so
    the host can never be removed."""
    board_id = board_id_of(payload("board_id"))
    email = email_of(payload("email"))
    with db.Opened() as conn:
        need(board_role(conn, caller, board_id), "editor")
        with db.Write(conn):
            row = conn.execute("SELECT caller_id FROM members WHERE board_id = ? AND email = ?",
                               (board_id, email)).fetchone()
            if row is None:
                raise Fail("not_found", "There is no such member on this board.")
            conn.execute("DELETE FROM members WHERE board_id = ? AND email = ?", (board_id, email))
    presence.remove(board_id, row[0])
    return {"removed": email}


# name -> (function, "query" or "event")
CALLS = {
    "overview": (overview, "query"),
    "probe": (probe, "query"),
    "probe_echo": (probe_echo, "event"),
    "list_boards": (list_boards, "query"),
    "get_board": (get_board, "query"),
    "list_members": (list_members, "query"),
    "create_board": (create_board, "event"),
    "rename_board": (rename_board, "event"),
    "set_host_name": (set_host_name, "event"),
    "set_member": (set_member, "event"),
    "remove_member": (remove_member, "event"),
}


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

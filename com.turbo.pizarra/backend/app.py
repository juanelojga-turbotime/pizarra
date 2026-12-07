"""The dispatcher for every call except pull and sync (pizarra-backend.md, section 3).

scripts/run.sh starts it as `python3 -I backend/app.py <name>`. One function per
call. main() reads the caller, runs the call, and prints one JSON document with
exit 0, whatever happens. Tracebacks go to stderr, which only the server log sees.
"""
import json
import os
import sqlite3
import sys
import time
import traceback

# -I leaves the script's own folder off sys.path, so add it for `core`.
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from core import db  # noqa: E402
from core.errors import Fail, internal  # noqa: E402

TRICK_DIR = os.path.dirname(HERE)
SLOW_SECONDS = 1.0


# ---- who is calling (pizarra-backend.md, section 11) ----

def read_caller():
    role = os.environ.get("TRICK_CALLER_ROLE", "")
    if role == "owner":
        return {"role": "owner", "id": "host", "email": None, "permission": None}
    if role == "guest":
        return {
            "role": "guest",
            "id": os.environ.get("TRICK_CALLER_ID", ""),
            "email": os.environ.get("TRICK_CALLER_EMAIL", ""),
            "permission": os.environ.get("TRICK_CALLER_PERMISSION", ""),
        }
    raise Fail("no_caller", "The platform gave no caller role.")


def host_only(caller):
    if caller["role"] != "owner":
        raise Fail("host_only", "Only the host can do this.")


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


# name -> (function, "query" or "event")
CALLS = {
    "overview": (overview, "query"),
    "probe": (probe, "query"),
    "probe_echo": (probe_echo, "event"),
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

"""pull and sync: the calls every open board makes about once a second
(whiteboard-backend.md, sections 3, 8 and 9).

scripts/run.sh starts it as `python3 -I -S backend/hot.py <name>`. It imports
only os, sys, json, sqlite3, time and `core`, so it starts fast. It never runs
housekeeping and never writes `people.seen_at`.
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from core import changes, db, limits, pananame, place, presence, timers, votes  # noqa: E402
from core.caller import admin_name, board_role, is_host, me, need, read_caller  # noqa: E402
from core.errors import Fail, internal  # noqa: E402
from core.inputs import board_id_of, loads, param, payload, version_of  # noqa: E402
from core.model import element_out, encode  # noqa: E402

SLOW_SECONDS = 1.0
CHANGES = ("SELECT id, type, data, z, version, updated_by, via, deleted FROM elements "
           "WHERE board_id = ? AND version > ? ORDER BY version, id")


def name_of(conn, caller):
    if is_host(caller):
        return admin_name(conn)
    person = me(conn, caller, touch=False)
    return person["display_name"] or person["email"].split("@")[0]


def email_of(conn, caller):
    """What the caller's colour hashes (presence.color_key): their email, or
    None for the Host, whose caller id is "admin"."""
    return None if is_host(caller) else me(conn, caller, touch=False)["email"]


def board_versions(conn, board_id):
    return conn.execute("SELECT version, floor_version FROM boards WHERE id = ?",
                        (board_id,)).fetchone()


def read_changes(conn, board_id, since, version, floor):
    """(changes, reload). A client behind the floor may have missed a delete; a
    client ahead of the board holds a board that is gone; a reply over
    MAX_REPLY_BYTES is too big to send. Each of those reloads instead."""
    if since == version:
        return [], False
    if since < floor or since > version:
        return [], True
    out, size = [], 2000
    for row in conn.execute(CHANGES, (board_id, since)):
        el = element_out(*row)
        size += len(encode(el).encode("utf-8")) + 1
        if size > limits.MAX_REPLY_BYTES:
            return [], True
        out.append(el)
    return out, False


def answer(role, version, changed, reload_, files, caller, vote, timer):
    """`me` and `holding` are the caller's own id and fresh holds, with their
    first-held times, so the browser can tell whose hold came first."""
    return {"version": version, "role": role, "changes": changed,
            "presence": presence.out(files, caller["id"]),
            "me": caller["id"], "holding": presence.own(files, caller["id"]),
            "my_color": presence.color_for(files, caller["id"]),
            "pana_names": presence.pana_names(files),
            "vote": vote, "timer": timer, "reload": reload_}


def pull(caller):
    board_id = board_id_of(param("board_id"))
    since = version_of(param("since_version"))
    given = presence.parse(param("presence"))
    with db.Opened() as conn:
        role = board_role(conn, caller, board_id, touch=False)
        presence.write(board_id, caller["id"], name_of(conn, caller), given,
                       can_hold=role != "viewer", pana_name=pananame.own(caller),
                       email=email_of(conn, caller))
        # One read transaction, so the version and the changes agree.
        conn.execute("BEGIN")
        try:
            version, floor = board_versions(conn, board_id)
            changed, reload_ = read_changes(conn, board_id, since, version, floor)
            vote = votes.state(conn, board_id, caller, role)
            timer = timers.state(conn, board_id)
        finally:
            conn.execute("COMMIT")
    return answer(role, version, changed, reload_, presence.read_mine(board_id, caller["id"]), caller, vote, timer)


def parse_changes(raw):
    if not isinstance(raw, str):
        raise Fail("bad_input", "changes must be a JSON string.")
    try:
        items = loads(raw)
    except ValueError:
        raise Fail("bad_input", "changes is not JSON.")
    if not isinstance(items, list):
        raise Fail("bad_input", "changes must be a list.")
    if len(items) > limits.MAX_CHANGES:
        raise Fail("limit_reached", "A sync call carries at most %d changes." % limits.MAX_CHANGES)
    return items


def sync(caller):
    board_id = board_id_of(payload("board_id"))
    since = version_of(payload("since_version"))
    items = parse_changes(payload("changes"))
    given = presence.parse(payload("presence"))
    with db.Opened() as conn:
        role = board_role(conn, caller, board_id, touch=False)
        need(role, "editor")
        name = name_of(conn, caller)
        # The caller's file first: their own hold must count in the lock.
        mine = presence.write(board_id, caller["id"], name, given, pana_name=pananame.own(caller),
                              email=email_of(conn, caller))
        holders = presence.holders(presence.read_all(board_id))
        refused = []
        with db.Write(conn):
            row = board_versions(conn, board_id)
            if row is None:
                raise Fail("not_found", "There is no such board.")
            version, floor = row
            if items:
                # The board is read-only while a round runs, after a short grace window (#169).
                votes.refuse_change(conn, board_id, grace=True)
            board = changes.Board(conn, board_id, version, caller["id"], name, holders,
                                  pana_name=(mine or {}).get("pana_name", "") or "")
            # What a Pana left out is filled in, and refs swapped for ids (section 7).
            ready = place.prepare(conn, board_id, items, holders, caller["id"])
            for change in ready.items:
                if isinstance(change, place.Grow):
                    # A section grows only if something was placed in it.
                    if not any(eid in board.changed for eid in change.members):
                        continue
                    change = change.change
                if isinstance(change, place.Refused):
                    change, fail = change.change, change.fail
                else:
                    fail = changes.apply_fail(board, change)
                if fail:
                    refused.append(refusal(change, fail, ready))
            changes.free_ends(board)
            # A deleted element gives its votes back (section 10, "Voting").
            votes.forget(conn, board_id, board.deleted)
            if board.changed:
                count = conn.execute("SELECT element_count FROM boards WHERE id = ?",
                                     (board_id,)).fetchone()[0] + board.count_delta
                if board.count_delta > 0 and count > limits.MAX_ELEMENTS:
                    raise Fail("limit_reached",
                               "A board has at most %d elements." % limits.MAX_ELEMENTS)
                version = board.new_version
                conn.execute("UPDATE boards SET version = ?, element_count = ? WHERE id = ?",
                             (version, count, board_id))
            changed, reload_ = read_changes(conn, board_id, since, version, floor)
            vote = votes.state(conn, board_id, caller, role)
            timer = timers.state(conn, board_id)
        if given is not None and given["via"] == "pana":
            # A Pana holds what it changed for HOLD_SECONDS, so others see it working.
            presence.write(board_id, caller["id"], name, given,
                           holding_override=list(dict.fromkeys(board.changed)),
                           pana_name=pananame.own(caller), email=email_of(conn, caller))
    out = answer(role, version, changed, reload_, presence.read_mine(board_id, caller["id"]), caller, vote, timer)
    written = set(board.created)
    out.update({"refused": refused,
                "ids": {ref: eid for ref, eid in ready.refs.items() if eid in written},
                "created": board.created})
    return out


def refusal(change, fail, ready):
    """One entry of `refused`: the change's id (and ref, for a create that had
    one), the code, and the English detail a Pana reads."""
    eid = changes.change_id(change)
    out = {"id": eid, "code": fail.code, "detail": fail.detail}
    is_create = isinstance(change, dict) and change.get("op") == "create"
    ref = ready.ref_of.get(eid) if is_create and isinstance(eid, str) else None
    if is_create and ref is None:
        ref = change.get("_ref")  # a ref used twice in the call
    if ref is not None:
        out["ref"] = ref
    return out


CALLS = {
    "pull": (pull, "query"),
    "sync": (sync, "event"),
}


def run(name):
    entry = CALLS.get(name)
    if entry is None:
        raise Fail("bad_input", "Unknown call: %s." % name[:60])
    fn, kind = entry
    given = "event" if os.environ.get("TRICK_EVENT") else "query"
    if kind != given:
        raise Fail("bad_input", "%s is a %s, not a %s." % (name, kind, given))
    out = {"ok": True}
    out.update(fn(read_caller()))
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
        import traceback  # only on the error path, to keep the start lean
        traceback.print_exc(file=sys.stderr)
        out = internal()
    taken = time.time() - started
    if taken > SLOW_SECONDS:
        print("whiteboard slow call: %s %.2fs" % (name, taken), file=sys.stderr)
    sys.stdout.write(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    sys.stdout.write("\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())

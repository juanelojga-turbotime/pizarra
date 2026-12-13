"""One shared countdown per board. Only explicit controls write to the database."""
from core import clock
from core.errors import Fail


def state(conn, board_id, now=None):
    row = conn.execute("SELECT revision, ends_at, paused_seconds FROM board_timers WHERE board_id = ?",
                       (board_id,)).fetchone()
    revision, end, paused = row or (0, None, None)
    if end is not None:
        seconds = max(0, end - (clock.now() if now is None else now))
        status = "running" if seconds else "finished"
    else:
        seconds = paused or 0
        status = "paused" if paused else "idle"
    return {"revision": revision, "status": status, "seconds": seconds}


def update(conn, board_id, action, revision, minutes):
    """Called inside a write transaction. A stale or repeated click gets the latest state."""
    if type(revision) is not int or revision < 0 or type(minutes) is not int:
        raise Fail("bad_input", "Expected a nonnegative revision and whole minutes.")
    if action not in ("start", "pause", "resume", "add", "end"):
        raise Fail("bad_input", "Unknown timer action.")
    if action == "start" and not 1 <= minutes <= 60:
        raise Fail("bad_input", "Choose 1 to 60 minutes.")
    now = clock.now()
    current = state(conn, board_id, now)
    status = current["status"]
    allowed = {"idle": ("start",), "finished": ("start",),
               "running": ("pause", "add", "end"), "paused": ("resume", "add", "end")}
    if revision != current["revision"] or action not in allowed[status]:
        return {"timer": current, "applied": False}

    seconds = current["seconds"]
    if action == "start":
        seconds = minutes * 60
    elif action == "add":
        seconds = min(3600, seconds + 60)
    paused = action == "pause" or (action == "add" and status == "paused")
    end = None if paused or action == "end" else now + seconds
    conn.execute("INSERT INTO board_timers (board_id, revision, ends_at, paused_seconds) "
                 "VALUES (?, ?, ?, ?) ON CONFLICT(board_id) DO UPDATE SET "
                 "revision = excluded.revision, ends_at = excluded.ends_at, "
                 "paused_seconds = excluded.paused_seconds",
                 (board_id, revision + 1, end, seconds if paused else None))
    return {"timer": state(conn, board_id, now), "applied": True}

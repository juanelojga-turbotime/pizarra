"""Housekeeping (whiteboard-backend.md, section 14).

Removes what nobody needs any more, oldest first, within a time budget:

1. boards in Trash for more than TRASH_DAYS, rows and presence folder;
2. tombstones older than TOMBSTONE_SECONDS, raising each board's floor_version
   to the highest version removed, so a client further behind reloads;
3. presence files not written for PRESENCE_FILE_SECONDS, and the presence
   folders of boards that no longer exist;
4. pre-migration copies beyond the last db.BACKUPS_KEPT.

Every step works in short write transactions of at most CHUNK rows, so one run
never holds the write lock for long. Work left when the budget runs out waits
for the next run. pull and sync never run it (hot.py does not import this).
"""
import os
import shutil
import time

from core import clock, db, limits

LAST_RUN = "last_housekeeping"
EVERY_SECONDS = 3600           # a normal call runs it when the last run is older
INLINE_BUDGET = 2.0            # seconds a normal call may spend on it
CHUNK = 2000                   # rows per write transaction


def last_run(conn):
    row = conn.execute("SELECT value FROM meta WHERE key = ?", (LAST_RUN,)).fetchone()
    try:
        return float(row[0]) if row else 0.0
    except ValueError:
        return 0.0


def claim(conn, now=None):
    """True if this call may run housekeeping now: the last run is more than
    EVERY_SECONDS old. The check and the claim are one BEGIN IMMEDIATE
    transaction, so of two calls at once only one wins."""
    now = clock.now() if now is None else now
    if now - last_run(conn) < EVERY_SECONDS:
        return False  # the cheap read, outside the lock, answers almost every call
    with db.Write(conn):
        if now - last_run(conn) < EVERY_SECONDS:
            return False
        conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", (LAST_RUN, str(int(now))))
    return True


def run(conn, budget):
    """Runs every step until done or out of time. Answers what it removed, and
    `done`: false when work was left for the next run."""
    deadline = time.monotonic() + budget
    now = clock.now()
    out = {"boards": 0, "tombstones": 0, "presence_files": 0, "backups": 0, "done": True}

    def more():
        return time.monotonic() < deadline

    for step in (_old_trash, _old_tombstones, _old_presence, _old_backups):
        if not more():
            out["done"] = False
            break
        if not step(conn, now, out, more):
            out["done"] = False
            break
    return out


def _due(conn, board_id, cutoff):
    """True while the board is still in Trash and deleted before the cutoff."""
    row = conn.execute("SELECT deleted_at FROM boards WHERE id = ?", (board_id,)).fetchone()
    return row is not None and row[0] is not None and row[0] < cutoff


def _old_trash(conn, now, out, more):
    """Boards in Trash for more than TRASH_DAYS, deleted for good."""
    cutoff = int(now) - limits.TRASH_DAYS * 86400
    ids = [r[0] for r in conn.execute(
        "SELECT id FROM boards WHERE deleted_at IS NOT NULL AND deleted_at < ? ORDER BY deleted_at",
        (cutoff,))]
    for board_id in ids:
        # Elements in chunks first: a big board must not hold the lock for long.
        # restore_board refuses a board past its days (app.py), so a board due
        # here cannot come back half deleted. Each chunk still checks it is due.
        while True:
            if not more():
                return False
            with db.Write(conn):
                if not _due(conn, board_id, cutoff):
                    break
                gone = conn.execute(
                    "DELETE FROM elements WHERE rowid IN (SELECT rowid FROM elements "
                    "WHERE board_id = ? LIMIT ?)", (board_id, CHUNK)).rowcount
            if gone < CHUNK:
                break
        with db.Write(conn):
            # Checked again inside the lock: the owner may have restored it meanwhile.
            if not _due(conn, board_id, cutoff):
                continue
            rounds = [r[0] for r in conn.execute("SELECT id FROM vote_rounds WHERE board_id = ?", (board_id,))]
            for round_id in rounds:
                conn.execute("DELETE FROM votes WHERE round_id = ?", (round_id,))
            conn.execute("DELETE FROM vote_rounds WHERE board_id = ?", (board_id,))
            conn.execute("DELETE FROM members WHERE board_id = ?", (board_id,))
            conn.execute("DELETE FROM board_excluded WHERE board_id = ?", (board_id,))
            conn.execute("DELETE FROM elements WHERE board_id = ?", (board_id,))
            conn.execute("DELETE FROM boards WHERE id = ?", (board_id,))
        _remove_folder(board_id)
        out["boards"] += 1
    return True


def _old_tombstones(conn, now, out, more):
    """Tombstones older than TOMBSTONE_SECONDS, board by board. The floor rises
    to the highest version removed: a client behind it may have missed a delete."""
    cutoff = int(now) - limits.TOMBSTONE_SECONDS
    boards = [r[0] for r in conn.execute(
        "SELECT DISTINCT board_id FROM elements WHERE deleted = 1 AND updated_at < ?", (cutoff,))]
    for board_id in boards:
        while True:
            if not more():
                return False
            with db.Write(conn):
                rows = conn.execute(
                    "SELECT rowid, version FROM elements WHERE board_id = ? AND deleted = 1 "
                    "AND updated_at < ? LIMIT ?", (board_id, cutoff, CHUNK)).fetchall()
                if not rows:
                    break
                conn.executemany("DELETE FROM elements WHERE rowid = ?", [(r[0],) for r in rows])
                top = max(r[1] for r in rows)
                conn.execute("UPDATE boards SET floor_version = MAX(floor_version, ?) WHERE id = ?",
                             (top, board_id))
            out["tombstones"] += len(rows)
            if len(rows) < CHUNK:
                break
    return True


def presence_root():
    return os.path.join(db.data_dir(), "presence")


def _remove_folder(board_id):
    shutil.rmtree(os.path.join(presence_root(), board_id), ignore_errors=True)


def _old_presence(conn, now, out, more):
    """Presence files not written for an hour; folders of boards that are gone."""
    root = presence_root()
    try:
        folders = os.listdir(root)
    except FileNotFoundError:
        return True
    live = {r[0] for r in conn.execute("SELECT id FROM boards")}
    for name in folders:
        if not more():
            return False
        folder = os.path.join(root, name)
        if not os.path.isdir(folder):
            continue
        if name not in live:
            shutil.rmtree(folder, ignore_errors=True)
            continue
        for file_name in os.listdir(folder):
            path = os.path.join(folder, file_name)
            try:
                if now - os.path.getmtime(path) > limits.PRESENCE_FILE_SECONDS:
                    os.remove(path)
                    out["presence_files"] += 1
            except OSError:
                pass  # written or removed meanwhile by its own person's call
    return True


def _old_backups(conn, now, out, more):
    """Keeps the last db.BACKUPS_KEPT pre-migration copies."""
    folder = os.path.join(db.data_dir(), "backups")
    try:
        copies = sorted(n for n in os.listdir(folder)
                        if n.startswith("pre-migration-") and n.endswith(".db"))
    except FileNotFoundError:
        return True
    for old in copies[:-db.BACKUPS_KEPT]:
        try:
            os.remove(os.path.join(folder, old))
            out["backups"] += 1
        except OSError:
            pass
    return True

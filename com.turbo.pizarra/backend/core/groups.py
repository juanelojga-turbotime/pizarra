"""Groups (issue #75, whiteboard-backend.md, sections 4 and 10).

A Group is a named set of people from the People list (`groups`,
`group_people`). Every board belongs to one (`boards.group_id`). The calls
that keep Groups are in app.py; this module holds what install.py needs too.
"""
import time

from core import db

# The name of the starting Group that migration 006 makes. The admin can rename
# it; it stays the starting Group, because `host.start_group_id` names it.
START_GROUP = "Pana team"


def start_group(conn):
    """The starting Group's id. Made again (named START_GROUP) if it was deleted,
    or the Group of that name is taken as the new starting Group. Runs inside the
    caller's db.Write."""
    group_id = conn.execute("SELECT g.id FROM host h JOIN groups g ON g.id = h.start_group_id "
                            "WHERE h.id = 1").fetchone()
    if group_id is not None:
        return group_id[0]
    row = conn.execute("SELECT id FROM groups WHERE name = ? COLLATE NOCASE", (START_GROUP,)).fetchone()
    if row is None:
        group_id = db.new_id()
        conn.execute("INSERT INTO groups (id, name, created_at) VALUES (?, ?, ?)",
                     (group_id, START_GROUP, int(time.time())))
    else:
        group_id = row[0]
    conn.execute("UPDATE host SET start_group_id = ? WHERE id = 1", (group_id,))
    return group_id


def repair(conn):
    """Puts every board with no Group into the starting Group (start_group). A
    rollback to 0.13.x makes such boards, and migration 006 does not run a second
    time when 0.14.0 comes back. install.sh runs it after the migrations; handlers
    never do. One indexed query when there is nothing to fix.
    Answers how many boards it moved."""
    if conn.execute("SELECT 1 FROM boards WHERE group_id IS NULL LIMIT 1").fetchone() is None:
        return 0
    with db.Write(conn):
        return conn.execute("UPDATE boards SET group_id = ? WHERE group_id IS NULL",
                            (start_group(conn),)).rowcount

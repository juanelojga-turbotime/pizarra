"""Groups (issue #75, pizarra-backend.md, sections 4 and 10).

A Group is a named set of people from the People list (`groups`,
`group_people`). Every board belongs to one (`boards.group_id`). The calls
that keep Groups are in app.py; this module holds what install.py needs too.
"""
import time

from core import db

# The starting Group that migration 006 makes. install.py makes it again when it
# must put boards with no Group somewhere and it was deleted.
START_GROUP = "Pana team"


def repair(conn):
    """Puts every board with no Group into the starting Group, made again if it
    was deleted. A rollback to 0.13.x makes such boards, and migration 006 does
    not run a second time when 0.14.0 comes back. install.sh runs it after the
    migrations; handlers never do. One indexed query when there is nothing to fix.
    Answers how many boards it moved."""
    if conn.execute("SELECT 1 FROM boards WHERE group_id IS NULL LIMIT 1").fetchone() is None:
        return 0
    with db.Write(conn):
        row = conn.execute("SELECT id FROM groups WHERE name = ? COLLATE NOCASE",
                           (START_GROUP,)).fetchone()
        if row is None:
            group_id = db.new_id()
            conn.execute("INSERT INTO groups (id, name, created_at) VALUES (?, ?, ?)",
                         (group_id, START_GROUP, int(time.time())))
        else:
            group_id = row[0]
        return conn.execute("UPDATE boards SET group_id = ? WHERE group_id IS NULL",
                            (group_id,)).rowcount

"""Open the database, and apply migrations (whiteboard-backend.md, sections 4 and 5).

Migrations are numbered SQL files in backend/migrations/. PRAGMA user_version
holds the number of the last one applied. install.sh applies them, and every
handler checks again when it opens the database, so a handler that runs before
install.sh has caught up still finds the schema it expects.
"""
import os
import sqlite3
import time

ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

# The number of the last migration this code knows. A test checks it matches the files.
SCHEMA_VERSION = 11
BACKUPS_KEPT = 3

HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATIONS = os.path.join(os.path.dirname(HERE), "migrations")


def data_dir():
    path = os.environ.get("TRICK_APP_SUPPORT", "")
    if not path:
        raise RuntimeError("TRICK_APP_SUPPORT is not set")
    return path


def db_path():
    return os.path.join(data_dir(), "whiteboard.db")


# The trick was called Pizarra until 0.14.x. Its database had the old name.
OLD_NAME = "pizarra.db"


def adopt_old_name(folder=None):
    """Rename an old pizarra.db (and its -wal and -shm files) to whiteboard.db,
    once, so boards made before the rename stay. Does nothing when whiteboard.db
    is already there or there is no old file. Then leaves pizarra.db as a
    symlink to whiteboard.db, so code from before the rename (a rollback, or an
    old handler still running during the update) opens the same boards: SQLite
    follows the link and keeps one -wal and -shm, beside whiteboard.db."""
    folder = folder or data_dir()
    old = os.path.join(folder, OLD_NAME)
    new = os.path.join(folder, "whiteboard.db")
    if not os.path.exists(old) or os.path.exists(new):
        return False
    # Two handlers may start together: one takes the file over, under a lock,
    # and the other finds it done. Without the lock the second could move the
    # first one's symlink onto whiteboard.db and lose the database.
    import fcntl  # only on this path, so hot.py's start stays lean
    lock = os.open(os.path.join(folder, ".takeover.lock"), os.O_CREAT | os.O_RDWR, 0o600)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if os.path.islink(old) or not os.path.exists(old) or os.path.exists(new):
            return False
        for suffix in ("-wal", "-shm"):
            try:
                os.replace(old + suffix, new + suffix)
            except FileNotFoundError:
                pass  # this database has none
        os.replace(old, new)
        try:
            os.symlink(os.path.basename(new), old)
        except OSError:
            pass  # an old handler already made a new pizarra.db: whiteboard.db wins
        return True
    finally:
        os.close(lock)


def open_db(path=None):
    """A connection with Whiteboard's settings. No implicit transactions."""
    conn = sqlite3.connect(path or db_path(), timeout=5, isolation_level=None)
    conn.execute("PRAGMA busy_timeout = 5000")
    conn.execute("PRAGMA synchronous = NORMAL")
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def connect():
    """Open the database and bring it up to SCHEMA_VERSION if it is behind.
    Makes the data folder if it is missing, so a handler that runs before
    install.sh has made it (or after install.sh used another folder) still works."""
    os.makedirs(data_dir(), exist_ok=True)
    adopt_old_name()
    conn = open_db()
    version = user_version(conn)
    if version == 0:
        # A database made here, not by install.sh, still needs WAL. It sticks to the file.
        conn.execute("PRAGMA journal_mode = WAL")
    if version < SCHEMA_VERSION:
        migrate(conn)
    return conn


def user_version(conn):
    return conn.execute("PRAGMA user_version").fetchone()[0]


def migration_files():
    """[(number, path)] in order."""
    out = []
    for name in os.listdir(MIGRATIONS):
        if name.endswith(".sql") and name[:3].isdigit() and name[3:4] == "_":
            out.append((int(name[:3]), os.path.join(MIGRATIONS, name)))
    out.sort()
    return out


def statements(sql):
    """Split a SQL file into statements, so they can run inside one transaction.
    (executescript would commit first.)"""
    out, buf = [], ""
    for line in sql.splitlines(True):
        buf += line
        if sqlite3.complete_statement(buf):
            if buf.strip():
                out.append(buf.strip())
            buf = ""
    # A last statement without ";" must not be dropped: refuse it instead.
    rest = "\n".join(l for l in buf.splitlines() if not l.strip().startswith("--")).strip()
    if rest:
        raise ValueError("SQL does not end with ';': %s" % rest[:60])
    return out


def migrate(conn, folder=None):
    """Apply every missing migration, each in its own BEGIN IMMEDIATE transaction.
    A second process doing the same waits on the lock, sees the new version and
    does nothing. A database ahead of the code (a rollback) is left alone."""
    folder = folder or data_dir()
    files = migration_files()
    current = user_version(conn)
    missing = [(n, p) for n, p in files if n > current]
    if not missing:
        return current
    if current > 0:
        backup(conn, folder, missing[0][0])
    for number, path in missing:
        with open(path, encoding="utf-8") as f:
            sql = f.read()
        conn.execute("BEGIN IMMEDIATE")
        try:
            if user_version(conn) >= number:
                conn.execute("COMMIT")
                continue
            for stmt in statements(sql):
                conn.execute(stmt)
            conn.execute("PRAGMA user_version = %d" % number)
            conn.execute("COMMIT")
        except BaseException:
            conn.execute("ROLLBACK")
            raise
    return user_version(conn)


def backup(conn, folder, number):
    """Copy the database before a migration, with SQLite's online backup API.
    Keeps the last BACKUPS_KEPT copies. Not a backup plan: only a way back from
    a bad migration."""
    target = os.path.join(folder, "backups")
    os.makedirs(target, exist_ok=True)
    name = "pre-migration-%03d-%s.db" % (number, time.strftime("%Y%m%d-%H%M%S"))
    dest = sqlite3.connect(os.path.join(target, name))
    try:
        conn.backup(dest)
    finally:
        dest.close()
    copies = sorted(n for n in os.listdir(target)
                    if n.startswith("pre-migration-") and n.endswith(".db"))
    for old in copies[:-BACKUPS_KEPT]:
        os.remove(os.path.join(target, old))


def new_id(length=16):
    """A board, person or template id: random A-Za-z0-9 from os.urandom (section 4, "Ids")."""
    out = []
    while len(out) < length:
        for b in os.urandom(length * 2):
            if b < 248:  # 248 = 4 * 62, so every character is equally likely
                out.append(ID_CHARS[b % 62])
                if len(out) == length:
                    break
    return "".join(out)


class Write(object):
    """`with Write(conn):` one short BEGIN IMMEDIATE transaction, committed on
    success and rolled back on any error. (No contextlib: hot.py imports this.)"""

    def __init__(self, conn):
        self.conn = conn

    def __enter__(self):
        self.conn.execute("BEGIN IMMEDIATE")
        return self.conn

    def __exit__(self, kind, value, tb):
        self.conn.execute("COMMIT" if kind is None else "ROLLBACK")
        return False


class Opened(object):
    """`with Opened() as conn:` connect() and always close."""

    def __enter__(self):
        self.conn = connect()
        return self.conn

    def __exit__(self, kind, value, tb):
        self.conn.close()
        return False


def heal_columns(conn):
    """Add any column the migrations define that this database lacks.

    A database whose user_version was set by another release line's migrations
    can claim a number while missing columns ours added (e.g. vote_rounds.
    all_voted_at from 009), and then every sync fails with "no such column".
    Builds the expected schema in memory and ADDs each missing column to a
    table that exists. Only adds: extra columns or tables are left alone.
    Returns the "table.column" names it added."""
    ref = sqlite3.connect(":memory:", isolation_level=None)
    try:
        for _number, path in migration_files():
            with open(path, encoding="utf-8") as f:
                for stmt in statements(f.read()):
                    ref.execute(stmt)
        tables = [r[0] for r in ref.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
        added = []
        for table in tables:
            have = {r[1] for r in conn.execute('PRAGMA table_info("%s")' % table)}
            if not have:
                continue  # a missing table is not a column drift; leave it to migrations
            for cid, col, ctype, notnull, default, pk in ref.execute('PRAGMA table_info("%s")' % table):
                if col in have:
                    continue
                sql = 'ALTER TABLE "%s" ADD COLUMN "%s" %s' % (table, col, ctype)
                if default is not None:
                    sql += " DEFAULT %s" % default
                if notnull and default is not None:
                    sql += " NOT NULL"
                conn.execute(sql)
                added.append("%s.%s" % (table, col))
        return added
    finally:
        ref.close()

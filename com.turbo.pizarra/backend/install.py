"""Called by install.sh: create the data folder and the database, apply migrations,
and record what install.sh was given (step 1 checks whether the platform passes
TRICK_APP_SUPPORT to install.sh). Safe to run any number of times."""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import db  # noqa: E402


def main():
    folder = db.data_dir()
    os.makedirs(os.path.join(folder, "presence"), exist_ok=True)
    db.adopt_old_name(folder)
    conn = db.open_db()
    try:
        conn.execute("PRAGMA journal_mode = WAL")  # sticks to the file
        # No repair step since 0.16.0: a board with no Group is "No group", and
        # putting boards back into "Pana team" would undo migration 010.
        version = db.migrate(conn, folder)
        healed = db.heal_columns(conn)
        if healed:
            print("Whiteboard: added missing columns %s." % ", ".join(healed), file=sys.stderr)
    finally:
        conn.close()

    record_path = os.path.join(folder, "install.json")
    try:
        with open(record_path, encoding="utf-8") as f:
            record = json.load(f)
    except (OSError, ValueError):
        record = {}
    source = os.environ.get("WHITEBOARD_DATA_SOURCE", "env")
    record.update({
        "got_trick_app_support": source == "env",
        "data_source": source,
        # The TRICK_* names the platform gave install.sh (not the fallback it set itself).
        "trick_vars": sorted(k for k in os.environ if k.startswith("TRICK_")
                             and not (k == "TRICK_APP_SUPPORT" and source != "env")),
        "schema_version": version,
        "runs": int(record.get("runs", 0)) + 1,
        "last_run": int(time.time()),
    })
    tmp = record_path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(record, f, indent=2, sort_keys=True)
    os.replace(tmp, record_path)
    print("Whiteboard: data folder ready, schema version %d." % version, file=sys.stderr)


if __name__ == "__main__":
    main()

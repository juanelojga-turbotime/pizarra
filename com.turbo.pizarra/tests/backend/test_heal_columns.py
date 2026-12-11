"""A database whose user_version came from another release line can lack a
column our migrations add; heal_columns adds it so sync stops failing."""
import os
import sqlite3
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "backend"))
from core import db  # noqa: E402


class HealColumns(unittest.TestCase):
    def test_adds_missing_all_voted_at(self):
        conn = sqlite3.connect(":memory:", isolation_level=None)
        for _n, path in db.migration_files():
            with open(path, encoding="utf-8") as f:
                for stmt in db.statements(f.read()):
                    if "ADD COLUMN all_voted_at" in stmt:
                        continue
                    conn.execute(stmt)
        self.assertEqual(db.heal_columns(conn), ["vote_rounds.all_voted_at"])
        conn.execute("SELECT all_voted_at FROM vote_rounds")
        self.assertEqual(db.heal_columns(conn), [])


if __name__ == "__main__":
    unittest.main()

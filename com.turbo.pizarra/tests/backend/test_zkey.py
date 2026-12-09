"""Z keys (whiteboard-backend.md, section 6), and the vectors gui/ids.js must match."""
import json
import os
import random
import sys
import unittest

from helpers import BACKEND, TESTS

sys.path.insert(0, BACKEND)
from core import zkey  # noqa: E402

VECTORS = os.path.join(TESTS, "gui", "zkey_vectors.json")


def make_vectors():
    """Deterministic cases: a run of keys above, a run below, and many betweens."""
    cases = []
    top = None
    for _ in range(200):
        nxt = zkey.above(top)
        cases.append([top, None, nxt])
        top = nxt
    bottom = None
    for _ in range(100):
        nxt = zkey.below(bottom)
        cases.append([None, bottom, nxt])
        bottom = nxt
    rnd = random.Random(7)
    keys = sorted({c[2] for c in cases})
    for _ in range(300):
        i = rnd.randrange(len(keys) - 1)
        a, b = keys[i], keys[i + 1]
        mid = zkey.between(a, b)
        cases.append([a, b, mid])
        keys.insert(i + 1, mid)
    return cases


class ZKeyTest(unittest.TestCase):
    def test_first_key(self):
        self.assertEqual(zkey.between(None, None), "a0")

    def test_order_above_below_between(self):
        keys = [zkey.between(None, None)]
        for _ in range(3000):
            keys.append(zkey.above(keys[-1]))
        self.assertEqual(keys, sorted(keys))
        self.assertLessEqual(max(len(k) for k in keys), 5, "keys above the top stay short")
        low = [keys[0]]
        for _ in range(500):
            low.insert(0, zkey.below(low[0]))
        self.assertEqual(low, sorted(low))
        a, b = "a0", "a1"
        for _ in range(40):
            m = zkey.between(a, b)
            self.assertTrue(a < m < b, (a, m, b))
            b = m

    def test_valid(self):
        for good in ("a0", "a1", "Zz", "b10", "a0V", "a0001"):
            self.assertTrue(zkey.valid(good), good)
        for bad in ("", "a", "a0" + "0", "a00", "!", "a0 ", "A" + "0" * 26, "a" * 65, 5, None, "b1"):
            self.assertFalse(zkey.valid(bad), bad)

    def test_refuses_bad_bounds(self):
        with self.assertRaises(ValueError):
            zkey.between("a1", "a0")
        with self.assertRaises(ValueError):
            zkey.between("a0", "a0")

    def test_vectors_file_is_current(self):
        """tests/gui/zkey_vectors.json is what this code makes; the GUI test checks ids.js
        against it. Run this file as a script to write it again."""
        with open(VECTORS, encoding="utf-8") as f:
            self.assertEqual(json.load(f), make_vectors())


if __name__ == "__main__":
    with open(VECTORS, "w", encoding="utf-8") as f:
        json.dump(make_vectors(), f, separators=(",", ":"))
        f.write("\n")

"""People colours: one per email, shifted on a board when two collide."""
import sys
import unittest

from helpers import BACKEND

sys.path.insert(0, BACKEND)
from core import presence  # noqa: E402


class PresenceColors(unittest.TestCase):
    def test_same_email_same_color_any_case(self):
        self.assertEqual(presence.color_of(presence.color_key("u1", "Juan@X.io")),
                         presence.color_of(presence.color_key("u2", "juan@x.io")))

    def test_collision_later_joiner_shifts(self):
        files = [{"caller": "z", "key": "ana2@x.io", "joined": 5},
                 {"caller": "y", "key": "ana0@x.io", "joined": 1}]
        self.assertEqual(presence.color_of("ana0@x.io"), presence.color_of("ana2@x.io"))
        presence.assign_colors(files)
        self.assertEqual(files[1]["color"], presence.color_of("ana0@x.io"))
        self.assertNotEqual(files[0]["color"], files[1]["color"])

    def test_a_stored_colour_is_kept(self):
        files = [{"caller": "y", "key": "ana0@x.io", "joined": 9, "sticky": True,
                  "color": presence.color_of("ana2@x.io")},
                 {"caller": "z", "key": "ana2@x.io", "joined": 5}]
        presence.assign_colors(files)
        self.assertEqual(files[0]["color"], presence.color_of("ana2@x.io"))
        self.assertNotEqual(files[1]["color"], files[0]["color"])

    def test_two_who_kept_the_same_colour_are_told_apart(self):
        files = [{"caller": "z", "key": "mia@x.io", "joined": 5, "sticky": True, "color": "red"},
                 {"caller": "y", "key": "ana@x.io", "joined": 5, "sticky": True, "color": "red"},
                 {"caller": "x", "key": "bo@x.io", "joined": 1, "sticky": True, "color": "teal"}]
        presence.assign_colors(files)
        self.assertEqual(files[2]["color"], "teal")
        self.assertEqual(files[1]["color"], "red", "the same join time: the lower caller id keeps it")
        self.assertNotIn(files[0]["color"], ("red", "teal"))

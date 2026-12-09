"""read_board_text (whiteboard-backend.md, section 10; step 11): the board as plain
text for a Pana, grouped by section in reading order, every line with its id,
votes hidden while a round runs and totals once it has ended, and the cut at
about 1.5 MB."""
import os
import unittest
import sys

from helpers import BACKEND
from synchelp import SyncCase, arrow, create, shape, sticky, textbox
from test_rules import ANA, BEN, EVE, MIA

sys.path.insert(0, BACKEND)
from core import readtext  # noqa: E402


def text(s):
    return {"s": s, "marks": []}


def section(name, **fields):
    el = {"id": "se%018d" % len(name), "type": "section", "x": 0, "y": 0, "w": 600, "h": 400,
          "z": "a0", "locked": False, "name": name, "color": "blue"}
    el.update(fields)
    return el


class ReadTextTest(SyncCase):
    def read(self, who=None):
        return self.call("read_board_text", params={"board_id": self.board}, **(who or {}))

    def setUp(self):
        super().setUp()
        self.well = section("Went well", x=0, y=0)
        self.bad = section("To improve", x=1000, y=0)
        self.a = sticky(x=300, y=200, text=text("Fast reviews"))
        self.b = sticky(x=40, y=40, text=text("Good demo\nwith clients"))
        self.c = sticky(x=1040, y=40, text=text("Flaky tests"), locked=True)
        self.box = shape(x=-900, y=0, text=text("Loose box"))
        self.title = textbox(x=-900, y=-200, text=text("Retro, 12 Dec"))
        self.link = dict(arrow(), from_id=self.b["id"], to_id=self.a["id"], from_point=None,
                         to_point=None, label=text("leads to"))
        rows, cols = ["rw%018d" % i for i in (1, 2)], ["cl%018d" % i for i in (1, 2)]
        self.table = {"id": "tb" + "0" * 18, "type": "table", "x": -900, "y": 500, "w": 320, "h": 72,
                      "z": "a0", "locked": False, "row_ids": rows, "col_ids": cols, "col_widths": {},
                      "cells": {"%s:%s" % (rows[0], cols[0]): text("Who"),
                                "%s:%s" % (rows[0], cols[1]): text("What"),
                                "%s:%s" % (rows[1], cols[0]): text("Ana")}}
        els = [self.well, self.bad, self.a, self.b, self.c, self.box, self.title, self.table]
        self.ok(self.sync([create(e) for e in els] + [create(self.link)], who=ANA))
        pana_note = {"op": "create", "via": "pana",
                     "el": dict(sticky(x=1300, y=40, text=text("From chat")))}
        self.d = pana_note["el"]
        self.ok(self.sync([pana_note], since=1, who=ANA))

    def test_sections_in_reading_order_with_ids(self):
        r = self.ok(self.read())
        self.assertEqual((r["board"]["name"], r["role"], r["truncated"]), ("Retro", "admin", False))
        self.assertEqual(r["version"], self.version()[0])
        lines = r["text"].split("\n")
        self.assertEqual(lines[0], "Board: Retro")
        want = [
            '## Section "Went well" [%s]' % self.well["id"],
            "- [%s] sticky: Good demo / with clients (Ana)" % self.b["id"],
            "- [%s] sticky: Fast reviews (Ana)" % self.a["id"],
            '## Section "To improve" [%s]' % self.bad["id"],
            "- [%s] sticky: Flaky tests (Ana) (locked)" % self.c["id"],
            "- [%s] sticky: From chat (Ana's Pana)" % self.d["id"],
            "## Not in a section",
            "- [%s] text: Retro, 12 Dec" % self.title["id"],
            "- [%s] rectangle: Loose box" % self.box["id"],
            "- [%s] table, 2 rows by 2 columns:" % self.table["id"],
            "  | Who | What |",
            "  | Ana |  |",
            "## Arrows",
            '- [%s] arrow: "Good demo / with clients" → "Fast reviews" (label: leads to)' % self.link["id"],
        ]
        self.assertEqual([l for l in lines if l and not l.startswith("Board:")], want)

    def test_every_member_may_read_it_and_no_one_else(self):
        self.ok(self.read(BEN))
        self.ok(self.read(MIA))
        self.assertEqual(self.read(EVE)["error"], "not_member")

    def test_a_running_vote_shows_its_prompt_only(self):
        self.ok(self.call("start_vote", "event", payload={
            "board_id": self.board, "prompt": "What first?", "votes_each": 3, "minutes": 0}, **MIA))
        self.ok(self.call("vote", "event", payload={
            "board_id": self.board, "element_id": self.a["id"], "delta": 1, "via": ""}, **ANA))
        for who in ({}, ANA, BEN):
            t = self.ok(self.read(who))["text"]
            self.assertIn('A vote is running: "What first?"', t)
            self.assertNotIn("votes:", t)
            self.assertNotIn("Top:", t)
            self.assertNotIn("ends by itself", t)

    def test_a_timed_vote_says_when_it_ends(self):
        self.ok(self.call("start_vote", "event", payload={
            "board_id": self.board, "prompt": "What first?", "votes_each": 3, "minutes": 3}, **MIA))
        self.assertIn("It ends by itself in about 3 min.", self.ok(self.read(BEN))["text"])

    def test_an_ended_vote_shows_totals_and_the_top_ones_without_voters(self):
        self.ok(self.call("start_vote", "event", payload={
            "board_id": self.board, "prompt": "What first?", "votes_each": 3, "minutes": 0}, **MIA))
        for who, el in ((ANA, self.a), (BEN, self.a), (BEN, self.c), (MIA, self.box)):
            self.ok(self.call("vote", "event", payload={
                "board_id": self.board, "element_id": el["id"], "delta": 1, "via": ""}, **who))
        self.ok(self.call("end_vote", "event", payload={"board_id": self.board}, **MIA))
        t = self.ok(self.read(BEN))["text"]
        self.assertIn("- [%s] sticky: Fast reviews (Ana) (votes: 2)" % self.a["id"], t)
        self.assertIn("(locked) (votes: 1)", t)
        self.assertIn('Results of the vote "What first?" (ended):', t)
        top = t.split("\n")[-1]
        self.assertTrue(top.startswith("Top: [%s]" % self.a["id"]), top)
        self.assertIn(self.c["id"], top)
        self.assertIn(self.box["id"], top)
        for name in ("Ben", "Mia", "user_"):
            self.assertNotIn(name, t)

    def test_an_empty_board(self):
        other = self.ok(self.call("create_board", "event", payload={"name": "Empty"}))["board"]["id"]
        t = self.ok(self.call("read_board_text", params={"board_id": other}))["text"]
        self.assertEqual(t, "Board: Empty\nThe board is empty.")
        r = self.ok(self.call("read_board_text", params={"board_id": other}))
        self.assertIsNone(r["bounds"])

    def test_bounds_is_the_box_around_the_content_without_arrows(self):
        # Sections to x 1600, the box and title from x -900, y -200, the table down to y 572; no arrow.
        self.assertEqual(self.ok(self.read())["bounds"], {"x": -900, "y": -200, "w": 2500, "h": 772})


class BoardTextTest(SyncCase):
    """board_text itself, without the handler."""

    def test_the_smallest_section_wins_and_empty_sections_say_so(self):
        big = section("Big", w=2000, h=2000)
        small = section("Small", x=100, y=100, w=400, h=400)
        empty = section("Nothing here", x=5000)
        el = dict(sticky(x=150, y=150, text=text("in both")), author_name="Ana", author_via="")
        t, cut = readtext.board_text("B", [big, small, empty, el], None)
        lines = t.split("\n")
        self.assertFalse(cut)
        i = lines.index('## Section "Small" [%s]' % small["id"])
        self.assertEqual(lines[i + 1], "- [%s] sticky: in both (Ana)" % el["id"])
        self.assertIn("(empty)", lines[lines.index('## Section "Nothing here" [%s]' % empty["id"]) + 1])

    def test_free_ends_and_unnamed_sections(self):
        a = arrow(text=None)
        a.pop("text")
        t, _ = readtext.board_text("B", [a, section("")], None)
        self.assertIn("arrow: (free end) → (free end)", t)
        self.assertIn('## Section "Section"', t)

    def test_a_huge_board_is_cut(self):
        els = [dict(sticky(text=text("x" * 9000)), author_name="", author_via="") for _ in range(200)]
        t, cut = readtext.board_text("B", els, None)
        self.assertTrue(cut)
        self.assertLess(len(t.encode("utf-8")), 1500000)

    def test_top_ones_are_the_three_highest_totals_with_ties(self):
        self.assertEqual(readtext.top_ones({"a": 5, "b": 3, "c": 3, "d": 2, "e": 1, "f": 0}),
                         ["a", "b", "c", "d"])
        self.assertEqual(readtext.top_ones({"a": 0}), [])


class PanaAuthorNameTest(unittest.TestCase):
    def test_a_pana_card_reads_with_its_own_name(self):
        from core import readtext
        self.assertEqual(readtext._author({"author_name": "Juan", "author_via": "pana", "author_pana": "Spock"}), "Spock")
        self.assertEqual(readtext._author({"author_name": "Juan", "author_via": "pana", "author_pana": ""}), "Juan's Pana")

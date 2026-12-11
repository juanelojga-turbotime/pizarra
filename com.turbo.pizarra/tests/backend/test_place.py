"""Creates from a Pana (whiteboard-backend.md, section 7, "Creates from a Pana" and
"Grid placement"; step 11): what the server fills in, refs, z above everything,
grid placement beside the content and inside a section, sections that grow,
moves into a section, and undo of a Pana's last change."""
import os
import re
import sys

from helpers import BACKEND, TRICK
from synchelp import SyncCase, create, delete, set_, sticky
from test_rules import ANA

sys.path.insert(0, BACKEND)
from core import place  # noqa: E402

GAP, PAD, FAR = 40, 40, 200


def pana(el, **change):
    """A create as a Pana sends it: often only the type and the text."""
    out = {"op": "create", "el": el, "via": "pana"}
    out.update(change)
    return out


def note(s, **fields):
    el = {"type": "sticky", "text": {"s": s}}
    el.update(fields)
    return el


def section(name, **fields):
    el = {"type": "section", "name": name}
    el.update(fields)
    return el


class PanaCase(SyncCase):
    def ok_sync(self, changes, since=None, **kw):
        r = self.ok(self.sync(changes, since=self.version()[0] if since is None else since, **kw))
        return r

    def element(self, eid):
        r = self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}))
        return {el["id"]: el for el in r["elements"]}.get(eid)

    def all(self):
        r = self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}))
        return {el["id"]: el for el in r["elements"]}


class FillTest(PanaCase):
    def test_a_sticky_with_only_its_text(self):
        r = self.ok_sync([pana(note("Idea"))])
        self.assertEqual(r["refused"], [])
        self.assertEqual(len(r["created"]), 1)
        el = self.element(r["created"][0])
        self.assertEqual(len(el["id"]), place.NEW_ID)
        self.assertEqual((el["x"], el["y"], el["w"], el["h"]), (0, 0, 200, 200))
        self.assertEqual((el["color"], el["wide"], el["show_author"], el["locked"]),
                         ("yellow", False, True, False))
        self.assertEqual(el["text"], {"s": "Idea", "marks": []})
        self.assertEqual((el["z"], el["author"], el["author_via"], el["via"]), ("a0", "admin", "pana", "pana"))

    def test_every_type_gets_its_defaults(self):
        r = self.ok_sync([
            pana({"type": "rect", "text": {"s": "Step"}}, ref="r"),
            pana({"type": "ellipse"}),
            pana({"type": "diamond", "fill": "none"}),
            pana({"type": "text", "text": {"s": "Title\nSecond line"}, "size": "large"}),
            pana(section("Ideas")),
            pana({"type": "table", "rows": [["Name", "Owner"], ["Ship", "Ana"], ["Test", ""]]}),
            pana({"type": "table"}),
            pana(note("x" * 400, wide=True)),
            pana({"type": "arrow", "from_id": "r", "to_point": [900, 900]}),
        ])
        self.assertEqual(r["refused"], [])
        els = [self.element(i) for i in r["created"]]
        rect, ellipse, diamond, text, sec, tbl, empty, wide, arrow = els
        self.assertEqual((rect["w"], rect["h"], rect["fill"]), (200, 200, "blue"))
        self.assertEqual(ellipse["text"], {"s": "", "marks": []})
        self.assertEqual(diamond["fill"], "none")
        self.assertEqual((text["size"], text["fixed_width"], text["h"]), ("large", False, 112))
        self.assertGreater(text["w"], 11 * 40 * 0.5)
        self.assertEqual((sec["w"], sec["h"], sec["color"]), (600, 400, "blue"))
        self.assertEqual((len(tbl["row_ids"]), len(tbl["col_ids"]), tbl["w"], tbl["h"]), (3, 2, 320, 108))
        cell = tbl["cells"]["%s:%s" % (tbl["row_ids"][1], tbl["col_ids"][1])]
        self.assertEqual(cell, {"s": "Ana", "marks": []})
        self.assertEqual(len(tbl["cells"]), 5)                       # the empty cell is not stored
        self.assertEqual((len(empty["row_ids"]), len(empty["col_ids"]), empty["cells"]), (3, 3, {}))
        self.assertEqual(wide["w"], 400)
        self.assertGreater(wide["h"], 200)                           # long text makes it taller
        self.assertEqual((arrow["from_id"], arrow["to_id"], arrow["style"]), (rect["id"], None, "straight"))
        self.assertEqual((arrow["from_anchor"], arrow["from_point"], arrow["to_point"]), (None, None, [900, 900]))
        cx, cy = rect["x"] + 100, rect["y"] + 100
        self.assertEqual((arrow["x"], arrow["y"], arrow["w"], arrow["h"]), (cx, cy, 900 - cx, 900 - cy))

    def test_sticky_height_follows_the_text(self):
        self.assertEqual(place.sticky_height("Short", 200, True), 200)
        tall = place.sticky_height("word " * 80, 200, True)
        self.assertGreater(tall, 300)
        self.assertGreater(place.sticky_height("a\n" * 12, 200, False), 200)

    def test_what_is_given_is_kept(self):
        el = note("Mine", color="pink", w=400, h=250, z="a5", x=7, y=9, show_author=False)
        r = self.ok_sync([pana(el)])
        got = self.element(r["created"][0])
        self.assertEqual((got["color"], got["w"], got["h"], got["z"], got["x"], got["y"], got["show_author"]),
                         ("pink", 400, 250, "a5", 7, 9, False))

    def test_a_complete_create_from_the_browser_is_unchanged(self):
        el = sticky(x=3, y=4)
        r = self.ok_sync([create(el)])
        self.assertEqual((r["refused"], r["created"]), ([], [el["id"]]))
        got = self.element(el["id"])
        self.assertEqual({k: got[k] for k in el}, el)

    def test_wrong_values_are_still_refused_with_a_detail(self):
        r = self.ok(self.call("sync", "event", payload={
            "board_id": self.board, "since_version": 0, "presence": "",
            "changes": '[{"op": "create", "el": {"type": "sticky", "text": "plain"}}]'}))
        self.assertEqual([x["code"] for x in r["refused"]], ["bad_input"])
        self.assertIn("text", r["refused"][0]["detail"])
        self.assertEqual(r["version"], 0)

    def test_x_without_y_is_refused(self):
        r = self.ok_sync([pana(note("a", x=5))])
        self.assertEqual([x["code"] for x in r["refused"]], ["bad_input"])

    def test_z_goes_above_everything_in_order(self):
        self.ok_sync([create(sticky(z="b0A"))])
        r = self.ok_sync([pana(note("1")), pana(note("2")), pana(note("3"))])
        zs = [self.element(i)["z"] for i in r["created"]]
        self.assertTrue("b0A" < zs[0] < zs[1] < zs[2], zs)

    def test_the_browser_constants_agree(self):
        js = open(os.path.join(TRICK, "gui", "limits.js")).read()
        for name in ("STICKY_FONT", "STICKY_LINE", "AUTHOR_FONT"):
            value = re.search(r"export const %s = ([0-9.]+);" % name, js).group(1)
            self.assertEqual(float(value), getattr(place, name), name)
        tools = {f: open(os.path.join(TRICK, "gui", "tools", f + ".js")).read()
                 for f in ("sticky", "shape", "section", "arrow", "text")}
        self.assertIn("color = '%s'" % place.DEFAULTS["sticky"]["color"], tools["sticky"])
        self.assertIn("fill = '%s'" % place.DEFAULTS["rect"]["fill"], tools["shape"])
        self.assertIn("color = '%s'" % place.DEFAULTS["section"]["color"], tools["section"])
        self.assertIn("style = '%s'" % place.DEFAULTS["arrow"]["style"], tools["arrow"])
        self.assertIn("size: '%s'" % place.DEFAULTS["text"]["size"], tools["text"])


class RefTest(PanaCase):
    def test_refs_join_creates_arrows_and_sets(self):
        r = self.ok_sync([
            pana({"type": "rect", "text": {"s": "Start"}}, ref="start"),
            pana({"type": "diamond", "text": {"s": "OK?"}}, ref="check"),
            pana({"type": "arrow", "from_id": "start", "to_id": "check",
                  "label": {"s": "then"}}, ref="a1"),
            {"op": "set", "id": "check", "fields": {"fill": "green"}, "via": "pana"},
        ])
        self.assertEqual(r["refused"], [])
        self.assertEqual(set(r["ids"]), {"start", "check", "a1"})
        arrow = self.element(r["ids"]["a1"])
        self.assertEqual((arrow["from_id"], arrow["to_id"], arrow["label"]["s"]),
                         (r["ids"]["start"], r["ids"]["check"], "then"))
        self.assertEqual(self.element(r["ids"]["check"])["fill"], "green")

    def test_a_ref_inside_el_works_too(self):
        r = self.ok_sync([pana(dict(note("a"), ref="n1"))])
        self.assertEqual(list(r["ids"]), ["n1"])

    def test_a_ref_used_twice_is_refused(self):
        r = self.ok_sync([pana(note("a"), ref="n"), pana(note("b"), ref="n")])
        self.assertEqual([(x["code"], x.get("ref")) for x in r["refused"]], [("bad_input", "n")])
        self.assertIsNotNone(r["refused"][0]["id"])
        self.assertEqual(len(r["created"]), 1)

    def test_a_create_with_its_own_id_is_safe_to_send_twice(self):
        # Fields left out the first time are filled in and placed; the same
        # change again is a retry, not "already used" (SKILL.md promises it).
        eid = "pn" + "0" * 18
        change = pana(dict(note("Once"), id=eid))
        first = self.ok_sync([change])
        self.assertEqual((first["refused"], first["created"]), ([], [eid]))
        again = self.ok_sync([pana(dict(note("Once"), id=eid), ref="n")])
        # The retry answers the id as the first send did, but changes nothing.
        self.assertEqual((again["refused"], again["created"], again["ids"]), ([], [eid], {"n": eid}))
        self.assertEqual(self.version(), (1, 1))
        other = self.ok_sync([pana(dict(note("Other"), id=eid))])
        self.assertEqual([x["code"] for x in other["refused"]], ["bad_input"])
        # Only the id, or another type, is not a retry.
        for el in ({"id": eid}, {"id": eid, "type": "text"}):
            r = self.ok_sync([pana(el)])
            self.assertEqual(([x["code"] for x in r["refused"]], r["created"]), (["bad_input"], []))

    def test_a_table_with_its_own_id_is_safe_to_send_twice(self):
        # `rows` and `cells` are stored in another shape; the same send again is a retry.
        rid = "pt" + "0" * 18
        cid = "pc" + "0" * 18
        rows = pana({"type": "table", "id": rid, "rows": [["a", "b"], ["c"]]})
        r1, c1 = "ra" + "0" * 18, "ca" + "0" * 18

        def by_cells():
            return pana({"type": "table", "id": cid, "row_ids": [r1], "col_ids": [c1],
                         "cells": {r1 + ":" + c1: {"s": "x"}}})
        first = self.ok_sync([rows, by_cells()])
        self.assertEqual((first["refused"], first["created"]), ([], [rid, cid]))
        again = self.ok_sync([pana({"type": "table", "id": rid, "rows": [["a", "b"], ["c"]]}),
                              by_cells()])
        self.assertEqual((again["refused"], again["created"]), ([], [rid, cid]))
        other = self.ok_sync([pana({"type": "table", "id": rid, "rows": [["a", "B"], ["c"]]})])
        self.assertEqual([x["code"] for x in other["refused"]], ["bad_input"])

    def test_a_refused_create_gives_its_ref_back(self):
        r = self.ok_sync([pana(note("a", color="gray"), ref="bad")])
        self.assertEqual([(x["code"], x["ref"]) for x in r["refused"]], [("bad_input", "bad")])
        self.assertEqual(r["ids"], {})


class FreeGridTest(PanaCase):
    def test_an_empty_board_starts_at_0_0(self):
        r = self.ok_sync([pana(note(str(i))) for i in range(5)])
        boxes = [(self.element(i)["x"], self.element(i)["y"]) for i in r["created"]]
        # 5 elements: 3 columns (the square root, rounded up), left to right, top to bottom.
        self.assertEqual(boxes, [(0, 0), (240, 0), (480, 0), (0, 240), (240, 240)])

    def test_beside_the_content_level_with_its_top(self):
        self.ok_sync([create(sticky(x=-100, y=50)), create(sticky(x=0, y=-30, w=400))])
        r = self.ok_sync([pana(note("a")), pana(note("b"))])
        boxes = [(self.element(i)["x"], self.element(i)["y"]) for i in r["created"]]
        self.assertEqual(boxes, [(400 + FAR, -30), (400 + FAR + 240, -30)])

    def test_rows_are_as_tall_as_their_tallest(self):
        r = self.ok_sync([pana(note("a", h=300)), pana(note("b")), pana(note("c")), pana(note("d"))])
        ys = [self.element(i)["y"] for i in r["created"]]
        self.assertEqual(ys, [0, 0, 340, 340])

    def test_given_positions_stay_and_count_as_content(self):
        r = self.ok_sync([pana(note("here", x=1000, y=1000)), pana(note("placed"))])
        first, second = (self.element(i) for i in r["created"])
        self.assertEqual((first["x"], first["y"]), (1000, 1000))
        self.assertEqual((second["x"], second["y"]), (1200 + FAR, 1000))


class TableStyleFillTest(PanaCase):
    def test_row_styles_and_font_size_from_a_pana(self):
        r = self.ok_sync([pana({"type": "table", "font_size": 18,
                                "rows": [["Item", "Cost"], ["A", "1"], ["Total", "1"]],
                                "row_styles": [{"fill": "ink", "color": "paper"}, None, {"fill": "ink", "color": "paper"}]})])
        self.assertEqual(r["refused"], [])
        tbl = self.element(r["created"][0])
        self.assertEqual(tbl["font_size"], 18)
        rows, cols = tbl["row_ids"], tbl["col_ids"]
        self.assertEqual(len(tbl["cell_styles"]), 4)
        self.assertEqual(tbl["cell_styles"]["%s:%s" % (rows[2], cols[1])], {"fill": "ink", "color": "paper"})
        self.assertNotIn("%s:%s" % (rows[1], cols[0]), tbl["cell_styles"])
        self.assertNotIn("row_styles", tbl)

    def test_bad_row_styles_are_refused(self):
        r = self.ok_sync([pana({"type": "table", "rows": [["a"]], "row_styles": [{"fill": "black"}]})])
        self.assertEqual([x["code"] for x in r["refused"]], ["bad_input"])


class SectionGridTest(PanaCase):
    def make_section(self, **fields):
        el = {"type": "section", "name": "Went well", "x": 1000, "y": 0, "w": 600, "h": 400}
        el.update(fields)
        r = self.ok_sync([pana(el)])
        return r["created"][0]

    def test_inside_a_section_by_name_it_grows_down(self):
        sec = self.make_section()
        before = self.version()[0]
        r = self.ok_sync([pana(note(str(i)), in_section="Went well") for i in range(3)])
        self.assertEqual(r["refused"], [])
        self.assertEqual(r["version"], before + 1)                   # one step, the growth included
        boxes = [(self.element(i)["x"], self.element(i)["y"]) for i in r["created"]]
        # 600 wide fits two 200-wide columns: (600 - 2*40 + 40) // 240 = 2.
        self.assertEqual(boxes, [(1040, 40), (1280, 40), (1040, 280)])
        got = self.element(sec)
        self.assertEqual((got["w"], got["h"]), (600, 280 + 200 + PAD))
        self.assertEqual(got["via"], "pana")

    def test_by_id_and_below_what_is_already_inside(self):
        sec = self.make_section(h=1000)
        self.ok_sync([create(sticky(x=1100, y=100))])                 # bottom at 300
        r = self.ok_sync([pana(note("new"), in_section=sec)])
        got = self.element(r["created"][0])
        self.assertEqual((got["x"], got["y"]), (1040, 300 + GAP))
        self.assertEqual(self.element(sec)["h"], 1000)                # it fits: no growth

    def test_a_section_made_in_the_same_call(self):
        r = self.ok_sync([pana(section("Ideas"), ref="s")] +
                         [pana(note(str(i)), in_section="s") for i in range(5)] +
                         [pana(note("by name"), in_section="Ideas")])
        self.assertEqual(r["refused"], [])
        sec = self.element(r["ids"]["s"])
        # 6 stickies: 3 columns, 2 rows; the section is sized to fit them.
        self.assertEqual((sec["x"], sec["y"], sec["w"], sec["h"]),
                         (0, 0, 2 * PAD + 3 * 200 + 2 * GAP, 2 * PAD + 2 * 200 + GAP))
        boxes = [(self.element(i)["x"], self.element(i)["y"]) for i in r["created"][1:]]
        self.assertEqual(boxes[:4], [(40, 40), (280, 40), (520, 40), (40, 280)])

    def test_two_new_sections_side_by_side_never_overlap(self):
        r = self.ok_sync([pana(section("A"), ref="a"), pana(section("B"), ref="b")] +
                         [pana(note(str(i)), in_section="a") for i in range(9)])
        a, b = self.element(r["ids"]["a"]), self.element(r["ids"]["b"])
        self.assertLessEqual(a["x"] + a["w"], b["x"])

    def test_a_name_that_matches_no_section_or_several_is_refused(self):
        self.make_section()
        self.make_section(x=3000)
        r = self.ok_sync([pana(note("a"), in_section="Nope"), pana(note("b"), in_section="Went well")])
        self.assertEqual([x["code"] for x in r["refused"]], ["bad_input", "bad_input"])
        self.assertIn("No section is named Nope", r["details"][0])
        self.assertIn("2 sections", r["details"][1])

    def test_in_section_must_name_a_section(self):
        r = self.ok_sync([pana(note("a"), ref="n"), pana(note("b"), in_section="n"),
                          pana(section("S"), in_section="n")])
        self.assertEqual([x["code"] for x in r["refused"]], ["bad_input", "bad_input"])

    def test_a_locked_section_is_not_grown(self):
        sec = self.make_section(locked=True)
        r = self.ok_sync([pana(note(str(i)), in_section=sec) for i in range(4)])
        self.assertEqual(r["refused"], [])
        self.assertEqual(self.element(sec)["h"], 400)

    def test_a_set_with_in_section_moves_an_element_into_the_grid(self):
        sec = self.make_section()
        a, b = sticky(x=-500, y=0), sticky(x=-500, y=300)
        self.ok_sync([create(a), create(b)])
        r = self.ok_sync([{"op": "set", "id": a["id"], "fields": {}, "in_section": "Went well", "via": "pana"},
                          {"op": "set", "id": b["id"], "fields": {"color": "pink"}, "in_section": sec,
                           "via": "pana"}])
        self.assertEqual(r["refused"], [])
        got = self.all()
        self.assertEqual((got[a["id"]]["x"], got[a["id"]]["y"]), (1040, 40))
        self.assertEqual((got[b["id"]]["x"], got[b["id"]]["y"], got[b["id"]]["color"]), (1280, 40, "pink"))

    def test_a_section_is_not_grown_when_its_members_are_refused(self):
        sec = self.make_section()
        made = [sticky(x=-500, y=300 * i) for i in range(4)]
        self.ok_sync([create(el) for el in made])
        r = self.ok_sync([{"op": "set", "id": el["id"], "fields": {"color": "nope"}, "in_section": sec,
                           "via": "pana"} for el in made])
        self.assertEqual(len(r["refused"]), 4)
        self.assertEqual(self.element(sec)["h"], 400)

    def test_a_move_of_a_missing_element_is_not_found(self):
        self.make_section()
        r = self.ok_sync([{"op": "set", "id": "zz" + "0" * 18, "fields": {}, "in_section": "Went well"}])
        self.assertEqual([x["code"] for x in r["refused"]], ["not_found"])

    def test_an_empty_move_of_an_element_made_in_the_same_call_is_not_not_found(self):
        self.make_section()
        r = self.ok_sync([pana(note("a"), ref="a"),
                          {"op": "set", "id": "a", "fields": {}, "in_section": "Went well"}])
        self.assertEqual(len(r["created"]), 1)
        self.assertNotIn("not_found", [x["code"] for x in r["refused"]])

    def test_a_move_of_a_held_element_is_refused_and_takes_no_place(self):
        self.make_section()
        a = sticky(x=-500)
        self.ok_sync([create(a)])
        self.ok(self.pull(presence={"holding": [a["id"]]}, who=ANA))
        r = self.ok_sync([{"op": "set", "id": a["id"], "fields": {}, "in_section": "Went well"}])
        self.assertEqual([x["code"] for x in r["refused"]], ["held"])
        self.assertEqual(self.element(a["id"])["x"], -500)


class MalformedTest(PanaCase):
    """A wrong value is refused on its own; the rest of the call still lands."""

    def test_wrong_types_are_refused_one_by_one(self):
        self.ok_sync([pana(section("S", x=0, y=0, w=600, h=400))])
        r = self.ok_sync([
            pana(note("bad width", w="wide")),
            pana(note("negative", w=-100), in_section="S"),
            pana(note("bad section"), in_section=["S"]),
            pana(note("bad id", id=["x"]), ref="b"),
            pana({"type": "arrow", "from_id": ["x"], "to_point": [10, 10]}),
            pana({"type": "table", "col_ids": [["c"]], "row_ids": ["r"]}),
            pana(note("fine")),
        ])
        self.assertEqual([x["code"] for x in r["refused"]], ["bad_input"] * 6)
        self.assertEqual(len(r["created"]), 1)

    def test_a_refused_set_does_not_carry_the_ref_of_a_create(self):
        r = self.ok_sync([pana(note("a"), ref="a"),
                          {"op": "set", "id": "a", "fields": {"color": "nope"}, "via": "pana"}])
        self.assertEqual(len(r["refused"]), 1)
        self.assertNotIn("ref", r["refused"][0])
        self.assertIn("a", r["ids"])

    def test_two_equal_sets_are_each_placed(self):
        self.ok_sync([pana(section("S", x=0, y=0, w=600, h=400))])
        a = sticky(x=-500)
        self.ok_sync([create(a)])
        move = {"op": "set", "id": a["id"], "fields": {}, "in_section": "S", "via": "pana"}
        r = self.ok_sync([dict(move), dict(move)])
        self.assertEqual(r["refused"], [])
        self.assertEqual(self.element(a["id"])["y"], 40)


class UndoTest(PanaCase):
    def test_a_pana_undoes_its_last_change_in_one_step(self):
        keep = sticky()
        self.ok_sync([create(keep)])
        r = self.ok_sync([pana(section("Ideas"), ref="s")] +
                         [pana(note(str(i)), in_section="s") for i in range(4)] +
                         [{"op": "set", "id": keep["id"], "fields": {"x": 999}, "via": "pana"}])
        version = r["version"]
        undo = [delete(i) for i in r["created"]] + [set_(keep["id"], x=0)]
        for change in undo:
            change["via"] = "pana"
        u = self.ok_sync(undo, since=version)
        self.assertEqual((u["refused"], u["version"]), ([], version + 1))
        self.assertEqual(list(self.all()), [keep["id"]])
        self.assertEqual(self.all()[keep["id"]]["x"], 0)


class SkillDocTest(PanaCase):
    """SKILL.md is how a Pana learns Whiteboard (step 11): it names every call, and
    its examples work."""

    def skill(self):
        return open(os.path.join(TRICK, "SKILL.md"), encoding="utf-8").read()

    def test_every_call_is_in_the_skill_doc(self):
        import json
        manifest = json.load(open(os.path.join(TRICK, "manifest.json")))
        doc = self.skill()
        for name in list(manifest["events"]) + list(manifest["queries"]):
            self.assertIn("`%s`" % name, doc, name)

    def test_the_json_example_is_accepted(self):
        import json
        block = re.search(r"```json\n(.*?)```", self.skill(), re.S).group(1)
        r = self.ok_sync(json.loads(block))
        self.assertEqual(r["refused"], [])
        self.assertEqual(len(r["created"]), 3)

    def test_the_retro_recipe_lands_in_one_step(self):
        """The retro recipe of SKILL.md, then ideas added in a named section."""
        changes = [pana({"type": "text", "size": "large", "text": {"s": "Retro: Team, 12 Dec"},
                         "x": 0, "y": -200})]
        for i, (name, color, hint) in enumerate((
                ("Went well", "green", "What went well? One idea per sticky."),
                ("To improve", "orange", "What should we change?"),
                ("Ideas", "blue", "What could we try next?"),
                ("Actions", "purple", "Action, owner, date."))):
            x = i * 680
            changes.append(pana({"type": "section", "name": name, "color": color,
                                 "x": x, "y": 0, "w": 600, "h": 800}, ref=name))
            changes.append(pana(note(hint, color=color, show_author=False, x=x + 40, y=40)))
        r = self.ok_sync(changes)
        self.assertEqual((r["refused"], len(r["created"]), r["version"]), ([], 9, 1))
        r = self.ok_sync([pana(note("Idea %d" % i), in_section="Ideas") for i in range(6)])
        got = [self.element(i) for i in r["created"]]
        self.assertEqual([(e["x"], e["y"]) for e in got[:3]],
                         [(1400, 280), (1640, 280), (1400, 520)])
        self.assertTrue(all(1360 <= e["x"] and e["x"] + e["w"] <= 1960 for e in got))


class PanaNameTest(PanaCase):
    """A card a Pana made carries that Pana's own name, never a generic label."""

    def test_the_pana_name_it_gave_is_stored_on_the_card(self):
        r = self.ok_sync([pana(note("Idea"))], presence={"via": "pana", "name": "Spock"})
        el = self.element(r["created"][0])
        self.assertEqual((el["author_via"], el["author_pana"]), ("pana", "Spock"))

    def test_a_guest_pana_with_no_name_leaves_it_empty_for_the_fallback(self):
        r = self.ok_sync([pana(note("Idea"))], who=ANA)
        el = self.element(r["created"][0])
        self.assertEqual(el["author_pana"], "")

    def test_a_person_card_never_gets_a_pana_name(self):
        s = sticky()
        self.ok_sync([create(s)], presence={"via": "pana", "name": "Spock"})
        self.assertEqual(self.element(s["id"])["author_pana"], "")

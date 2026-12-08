"""create, set and delete of stickies, retries and the element checks
(pizarra-backend.md, sections 6 and 7), through sync."""
import json

from synchelp import SyncCase, create, delete, set_, shape, sid, sticky, textbox
from test_rules import ANA


class CreateTest(SyncCase):
    def test_create_sets_author_and_moves_the_version_once(self):
        a, b = sticky(), sticky(z="a1")
        r = self.ok(self.sync([create(a), create(b)], who=ANA))
        self.assertEqual(r["version"], 1)
        self.assertEqual(r["refused"], [])
        self.assertEqual(r["ids"], {})
        got = {c["id"]: c for c in r["changes"]}
        self.assertEqual(set(got), {a["id"], b["id"]})
        c = got[a["id"]]
        self.assertEqual((c["author"], c["author_name"], c["author_via"]), ("user_ana", "ana", ""))
        self.assertEqual((c["version"], c["updated_by"], c["via"], c["deleted"]), (1, "user_ana", "", False))
        self.assertEqual(self.version(), (1, 2))

    def test_author_fields_sent_by_the_client_are_ignored(self):
        el = sticky(author="someone", author_name="Fake", author_via="pana")
        r = self.ok(self.sync([create(el)]))
        c = r["changes"][0]
        self.assertEqual((c["author"], c["author_via"]), ("admin", ""))

    def test_the_author_name_is_the_display_name(self):
        self.ok(self.call("set_my_name", "event", payload={"display_name": "Ana R"}, **ANA))
        c = self.ok(self.sync([create(sticky())], who=ANA))["changes"][0]
        self.assertEqual(c["author_name"], "Ana R")

    def test_a_retried_create_changes_nothing(self):
        el = sticky()
        self.ok(self.sync([create(el)]))
        r = self.ok(self.sync([create(el)], since=1))
        self.assertEqual((r["version"], r["refused"], r["changes"]), (1, [], []))

    def test_a_different_create_with_a_used_id_is_refused(self):
        el = sticky()
        self.ok(self.sync([create(el)]))
        r = self.ok(self.sync([create(dict(el, x=5))], since=1))
        self.assertEqual(r["refused"], [{"id": el["id"], "code": "bad_input"}])
        self.assertEqual(r["version"], 1)

    def test_create_brings_a_tombstone_back_with_its_author(self):
        el = sticky()
        self.ok(self.sync([create(el)], who=ANA))
        self.ok(self.sync([delete(el["id"])], since=1))
        self.assertEqual(self.version(), (2, 0))
        r = self.ok(self.sync([create(dict(el, x=9))], since=2))
        c = r["changes"][0]
        self.assertEqual((c["x"], c["deleted"], c["author"]), (9, False, "user_ana"))
        self.assertEqual(self.version(), (3, 1))


class ChecksTest(SyncCase):
    def refused(self, el, code="bad_input"):
        r = self.ok(self.sync([create(el)]))
        self.assertEqual(r["refused"], [{"id": el.get("id"), "code": code}], el)
        self.assertEqual(r["version"], 0)

    def test_bad_elements(self):
        bad = [
            dict(sticky(), extra=1),
            dict(sticky(), type="rect"),  # a rect has no color, wide or show_author
            dict(sticky(), x=True),
            dict(sticky(), w=0),
            dict(sticky(), w=100001),
            dict(sticky(), y=10000001),
            dict(sticky(), z="a00"),
            dict(sticky(), color="#ff0"),
            dict(sticky(), wide="no"),
            dict(sticky(), locked=None),
            dict(sticky(), text="plain"),
            dict(sticky(), text={"s": "x", "marks": [{"bold": [0, 5]}]}),
            dict(sticky(), text={"s": "x", "marks": [{"link": [0, 1], "href": "javascript:x"}]}),
            dict(sticky(), text={"s": "x", "marks": [{"line": 1, "list": "bullet", "level": 1}]}),
            dict(sticky(), id="short"),
        ]
        for el in bad:
            with self.subTest(el=el):
                self.refused(el)
        missing = sticky()
        del missing["show_author"]
        self.refused(missing)

    def test_good_marks(self):
        el = sticky(text={"s": "ab\ncd", "marks": [
            {"bold": [0, 2]}, {"link": [3, 5], "href": "https://pana.example"},
            {"line": 1, "list": "number", "level": 3}]})
        self.assertEqual(self.ok(self.sync([create(el)]))["refused"], [])

    def test_nan_is_not_json(self):
        raw = json.dumps([create(sticky())]).replace('"x": 0', '"x": NaN')
        r = self.sync(None, raw=raw)
        self.assertEqual(r["error"], "bad_input")

    def test_too_long_text_and_too_large_element(self):
        self.refused(sticky(text={"s": "x" * 10001, "marks": []}), "too_large")
        # Over 90 KB as stored, still under the 100 KB field cap: 4-byte characters and long links.
        links = [{"link": [i, i + 1], "href": "https://" + "a" * 1990} for i in range(26)]
        big = sticky(text={"s": "\U0001F600" * 10000, "marks": links})
        self.refused(big, "too_large")

    def test_one_bad_change_does_not_stop_the_rest(self):
        good = sticky()
        r = self.ok(self.sync([create(dict(sticky(), w=-1)), create(good), "nonsense"]))
        self.assertEqual([x["code"] for x in r["refused"]], ["bad_input", "bad_input"])
        self.assertEqual([c["id"] for c in r["changes"]], [good["id"]])


class SetAndDeleteTest(SyncCase):
    def setUp(self):
        super().setUp()
        self.el = sticky()
        self.ok(self.sync([create(self.el)]))

    def test_set_merges_last_write_wins(self):
        r = self.ok(self.sync([set_(self.el["id"], x=10), set_(self.el["id"], y=20, color="pink")],
                              since=1, who=ANA))
        c = r["changes"][0]
        self.assertEqual((c["x"], c["y"], c["color"], c["text"]["s"]), (10, 20, "pink", "Idea"))
        self.assertEqual((c["author"], c["updated_by"]), ("admin", "user_ana"))
        self.assertEqual(r["version"], 2)

    def test_a_set_to_the_same_values_writes_nothing(self):
        r = self.ok(self.sync([set_(self.el["id"], x=0, color="yellow")], since=1))
        self.assertEqual((r["version"], r["changes"]), (1, []))

    def test_set_refusals(self):
        r = self.ok(self.sync([set_(sid(), x=1), set_(self.el["id"], type="rect"),
                               set_(self.el["id"], author="x"), set_(self.el["id"], w=-3),
                               {"op": "set", "id": self.el["id"], "fields": {}}], since=1))
        self.assertEqual([x["code"] for x in r["refused"]],
                         ["not_found", "bad_input", "bad_input", "bad_input", "bad_input"])
        self.assertEqual(r["version"], 1)

    def test_delete_and_retry(self):
        r = self.ok(self.sync([delete(self.el["id"])], since=1))
        self.assertEqual(r["changes"][0]["deleted"], True)
        self.assertEqual(self.version(), (2, 0))
        r = self.ok(self.sync([delete(self.el["id"])], since=2))
        self.assertEqual((r["version"], r["refused"]), (2, []))
        r = self.ok(self.sync([set_(self.el["id"], x=1)], since=2))
        self.assertEqual(r["refused"][0]["code"], "not_found")
        self.assertEqual(self.ok(self.sync([delete(sid())], since=2))["refused"][0]["code"], "not_found")

    def test_locked(self):
        self.ok(self.sync([set_(self.el["id"], locked=True)], since=1))
        r = self.ok(self.sync([set_(self.el["id"], x=5), delete(self.el["id"]),
                               set_(self.el["id"], locked=False, x=1)], since=2))
        self.assertEqual([x["code"] for x in r["refused"]], ["locked", "locked", "locked"])
        r = self.ok(self.sync([set_(self.el["id"], locked=False)], since=2))
        self.assertEqual((r["refused"], r["version"]), ([], 3))

    def test_get_board_marks_live_elements(self):
        r = self.ok(self.call("get_board", params={"board_id": self.board, "cursor": ""}))
        self.assertEqual(r["elements"][0]["deleted"], False)
        self.assertEqual(r["as_of"], 1)


class ShapesAndTextTest(SyncCase):
    """Step 4: rect, ellipse, diamond and the text box (pizarra-backend.md, section 6)."""

    def test_every_shape_and_a_text_box_are_stored(self):
        els = [shape(type_=t) for t in ("rect", "ellipse", "diamond")]
        els += [shape(fill="none"), textbox(), textbox(size="large", fixed_width=True, w=300)]
        r = self.ok(self.sync([create(e) for e in els]))
        self.assertEqual(r["refused"], [])
        got = {c["id"]: c for c in r["changes"]}
        self.assertEqual(got[els[3]["id"]]["fill"], "none")
        self.assertEqual(got[els[5]["id"]]["size"], "large")
        self.assertEqual(self.version(), (1, 6))

    def test_bad_shapes_and_text_boxes(self):
        bad = [
            shape(fill="#00f"), shape(fill=None), shape(color="blue"), dict(shape(), wide=False),
            shape(type_="triangle"), shape(text="Step"),
            textbox(size="huge"), textbox(fixed_width=1), textbox(fill="blue"),
        ]
        no_fill = shape()
        del no_fill["fill"]
        no_size = textbox()
        del no_size["size"]
        for el in bad + [no_fill, no_size]:
            with self.subTest(el=el):
                r = self.ok(self.sync([create(el)]))
                self.assertEqual([x["code"] for x in r["refused"]], ["bad_input"])

    def test_mark_offsets_count_utf16_units(self):
        # "😀 hi": the emoji is 2 units, so "hi" is [3, 5] in the browser.
        ok = shape(text={"s": "\U0001F600 hi", "marks": [{"bold": [3, 5]}]})
        bad = shape(text={"s": "\U0001F600 hi", "marks": [{"bold": [3, 6]}]})
        r = self.ok(self.sync([create(ok), create(bad)]))
        self.assertEqual([x["id"] for x in r["refused"]], [bad["id"]])

    def test_length_counts_utf16_units_and_half_an_emoji_is_refused(self):
        fits = shape(text={"s": "\U0001F600" * 5000, "marks": []})
        too_long = shape(text={"s": "\U0001F600" * 5001, "marks": []})
        half = shape(text={"s": "a\ud83d", "marks": []})
        r = self.ok(self.sync([create(fits), create(too_long)]))
        self.assertEqual(r["refused"], [{"id": too_long["id"], "code": "too_large"}])
        # A browser's JSON.stringify sends half an emoji escaped, as "\ud83d".
        r = self.ok(self.sync(None, raw=json.dumps([create(half)]), since=1))
        self.assertEqual(r["refused"], [{"id": half["id"], "code": "bad_input"}])

    def test_set_fill_size_and_rich_text(self):
        s, t = shape(), textbox()
        self.ok(self.sync([create(s), create(t)]))
        text = {"s": "Plan\nOne\nTwo", "marks": [{"bold": [0, 4]},
                {"line": 1, "list": "number", "level": 1}, {"line": 2, "list": "bullet", "level": 2},
                {"link": [5, 8], "href": "mailto:a@example.com"}]}
        r = self.ok(self.sync([set_(s["id"], fill="none", text=text, h=260),
                               set_(t["id"], size="small", fixed_width=True, w=180),
                               set_(s["id"], type="text")], since=1))
        self.assertEqual([x["code"] for x in r["refused"]], ["bad_input"])
        got = {c["id"]: c for c in r["changes"]}
        self.assertEqual((got[s["id"]]["fill"], got[s["id"]]["text"], got[s["id"]]["h"]), ("none", text, 260))
        self.assertEqual((got[t["id"]]["size"], got[t["id"]]["fixed_width"]), ("small", True))

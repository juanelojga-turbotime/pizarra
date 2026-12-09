"""Sections and the lock (whiteboard-backend.md, sections 6 and 8; step 6): the
section type and its checks, moving a section with what is inside it in one
call, and the `locked` rule, which refuses every change to a locked element
but unlocking it."""
import json

from synchelp import SyncCase, arrow, create, delete, set_, sid, sticky
from test_rules import ANA


def section(id_=None, **fields):
    el = {"id": id_ or sid(), "type": "section", "x": 0, "y": 0, "w": 600, "h": 400,
          "z": "a0", "locked": False, "name": "Ideas", "color": "blue"}
    el.update(fields)
    return el


class SectionCheckTest(SyncCase):
    def refused(self, el, code="bad_input"):
        # Sent \u-escaped, so half a character can reach the server.
        r = self.ok(self.sync(None, raw=json.dumps([create(el)])))
        self.assertEqual(r["refused"], [{"id": el["id"], "code": code}], el)

    def test_a_section_is_stored(self):
        el = section(name="Ideas ✨", color="teal")
        r = self.ok(self.sync([create(el), create(section(name=""))]))
        self.assertEqual(r["refused"], [])
        got = {c["id"]: c for c in r["changes"]}[el["id"]]
        self.assertEqual((got["type"], got["name"], got["color"], got["author"]),
                         ("section", "Ideas ✨", "teal", "admin"))

    def test_bad_sections_are_refused(self):
        self.refused(section(color="gray"))
        self.refused(section(color=None))
        self.refused(section(name=None))
        self.refused(section(name={"s": "Ideas", "marks": []}))
        self.refused(section(name="two\nlines"))
        self.refused(section(name="half \ud83d"))
        self.refused(section(text={"s": "", "marks": []}))            # a field sections do not have
        el = section()
        del el["color"]
        el["name"] = 5
        self.refused(el)
        self.refused(section(name="x" * 101), "too_large")
        self.ok(self.sync([create(section(name="x" * 100))]))

    def test_a_section_is_renamed_recoloured_and_resized(self):
        el = section()
        self.ok(self.sync([create(el)]))
        r = self.ok(self.sync([set_(el["id"], name="Done", color="green", w=800, h=500)], since=1))
        self.assertEqual(r["refused"], [])
        got = r["changes"][0]
        self.assertEqual((got["name"], got["color"], got["w"], got["h"]), ("Done", "green", 800, 500))
        r = self.ok(self.sync([set_(el["id"], name="y" * 101)], since=2))
        self.assertEqual(r["refused"][0]["code"], "too_large")

    def test_an_arrow_can_end_on_a_section(self):
        el = section()
        a = arrow(to_id=el["id"], to_point=None)
        r = self.ok(self.sync([create(el), create(a)]))
        self.assertEqual(r["refused"], [])


class MoveTest(SyncCase):
    """The browser moves a section and what is inside its frame with one `set`
    each, in one call; every person gets them in the same reply."""

    def setUp(self):
        super().setUp()
        self.frame = section(x=0, y=0)
        self.inside = sticky(x=100, y=100)
        self.locked = sticky(x=300, y=100, locked=True)
        self.ok(self.sync([create(self.frame), create(self.inside), create(self.locked)]))

    def test_a_section_moves_with_its_contents(self):
        r = self.ok(self.sync([set_(self.frame["id"], x=50, y=20), set_(self.inside["id"], x=150, y=120)],
                              since=1))
        self.assertEqual(r["refused"], [])
        got = self.ok(self.pull(since=1, who=ANA))
        moved = {c["id"]: (c["x"], c["y"]) for c in got["changes"]}
        self.assertEqual(moved, {self.frame["id"]: (50, 20), self.inside["id"]: (150, 120)})

    def test_a_locked_element_inside_stays_and_the_rest_moves(self):
        r = self.ok(self.sync([set_(self.frame["id"], x=50), set_(self.inside["id"], x=150),
                               set_(self.locked["id"], x=350)], since=1))
        self.assertEqual(r["refused"], [{"id": self.locked["id"], "code": "locked"}])
        self.assertEqual(self.version()[0], 2)


class LockTest(SyncCase):
    def setUp(self):
        super().setUp()
        self.frame = section()
        self.inside = sticky(x=100, y=100)
        self.ok(self.sync([create(self.frame), create(self.inside)]))
        self.ok(self.sync([set_(self.frame["id"], locked=True)], since=1))

    def codes(self, changes, since=2, who=None):
        return [x["code"] for x in self.ok(self.sync(changes, since=since, who=who))["refused"]]

    def test_a_locked_element_refuses_every_change_but_unlocking(self):
        fid = self.frame["id"]
        self.assertEqual(self.codes([set_(fid, x=5), set_(fid, name="New"), set_(fid, color="red"),
                                     set_(fid, z="a5"), set_(fid, locked=False, x=1), delete(fid)],
                                    who=ANA), ["locked"] * 6)
        self.assertEqual(self.version()[0], 2)
        # Locking it again is a change too, and is refused.
        self.assertEqual(self.codes([set_(fid, locked=True)]), ["locked"])
        # Anyone who can edit may unlock it; then it moves.
        self.assertEqual(self.codes([set_(fid, locked=False)], who=ANA), [])
        self.assertEqual(self.codes([set_(fid, x=5)], since=3), [])

    def test_locking_a_section_locks_its_frame_only(self):
        self.assertEqual(self.codes([set_(self.inside["id"], x=150, y=150)]), [])

    def test_an_element_someone_holds_cannot_be_locked_by_another(self):
        self.ok(self.pull(who=ANA, presence={"holding": [self.inside["id"]]}))
        self.assertEqual(self.codes([set_(self.inside["id"], locked=True)]), ["held"])

    def test_a_locked_element_is_still_a_retry_free_create(self):
        # A create of the same locked element again is a retry, not a change.
        r = self.ok(self.sync([create(dict(self.frame, locked=True))], since=2))
        self.assertEqual((r["refused"], r["version"]), ([], 2))

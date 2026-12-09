"""Arrows (whiteboard-backend.md, sections 6 to 8): the two ends, their checks,
attaching to locked and held elements, and the free end an arrow keeps when the
element at one of its ends is deleted."""
from synchelp import SyncCase, arrow, create, delete, set_, shape, sid, sticky
from test_rules import ANA


def attached(a, b, **fields):
    el = arrow(from_id=a["id"], to_id=b["id"], from_anchor="right", to_anchor="left",
               from_point=None, to_point=None)
    el.update(fields)
    return el


class ArrowCheckTest(SyncCase):
    def setUp(self):
        super().setUp()
        self.a = shape(x=0, y=0, w=200, h=100)
        self.b = sticky(x=400, y=0)
        self.ok(self.sync([create(self.a), create(self.b)]))

    def refused(self, el, code="bad_input"):
        r = self.ok(self.sync([create(el)], since=1))
        self.assertEqual(r["refused"], [{"id": el["id"], "code": code}], el)

    def test_a_free_and_an_attached_arrow_are_stored(self):
        free = arrow(label={"s": "yes", "marks": [{"bold": [0, 3]}]}, style="elbow")
        both = attached(self.a, self.b)
        half = attached(self.a, self.b, to_id=None, to_anchor=None, to_point=[900, 50])
        no_anchor = attached(self.a, self.b, from_anchor=None)
        r = self.ok(self.sync([create(free), create(both), create(half), create(no_anchor)], since=1))
        self.assertEqual(r["refused"], [])
        got = {c["id"]: c for c in r["changes"]}
        self.assertEqual(got[free["id"]]["label"]["s"], "yes")
        self.assertEqual(got[both["id"]]["to_id"], self.b["id"])
        self.assertEqual(got[half["id"]]["to_point"], [900, 50])

    def test_bad_ends_are_refused(self):
        self.refused(arrow(from_point=None))                          # neither id nor point
        self.refused(arrow(from_point=[0]))
        self.refused(arrow(from_point=[0, True]))
        self.refused(arrow(from_point=[0, 2e7]))
        self.refused(arrow(from_anchor="top"))                        # a free end with an anchor
        self.refused(attached(self.a, self.b, from_point=[0, 0]))     # attached and a point
        self.refused(attached(self.a, self.b, to_anchor="middle"))
        self.refused(attached(self.a, self.b, from_id="not an id"))
        self.refused(attached(self.a, self.a))                        # both ends on one element
        self.refused(arrow(style="curved"))
        self.refused(arrow(label="yes"))
        self.refused(arrow(color="blue"))                             # unknown field
        missing = arrow()
        del missing["from_point"]                                     # and no from_id either
        self.refused(missing)

    def test_an_end_must_name_a_live_element_that_is_not_an_arrow(self):
        self.refused(attached(self.a, self.b, to_id=sid()))
        other = arrow()
        self.ok(self.sync([create(other)], since=1))
        self.refused(attached(self.a, other))
        gone = sticky()
        self.ok(self.sync([create(gone), delete(gone["id"])], since=2))
        self.refused(attached(self.a, gone))

    def test_an_arrow_and_its_ends_in_one_call(self):
        c, d = shape(), shape()
        el = attached(c, d)
        r = self.ok(self.sync([create(c), create(d), create(el)], since=1))
        self.assertEqual(r["refused"], [])

    def test_a_locked_element_takes_no_new_arrow_but_keeps_its_old_ones(self):
        el = attached(self.a, self.b)
        self.ok(self.sync([create(el)], since=1))
        self.ok(self.sync([set_(self.b["id"], locked=True)], since=2))
        # The label changes: the end on the locked sticky is not attached again.
        r = self.ok(self.sync([set_(el["id"], label={"s": "no", "marks": []})], since=3))
        self.assertEqual(r["refused"], [])
        # A new arrow, or an end moved onto it, is refused.
        self.refused(attached(self.a, self.b), "locked")
        loose = arrow()
        self.ok(self.sync([create(loose)], since=4))
        r = self.ok(self.sync([set_(loose["id"], to_id=self.b["id"], to_anchor="top", to_point=None)], since=5))
        self.assertEqual(r["refused"], [{"id": loose["id"], "code": "locked"}])

    def test_an_arrow_may_attach_to_an_element_someone_else_holds(self):
        self.ok(self.pull(who=ANA, presence={"holding": [self.b["id"]]}))
        el = attached(self.a, self.b)
        r = self.ok(self.sync([create(el)], since=1))
        self.assertEqual(r["refused"], [])


class FreeEndTest(SyncCase):
    def setUp(self):
        super().setUp()
        self.a = shape(x=0, y=0, w=200, h=100)
        self.b = shape(x=400, y=300, w=100, h=100)
        self.el = attached(self.a, self.b)
        self.ok(self.sync([create(self.a), create(self.b), create(self.el)]))

    def stored(self, id_):
        r = self.ok(self.pull())
        return {c["id"]: c for c in r["changes"]}[id_]

    def test_deleting_an_end_leaves_a_free_end_at_the_anchor(self):
        r = self.ok(self.sync([delete(self.b["id"])], since=1, who=ANA))
        self.assertEqual(r["refused"], [])
        got = {c["id"]: c for c in r["changes"]}
        a = got[self.el["id"]]
        self.assertEqual((a["to_id"], a["to_anchor"], a["to_point"]), (None, None, [400, 350]))
        self.assertEqual(a["from_id"], self.a["id"])
        self.assertEqual((a["version"], a["updated_by"]), (2, "user_ana"))
        self.assertEqual(self.version(), (2, 2))

    def test_deleting_both_ends_frees_both(self):
        self.ok(self.sync([delete(self.a["id"]), delete(self.b["id"])], since=1))
        a = self.stored(self.el["id"])
        self.assertEqual((a["from_id"], a["from_point"]), (None, [200, 50]))
        self.assertEqual((a["to_id"], a["to_point"]), (None, [400, 350]))

    def test_an_end_without_anchor_is_freed_on_the_side_facing_the_other_end(self):
        el = attached(self.a, self.b, from_anchor=None, to_anchor=None, id=sid())
        self.ok(self.sync([create(el)], since=1))
        self.ok(self.sync([delete(self.b["id"])], since=2))
        # From b's centre (450, 350), a's centre (100, 50) is 350 left and 300
        # up; b is square, so its left side faces it.
        self.assertEqual(self.stored(el["id"])["to_point"], [400, 350])

    def test_the_browser_frees_the_end_itself_and_the_server_adds_nothing(self):
        r = self.ok(self.sync([
            set_(self.el["id"], to_id=None, to_anchor=None, to_point=[401, 351]),
            delete(self.b["id"])], since=1))
        self.assertEqual(r["refused"], [])
        self.assertEqual(self.stored(self.el["id"])["to_point"], [401, 351])

    def test_a_locked_arrow_is_freed_too(self):
        self.ok(self.sync([set_(self.el["id"], locked=True)], since=1))
        self.ok(self.sync([delete(self.b["id"])], since=2))
        a = self.stored(self.el["id"])
        self.assertEqual((a["to_id"], a["locked"]), (None, True))

    def test_a_deleted_arrow_is_left_alone(self):
        self.ok(self.sync([delete(self.el["id"]), delete(self.b["id"])], since=1))
        r = self.ok(self.pull(since=1))
        a = {c["id"]: c for c in r["changes"]}[self.el["id"]]
        self.assertEqual((a["deleted"], a["to_id"]), (True, self.b["id"]))

    def test_a_freed_end_stays_on_the_board(self):
        # An element at the edge: its right side is past the last board position.
        edge = shape(x=10000000, y=0, w=200, h=100)
        el = attached(self.a, edge, to_anchor="right", id=sid())
        self.ok(self.sync([create(edge), create(el)], since=1))
        self.ok(self.sync([delete(edge["id"])], since=2))
        self.assertEqual(self.stored(el["id"])["to_point"], [10000000, 50])
        # The arrow can still be changed.
        r = self.ok(self.sync([set_(el["id"], style="elbow")], since=3))
        self.assertEqual(r["refused"], [])

    def test_a_pana_delete_frees_the_end_as_pana(self):
        r = self.ok(self.sync([dict(delete(self.b["id"]), via="pana")], since=1))
        a = {c["id"]: c for c in r["changes"]}[self.el["id"]]
        self.assertEqual(a["via"], "pana")

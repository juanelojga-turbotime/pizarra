"""Tables (whiteboard-backend.md, sections 6, 7 and 13): the table element and its
checks, cells merged per cell, the `table` change that inserts, deletes and
moves rows and columns, retries, the selection lock and the size limits."""
from synchelp import SyncCase, create, delete, set_, sid
from test_rules import ANA, MIA


def rid(n):
    return "row%017d" % n


def cid(n):
    return "col%017d" % n


def text(s):
    return {"s": s, "marks": []}


def table(id_=None, rows=2, cols=2, **fields):
    row_ids = [rid(i) for i in range(1, rows + 1)]
    col_ids = [cid(i) for i in range(1, cols + 1)]
    el = {"id": id_ or sid(), "type": "table", "x": 0, "y": 0, "w": 160 * cols, "h": 36 * rows,
          "z": "a0", "locked": False, "row_ids": row_ids, "col_ids": col_ids,
          "col_widths": {}, "cells": {}}
    el.update(fields)
    return el


def op(id_, action, target, after=None):
    return {"op": "table", "id": id_, "action": action, "target": target, "after": after}


class TableCase(SyncCase):
    def setUp(self):
        super().setUp()
        self.t = table(cells={"%s:%s" % (rid(1), cid(1)): text("Name")})
        self.ok(self.sync([create(self.t)]))

    def stored(self):
        r = self.ok(self.pull(0))
        return next(c for c in r["changes"] if c["id"] == self.t["id"])

    def refused(self, changes, code="bad_input"):
        r = self.ok(self.sync(changes))
        self.assertEqual([x["code"] for x in r["refused"]], [code] * len(changes), changes)


class TableCheckTest(TableCase):
    def test_a_table_is_stored_with_its_cells(self):
        got = self.stored()
        self.assertEqual(got["row_ids"], [rid(1), rid(2)])
        self.assertEqual(got["cells"], {"%s:%s" % (rid(1), cid(1)): text("Name")})

    def test_bad_tables_are_refused(self):
        bad = [
            table(row_ids=[]),                                   # no rows
            table(col_ids=[]),
            table(row_ids=["not an id"]),
            table(row_ids=[rid(1), rid(1)]),                     # the same id twice
            table(row_ids=[rid(1)], col_ids=[rid(1)]),           # a row and a column share an id
            table(col_widths={cid(9): 100}),                     # a column it does not have
            table(col_widths={cid(1): 10}),                      # narrower than TABLE_COL_MIN
            table(col_widths={cid(1): True}),
            table(cells={"%s:%s" % (rid(9), cid(1)): text("x")}),
            table(cells={"%s:%s" % (rid(1), cid(1)): "x"}),      # a cell is a text object
            table(cells=[]),
        ]
        self.refused([create(el) for el in bad])

    def test_more_than_50_rows_or_20_columns_is_too_large(self):
        self.refused([create(table(rows=51, cols=1))], "too_large")
        self.refused([create(table(rows=1, cols=21))], "too_large")
        r = self.ok(self.sync([create(table(rows=50, cols=20))]))
        self.assertEqual(r["refused"], [])

    def test_a_cell_over_the_text_limit_is_too_large(self):
        long = {"%s:%s" % (rid(1), cid(2)): text("x" * 10001)}
        self.refused([set_(self.t["id"], cells=long)], "too_large")

    def test_a_table_that_would_pass_90_kb_is_refused(self):
        # 2 rows x 2 columns of 9,000 characters fit; the fifth cell does not.
        cells = {}
        for r in (1, 2):
            for c in (1, 2):
                cells["%s:%s" % (rid(r), cid(c))] = text("é" * 9000)
        r = self.ok(self.sync([set_(self.t["id"], cells=cells)]))
        self.assertEqual(r["refused"], [])
        r = self.ok(self.sync([op(self.t["id"], "insert_row", rid(3), rid(2)),
                               set_(self.t["id"], cells={"%s:%s" % (rid(3), cid(1)): text("é" * 9000)})]))
        self.assertEqual(r["refused"], [{"id": self.t["id"], "code": "too_large"}])
        got = self.stored()
        self.assertEqual(got["row_ids"], [rid(1), rid(2), rid(3)])  # the row went in; the cell did not
        self.assertNotIn("%s:%s" % (rid(3), cid(1)), got["cells"])


class CellTest(TableCase):
    def test_cells_merge_per_cell_and_null_or_empty_clears(self):
        a, b = "%s:%s" % (rid(1), cid(1)), "%s:%s" % (rid(2), cid(2))
        self.ok(self.sync([set_(self.t["id"], cells={b: text("Done")})]))
        self.assertEqual(self.stored()["cells"], {a: text("Name"), b: text("Done")})
        self.ok(self.sync([set_(self.t["id"], cells={a: None, b: text("")})]))
        self.assertEqual(self.stored()["cells"], {})

    def test_typing_in_two_cells_at_once_loses_nothing(self):
        # Ana and Mia each send their own cell from the same board version.
        a, b = "%s:%s" % (rid(1), cid(2)), "%s:%s" % (rid(2), cid(1))
        self.ok(self.sync([set_(self.t["id"], cells={a: text("Ana's")})], since=1, who=ANA))
        self.ok(self.sync([set_(self.t["id"], cells={b: text("Mia's")})], since=1, who=MIA))
        cells = self.stored()["cells"]
        self.assertEqual((cells[a], cells[b]), (text("Ana's"), text("Mia's")))
        self.assertEqual(len(cells), 3)

    def test_the_same_cell_twice_is_last_write_wins(self):
        a = "%s:%s" % (rid(1), cid(1))
        self.ok(self.sync([set_(self.t["id"], cells={a: text("first")})], who=ANA))
        self.ok(self.sync([set_(self.t["id"], cells={a: text("second")})], who=MIA))
        self.assertEqual(self.stored()["cells"][a], text("second"))

    def test_a_cell_of_a_deleted_row_is_dropped(self):
        self.ok(self.sync([op(self.t["id"], "delete_row", rid(2))], who=ANA))
        before = self.version()[0]
        r = self.ok(self.sync([set_(self.t["id"], cells={"%s:%s" % (rid(2), cid(1)): text("late")})], who=MIA))
        self.assertEqual(r["refused"], [])
        self.assertEqual(self.version()[0], before, "a set that changes nothing writes nothing")
        self.assertEqual(list(self.stored()["cells"]), ["%s:%s" % (rid(1), cid(1))])

    def test_a_retried_cell_set_does_not_move_the_version(self):
        change = set_(self.t["id"], cells={"%s:%s" % (rid(2), cid(2)): text("x")})
        self.ok(self.sync([change]))
        v = self.version()[0]
        self.ok(self.sync([change]))
        self.assertEqual(self.version()[0], v)


class TableOpTest(TableCase):
    def test_two_people_add_rows_at_the_same_spot_and_both_survive(self):
        self.ok(self.sync([op(self.t["id"], "insert_row", rid(10), rid(1))], since=1, who=ANA))
        self.ok(self.sync([op(self.t["id"], "insert_row", rid(11), rid(1))], since=1, who=MIA))
        self.assertEqual(self.stored()["row_ids"], [rid(1), rid(11), rid(10), rid(2)])

    def test_insert_at_the_start_and_after_a_row_that_is_gone(self):
        self.ok(self.sync([op(self.t["id"], "insert_col", cid(10), None),
                           op(self.t["id"], "insert_col", cid(11), cid(99))]))
        self.assertEqual(self.stored()["col_ids"], [cid(10), cid(1), cid(2), cid(11)])

    def test_a_retried_insert_or_delete_lands_once(self):
        ins = op(self.t["id"], "insert_row", rid(10), rid(1))
        self.ok(self.sync([ins]))
        v = self.version()[0]
        self.ok(self.sync([ins]))
        self.assertEqual(self.version()[0], v)
        self.assertEqual(self.stored()["row_ids"].count(rid(10)), 1)
        rm = op(self.t["id"], "delete_row", rid(10))
        self.ok(self.sync([rm]))
        self.ok(self.sync([rm]))
        self.assertEqual(self.stored()["row_ids"], [rid(1), rid(2)])

    def test_delete_takes_its_cells_and_width(self):
        cells = {"%s:%s" % (rid(1), cid(2)): text("b"), "%s:%s" % (rid(2), cid(1)): text("c")}
        self.ok(self.sync([set_(self.t["id"], cells=cells, col_widths={cid(1): 200, cid(2): 90})]))
        self.ok(self.sync([op(self.t["id"], "delete_col", cid(2))]))
        got = self.stored()
        self.assertEqual(got["col_ids"], [cid(1)])
        self.assertEqual(got["col_widths"], {cid(1): 200})
        self.assertEqual(sorted(got["cells"]), ["%s:%s" % (rid(1), cid(1)), "%s:%s" % (rid(2), cid(1))])
        self.ok(self.sync([op(self.t["id"], "delete_row", rid(1))]))
        self.assertEqual(list(self.stored()["cells"]), ["%s:%s" % (rid(2), cid(1))])

    def test_the_last_row_or_column_cannot_go(self):
        self.ok(self.sync([op(self.t["id"], "delete_row", rid(2))]))
        self.refused([op(self.t["id"], "delete_row", rid(1))])

    def test_move(self):
        self.ok(self.sync([op(self.t["id"], "insert_row", rid(3), rid(2)),
                           op(self.t["id"], "move_row", rid(3), None),
                           op(self.t["id"], "move_row", rid(1), rid(2))]))
        self.assertEqual(self.stored()["row_ids"], [rid(3), rid(2), rid(1)])
        v = self.version()[0]
        self.ok(self.sync([op(self.t["id"], "move_row", rid(9), None)]))  # gone: nothing happens
        self.assertEqual(self.version()[0], v)

    def test_more_than_50_rows_is_refused(self):
        changes = [op(self.t["id"], "insert_row", rid(100 + i), None) for i in range(48)]
        r = self.ok(self.sync(changes))
        self.assertEqual(r["refused"], [])
        self.refused([op(self.t["id"], "insert_row", rid(200), None)], "too_large")

    def test_bad_table_changes(self):
        st = {"id": sid(), "type": "sticky", "x": 0, "y": 0, "w": 200, "h": 200, "z": "a0",
              "locked": False, "color": "yellow", "wide": False, "text": text(""), "show_author": True}
        self.ok(self.sync([create(st)]))
        self.refused([op(self.t["id"], "split_row", rid(3)),
                      op(self.t["id"], "insert_row", "bad id"),
                      op(self.t["id"], "insert_row", rid(3), "bad id"),
                      op(st["id"], "insert_row", rid(3))])
        self.refused([op(sid(), "insert_row", rid(3))], "not_found")
        self.ok(self.sync([delete(self.t["id"])]))
        self.refused([op(self.t["id"], "insert_row", rid(3))], "not_found")


class TableLockTest(TableCase):
    def test_a_locked_table_refuses_cells_and_rows(self):
        self.ok(self.sync([set_(self.t["id"], locked=True)]))
        self.refused([op(self.t["id"], "insert_row", rid(3)),
                      set_(self.t["id"], cells={"%s:%s" % (rid(1), cid(1)): text("x")})], "locked")

    def test_a_held_table_refuses_every_cell_and_row(self):
        self.ok(self.sync([], who=ANA, presence={"holding": [self.t["id"]], "via": "", "note": ""}))
        self.refused([op(self.t["id"], "insert_row", rid(3)),
                      set_(self.t["id"], cells={"%s:%s" % (rid(2), cid(2)): text("x")})], "held")
        r = self.ok(self.sync([op(self.t["id"], "insert_row", rid(3), rid(2))], who=ANA,
                              presence={"holding": [self.t["id"]], "via": "", "note": ""}))
        self.assertEqual(r["refused"], [])


class TableStyleTest(TableCase):
    """Text size per table or per cell, and a cell's fill and text colour, so a
    header or a total row can be dark (Juan's FigJam review, 10 Dec 2026)."""

    def key(self, r, c):
        return "%s:%s" % (rid(r), cid(c))

    def test_font_size_is_set_and_cleared(self):
        self.ok(self.sync([set_(self.t["id"], font_size=18)]))
        self.assertEqual(self.stored()["font_size"], 18)
        self.ok(self.sync([set_(self.t["id"], font_size=None)]))
        self.assertNotIn("font_size", self.stored())

    def test_cell_styles_merge_per_cell_and_per_key(self):
        dark = {"fill": "ink", "color": "paper"}
        self.ok(self.sync([set_(self.t["id"], cell_styles={self.key(1, 1): dark, self.key(1, 2): dark})]))
        self.ok(self.sync([set_(self.t["id"], cell_styles={self.key(1, 1): {"size": 24}})]))
        got = self.stored()["cell_styles"]
        self.assertEqual(got[self.key(1, 1)], {"fill": "ink", "color": "paper", "size": 24})
        self.assertEqual(got[self.key(1, 2)], dark)
        self.ok(self.sync([set_(self.t["id"], cell_styles={self.key(1, 1): {"fill": "none", "color": None, "size": None},
                                                           self.key(1, 2): None})]))
        self.assertNotIn("cell_styles", self.stored())

    def test_bad_styles_are_refused(self):
        bad = [
            table(font_size=13),
            table(cell_styles={self.key(1, 1): {"fill": "black"}}),
            table(cell_styles={self.key(1, 1): {"color": "#000"}}),
            table(cell_styles={self.key(1, 1): {"size": 99}}),
            table(cell_styles={self.key(1, 1): {"bold": True}}),
            table(cell_styles={self.key(1, 1): {}}),
            table(cell_styles={"%s:%s" % (rid(9), cid(1)): {"fill": "ink"}}),
        ]
        self.refused([create(el) for el in bad])

    def test_deleting_a_row_drops_its_styles(self):
        self.ok(self.sync([set_(self.t["id"], cell_styles={self.key(1, 1): {"fill": "ink"}, self.key(2, 1): {"fill": "red"}})]))
        self.ok(self.sync([op(self.t["id"], "delete_row", rid(1))]))
        self.assertEqual(self.stored()["cell_styles"], {self.key(2, 1): {"fill": "red"}})

    def test_a_table_without_style_fields_is_still_valid(self):
        self.assertNotIn("font_size", self.stored())
        self.assertNotIn("cell_styles", self.stored())

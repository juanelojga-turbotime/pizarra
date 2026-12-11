"""What the server fills in for a Pana, and grid placement (whiteboard-backend.md,
section 7, "Creates from a Pana" and "Grid placement").

`prepare` runs over a sync call's changes before any of them is applied, in
the same transaction. It:

1. gives a create without an `id` a new random one, and maps its `ref`;
2. swaps refs for ids wherever an id is expected (a set's, delete's or table
   change's `id`, an arrow's `from_id` and `to_id`, `in_section`);
3. fills in the fields a create left out, from the defaults below and in
   `core/limits.py`;
4. lays out the creates without `x` and `y` (and the sets that carry
   `in_section` and no `x` or `y`) in a grid: inside their section, growing it
   if needed, or to the right of the board's content;
5. gives an arrow without a box the box around its two ends.

A change this pass cannot make sense of (a ref used twice, a section name that
matches no section or several) is refused on its own, like any other change.
The browser always sends complete creates, so for it this pass changes nothing.

hot.py imports this module, so it imports only what hot.py may (section 3).
"""
import json
import math

from core import db, model, zkey
from core import limits as L
from core.errors import Fail
from core.inputs import is_element_id

GAP = 40           # space between two placed elements, in board units
PAD = 40           # space between a section's edge and the grid inside it
FAR = 200          # space between the board's content and a grid beside it
MAX_REF = 40       # a ref's length, in characters
NEW_ID = 20        # length of an id the server makes

# What the browser draws with (gui/limits.js); a test checks they agree. Used
# only to guess how tall a sticky or how wide a text box a Pana's text needs.
STICKY_FONT = 16
STICKY_LINE = 1.4
AUTHOR_FONT = 11
CELL_FONT = 14
CHAR_W = 0.55      # an average character's width, times the font size

TEXT_PX = {"small": L.TEXT_SMALL, "medium": L.TEXT_MEDIUM, "large": L.TEXT_LARGE}

# The defaults of the browser's tools (gui/tools/*.js).
DEFAULTS = {
    "sticky": {"color": "yellow", "wide": False, "show_author": True},
    "rect": {"fill": "blue"},
    "ellipse": {"fill": "blue"},
    "diamond": {"fill": "blue"},
    "text": {"size": "medium", "fixed_width": False},
    "section": {"name": "", "color": "blue"},
    "arrow": {"from_id": None, "to_id": None, "from_anchor": None, "to_anchor": None,
              "style": "straight"},
    "table": {"col_widths": {}},
}
TEXT_FIELD = {"sticky": "text", "rect": "text", "ellipse": "text", "diamond": "text",
              "text": "text", "arrow": "label"}


class Refused(object):
    """A change refused before it was applied."""

    def __init__(self, change, fail):
        self.change = change
        self.fail = fail


class Grow(object):
    """A set that grows a section, applied only if at least one of `members`
    (the ids placed in it) was written."""

    def __init__(self, change, members):
        self.change = change
        self.members = members


def _index(work, change):
    """Where `change` is in `work`, by identity: two changes can be equal."""
    for i, item in enumerate(work):
        if item is change:
            return i
    raise ValueError("change not in work")


def _refuse(work, change, fail):
    work[_index(work, change)] = Refused(change, fail)


def _size_ok(el):
    """w and h are numbers the grid can use; model.check refuses the rest."""
    for key in ("w", "h"):
        v = el.get(key)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 < v <= L.MAX_SIZE:
            return False
    return True


BAD_SIZE = "w and h must be above 0 and at most %d." % L.MAX_SIZE


class Prepared(object):
    def __init__(self):
        self.items = []    # changes, or Refused
        self.refs = {}     # ref -> element id
        self.ref_of = {}   # element id -> ref


def _plain_text(value):
    """A text object without `marks` gets an empty list. Anything else is left
    as it is, for model.check to accept or refuse."""
    if isinstance(value, dict) and "s" in value and "marks" not in value:
        out = dict(value)
        out["marks"] = []
        return out
    return value


def _lines(s, per_line):
    per_line = max(1, per_line)
    return sum(max(1, int(math.ceil(len(part) / float(per_line)))) for part in s.split("\n"))


def _text_s(el, key):
    t = el.get(key)
    return t["s"] if isinstance(t, dict) and isinstance(t.get("s"), str) else ""


def sticky_height(s, w, show_author):
    """About the height the browser grows a sticky to (gui/canvas/draw/sticky.js)."""
    per_line = int((w - 2 * L.STICKY_PAD) / (STICKY_FONT * CHAR_W))
    need = 2 * L.STICKY_PAD + _lines(s, per_line) * STICKY_FONT * STICKY_LINE
    if show_author:
        need += AUTHOR_FONT * 2
    return max(L.STICKY_MIN_H, int(math.ceil(need)))


def text_box_size(s, size):
    px = TEXT_PX.get(size, L.TEXT_MEDIUM)
    lines = s.split("\n")
    longest = max(len(line) for line in lines)
    w = max(px, int(math.ceil(longest * px * CHAR_W)) + 8)
    return min(w, L.MAX_SIZE), int(math.ceil(len(lines) * px * 1.4))


def _row_height(texts, font=CELL_FONT):
    per_line = int((L.TABLE_COL_W - 2 * L.TABLE_PAD) / (font * CHAR_W))
    most = max([_lines(t, per_line) for t in texts] or [1])
    return max(L.TABLE_ROW_H, int(math.ceil(2 * L.TABLE_PAD + most * font * 1.4)))


def _row_styles(el, row_ids, col_ids):
    """`row_styles`, a list beside `rows` (null for a plain row), is a Pana's
    short way to style whole rows: each {fill, color, size} goes on every cell."""
    given = el.pop("row_styles", None)
    if given is None:
        return
    if not isinstance(given, list) or len(given) > len(row_ids):
        raise Fail("bad_input", "row_styles must be a list beside rows, one style or null per row.")
    styles = dict(el.get("cell_styles") or {})
    for r, st in zip(row_ids, given):
        if st is None:
            continue
        model.check_cell_style(st)
        for c in col_ids:
            styles[model.cell_key(r, c)] = dict(st)
    if styles:
        el["cell_styles"] = styles


def _table_from_rows(el):
    """`rows`, a list of rows of plain strings, is a Pana's short way to give a
    table: the server makes the row and column ids and the cells."""
    rows = el.pop("rows")
    if (not isinstance(rows, list) or not rows
            or not all(isinstance(r, list) and all(isinstance(c, str) for c in r) for r in rows)):
        raise Fail("bad_input", "rows must be a list of rows, each a list of strings.")
    cols = max(1, max(len(r) for r in rows))
    if len(rows) > L.MAX_TABLE_ROWS or cols > L.MAX_TABLE_COLS:
        raise Fail("too_large", "A table has at most %d rows and %d columns."
                   % (L.MAX_TABLE_ROWS, L.MAX_TABLE_COLS))
    row_ids = [db.new_id(NEW_ID) for _ in rows]
    col_ids = [db.new_id(NEW_ID) for _ in range(cols)]
    cells = {}
    for r, row in zip(row_ids, rows):
        for c, text in zip(col_ids, row):
            if text:
                cells[model.cell_key(r, c)] = {"s": text, "marks": []}
    el["row_ids"], el["col_ids"], el["cells"] = row_ids, col_ids, cells
    _row_styles(el, row_ids, col_ids)
    if "h" not in el:
        base = el.get("font_size") if el.get("font_size") in model.TABLE_FONT_SIZES else CELL_FONT
        el["h"] = sum(_row_height(row, max([base] + [st.get("size", base) for k, st in (el.get("cell_styles") or {}).items() if k.startswith(r + ":")]))
                      for r, row in zip(row_ids, rows))


def _rows_as_stored(rows, stored):
    """True when `rows`, a Pana's short way to give a table, is what the stored
    table holds, row by row: so a second send of the same create is a retry."""
    row_ids, col_ids = stored.get("row_ids"), stored.get("col_ids")
    cells = stored.get("cells")
    if (stored.get("type") != "table" or not isinstance(rows, list)
            or not isinstance(row_ids, list) or not isinstance(col_ids, list)
            or not isinstance(cells, dict) or len(rows) != len(row_ids)):
        return False
    for r, row in zip(row_ids, rows):
        if not isinstance(row, list) or len(row) > len(col_ids):
            return False
        padded = list(row) + [""] * (len(col_ids) - len(row))
        for c, text in zip(col_ids, padded):
            cell = cells.get(model.cell_key(r, c))
            if (cell["s"] if isinstance(cell, dict) else "") != text:
                return False
    return True


def fill(el):
    """Fills in what a create left out, except the id, z, x and y. An unknown
    type is refused first, with model.check's detail, so it is never refused
    for a size it was not given (spec #178, part E)."""
    kind = el.get("type")
    if kind not in model.TYPES:
        raise model.bad_type()
    for key, value in DEFAULTS.get(kind, {}).items():
        el.setdefault(key, json.loads(json.dumps(value)))
    el.setdefault("locked", False)
    key = TEXT_FIELD.get(kind)
    if key:
        el[key] = _plain_text(el.get(key, {"s": "", "marks": []}))
    if kind == "sticky":
        el.setdefault("w", L.STICKY_WIDE_W if el.get("wide") is True else L.STICKY_W)
        if "h" not in el and isinstance(el.get("w"), (int, float)):
            el["h"] = sticky_height(_text_s(el, "text"), el["w"], el.get("show_author") is True)
    elif kind in model.SHAPES:
        el.setdefault("w", L.SHAPE_W)
        el.setdefault("h", L.SHAPE_H)
    elif kind == "text":
        w, h = text_box_size(_text_s(el, "text"), el.get("size"))
        el.setdefault("w", w)
        el.setdefault("h", h)
    elif kind == "section":
        el.setdefault("w", L.SECTION_W)
        el.setdefault("h", L.SECTION_H)
    elif kind == "arrow":
        for end in model.ENDS:
            if end + "_point" not in el:
                el[end + "_point"] = None
    elif kind == "table":
        if "rows" in el and "row_ids" not in el:
            _table_from_rows(el)
        elif "row_ids" not in el and "col_ids" not in el:
            el["row_ids"] = [db.new_id(NEW_ID) for _ in range(L.TABLE_ROWS)]
            el["col_ids"] = [db.new_id(NEW_ID) for _ in range(L.TABLE_COLS)]
        el.setdefault("cells", {})
        if isinstance(el.get("cells"), dict):
            el["cells"] = {k: _plain_text(v) for k, v in el["cells"].items()}
        if isinstance(el.get("col_ids"), list) and isinstance(el.get("col_widths"), dict):
            widths = el["col_widths"]

            def width(col):
                w = widths.get(col, L.TABLE_COL_W) if isinstance(col, str) else None
                return w if isinstance(w, (int, float)) and not isinstance(w, bool) else L.TABLE_COL_W
            el.setdefault("w", sum(width(c) for c in el["col_ids"]))
        if isinstance(el.get("row_ids"), list):
            el.setdefault("h", L.TABLE_ROW_H * max(1, len(el["row_ids"])))


def _box(el):
    return el["x"], el["y"], el["w"], el["h"]


def _has_box(el):
    return all(isinstance(el.get(k), (int, float)) and not isinstance(el.get(k), bool)
               for k in ("x", "y", "w", "h"))


def _centre_in(el, sec):
    if not _has_box(el):
        return False
    cx, cy = el["x"] + el["w"] / 2.0, el["y"] + el["h"] / 2.0
    return sec["x"] <= cx <= sec["x"] + sec["w"] and sec["y"] <= cy <= sec["y"] + sec["h"]


def _grid(items, cols, left, top):
    """Lays items (each with w and h) out left to right, top to bottom, in
    `cols` columns as wide as the widest item; each row as tall as its tallest.
    Answers (right, bottom) of the grid."""
    cell_w = max(it["w"] for it in items)
    y = top
    right = left
    for start in range(0, len(items), cols):
        row = items[start:start + cols]
        for i, it in enumerate(row):
            it["x"] = left + i * (cell_w + GAP)
            it["y"] = y
            right = max(right, it["x"] + cell_w)
        y += max(it["h"] for it in row) + GAP
    return right, y - GAP


def _sqrt_cols(n):
    return max(1, int(math.ceil(math.sqrt(n))))


class _Board(object):
    """The live elements of the board, read once, when placement needs them."""

    def __init__(self, conn, board_id):
        self.conn, self.id = conn, board_id
        self._all = None

    def all(self):
        if self._all is None:
            self._all = {}
            for id_, type_, z, data in self.conn.execute(
                    "SELECT id, type, z, data FROM elements WHERE board_id = ? AND deleted = 0",
                    (self.id,)):
                self._all[id_] = model.join(id_, type_, z, data)
        return self._all

    def top_z(self):
        row = self.conn.execute("SELECT MAX(z) FROM elements WHERE board_id = ? AND deleted = 0",
                                (self.id,)).fetchone()
        return row[0] if row and row[0] else None


def _check_in(value):
    if value is not None and not isinstance(value, str):
        raise Fail("bad_input", "in_section must be a section's id, ref or name.")


def _take(container, key):
    """Takes `key` out of a dict, if it is there."""
    return container.pop(key) if isinstance(container, dict) and key in container else None


def prepare(conn, board_id, items, holders=None, caller_id=None):
    """The changes of one sync call, ready to apply (see the module's notes)."""
    out = Prepared()
    holders = holders or {}
    board = _Board(conn, board_id)
    # 1. ids and refs. Creates are copied, so the caller's list is not changed.
    work = []
    for change in items:
        if not isinstance(change, dict):
            work.append(change)
            continue
        change = dict(change)
        op = change.get("op")
        try:
            if op == "create" and isinstance(change.get("el"), dict):
                el = dict(change["el"])
                change["el"] = el
                ref, inner_ref = change.pop("ref", None), _take(el, "ref")
                ref = inner_ref if ref is None else ref
                section = change.pop("in_section", None)
                inner = _take(el, "in_section")
                change["_in"] = section if section is not None else inner
                _check_in(change["_in"])
                if "id" in el and not is_element_id(el["id"]):
                    raise Fail("bad_input", "id is not an element id.")
                if "id" not in el:
                    el["id"] = db.new_id(NEW_ID)
                if ref is not None:
                    if not isinstance(ref, str) or not 0 < len(ref) <= MAX_REF:
                        raise Fail("bad_input", "ref must be a short name of 1 to %d characters." % MAX_REF)
                    if ref in out.refs:
                        change["_ref"] = ref  # so the refusal names it
                        raise Fail("bad_input", "The ref %s is used twice in this call." % ref)
                if ref is not None:
                    out.refs[ref] = el["id"]
                    out.ref_of[el["id"]] = ref
            elif op == "set":
                if isinstance(change.get("fields"), dict):
                    change["fields"] = dict(change["fields"])
                section = change.pop("in_section", None)
                inner = _take(change.get("fields"), "in_section")
                change["_in"] = section if section is not None else inner
                _check_in(change["_in"])
        except Fail as fail:
            work.append(Refused(change, fail))
            continue
        work.append(change)
    # 2. refs to ids.
    def real(value):
        return out.refs.get(value, value) if isinstance(value, str) else value
    for change in work:
        if not isinstance(change, dict):
            continue
        if change.get("op") in ("set", "delete", "table") and "id" in change:
            change["id"] = real(change["id"])
        if change.get("_in") is not None:
            change["_in"] = real(change["_in"])
        for holder in (change.get("el"), change.get("fields")):
            if isinstance(holder, dict):
                for end in model.ENDS:
                    if end + "_id" in holder:
                        holder[end + "_id"] = real(holder[end + "_id"])
    # 3. defaults, and z above everything, in the order of the creates. A
    # create whose id is already a live element is left as it was sent: it is
    # a retry, or refused as "already used" when it is applied.
    live = board.all()
    creates = [c for c in work if isinstance(c, dict) and c.get("op") == "create"
               and isinstance(c.get("el"), dict) and c["el"].get("id") not in live]
    for change in work:
        if (isinstance(change, dict) and change.get("op") == "create"
                and isinstance(change.get("el"), dict) and change["el"].get("id") in live):
            el = change["el"]
            for key in ("text", "label"):
                if key in el:
                    el[key] = _plain_text(el[key])  # as the first send stored it
            if isinstance(el.get("cells"), dict):
                el["cells"] = {k: _plain_text(v) for k, v in el["cells"].items()}
            if "rows" in el and _rows_as_stored(el["rows"], live[el["id"]]):
                del el["rows"]  # the first send made it into row_ids, col_ids and cells
                el.pop("row_styles", None)  # and its row_styles into cell_styles
    top = None
    if any("z" not in c["el"] for c in creates):
        top = board.top_z()
    sized = set()   # new sections given their own width
    for change in creates:
        el = change["el"]
        if el.get("type") == "section" and "w" in el:
            sized.add(el["id"])
        try:
            fill(el)
        except Fail as fail:
            _refuse(work, change, fail)
            continue
        if "z" not in el:
            top = zkey.above(top)
            el["z"] = top
        elif zkey.valid(el["z"]) and (top is None or el["z"] > top):
            top = el["z"]
    creates = [c for c in work if isinstance(c, dict) and c.get("op") == "create"
               and isinstance(c.get("el"), dict) and c["el"].get("id") not in live]
    new_by_id = {c["el"]["id"]: c["el"] for c in creates}
    # 4. placement.
    placed = []   # (change, element to place, section or None)
    for change in creates:
        el = change["el"]
        has_x, has_y = "x" in el, "y" in el
        if has_x != has_y:
            _refuse(work, change, Fail("bad_input", "Give both x and y, or neither."))
            continue
        if has_x:
            continue
        if el.get("type") == "arrow":
            continue  # an arrow's box comes from its ends (step 5)
        if el.get("type") == "section" and change.get("_in") is not None:
            _refuse(work, change, Fail("bad_input", "A section cannot go in a section."))
            continue
        if not _size_ok(el):
            _refuse(work, change, Fail("bad_input", BAD_SIZE))
            continue
        placed.append((change, el))
    for change in work:
        if (isinstance(change, dict) and change.get("op") == "set" and change.get("_in") is not None
                and isinstance(change.get("fields"), dict)
                and "x" not in change["fields"] and "y" not in change["fields"]):
            eid = change.get("id")
            stored = board.all().get(eid) if isinstance(eid, str) else None
            if stored is None and not change["fields"] and eid not in new_by_id:
                _refuse(work, change, Fail("not_found", "There is no such element."))
                continue
            if stored is None or stored["type"] in ("arrow", "section"):
                continue  # applying it gives the right refusal, or it stays where it is
            if stored.get("locked") or holders.get(stored["id"], caller_id) != caller_id:
                if not change["fields"]:
                    # Its own place, so applying it refuses it as locked or held.
                    change["fields"] = {"x": stored["x"], "y": stored["y"]}
                continue
            el = dict(stored)
            el.update({k: v for k, v in change["fields"].items() if k in ("w", "h")})
            if not _size_ok(el):
                _refuse(work, change, Fail("bad_input", BAD_SIZE))
                continue
            placed.append((change, el))
    if placed or any(isinstance(c, dict) and c.get("_in") is not None for c in work):
        _place(board, work, placed, new_by_id, sized, holders, caller_id)
    # 5. arrow boxes.
    for change in creates:
        el = change["el"]
        if el.get("type") == "arrow" and not all(k in el for k in ("x", "y", "w", "h")):
            _arrow_box(el, new_by_id, board)
    for change in work:
        if isinstance(change, dict):
            change.pop("_in", None)
    out.items = work
    return out


def _section_of(value, board, new_by_id):
    """The section `value` names: an id (or a ref, already swapped) of a section
    made in this call or on the board, or the exact name of one live section."""
    for pool in (new_by_id, board.all()):
        el = pool.get(value)
        if el is not None:
            if el.get("type") != "section":
                raise Fail("bad_input", "in_section names an element that is not a section.")
            return el
    if not isinstance(value, str):
        raise Fail("bad_input", "in_section must be a section's id, ref or name.")
    found = [el for el in list(new_by_id.values()) + list(board.all().values())
             if el.get("type") == "section" and el.get("name") == value]
    if not found:
        raise Fail("bad_input", "No section is named %s." % value[:100])
    if len(found) > 1:
        raise Fail("bad_input", "%d sections are named %s; use the section's id."
                   % (len(found), value[:100]))
    return found[0]


def _place(board, work, placed, new_by_id, sized, holders, caller_id):
    groups = {}   # section id or None -> [elements]
    order = []
    sections = {}
    for change, el in placed:
        key = None
        if change.get("_in") is not None:
            try:
                sec = _section_of(change["_in"], board, new_by_id)
            except Fail as fail:
                _refuse(work, change, fail)
                continue
            key = sec["id"]
            sections[key] = sec
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append((change, el))
    # A new section with no size of its own grows to fit its grid before the
    # board's free grid is laid out, so the two never overlap.
    new_sizes = {}
    for key in order:
        if key is not None and key in new_by_id and key not in sized:
            sec, items = sections[key], [el for _, el in groups[key]]
            new_sizes[key] = _section_grid_size(sec, items)
    for key, (w, h) in new_sizes.items():
        sec = sections[key]
        sec["w"], sec["h"] = max(sec["w"], w), max(sec["h"], h)
    if None in groups:
        _free_grid(board, [el for _, el in groups[None]], new_by_id, placed)
    for key in order:
        if key is None:
            continue
        sec, members = sections[key], groups[key]
        if not _has_box(sec):
            continue  # a section with a broken box: model.check refuses it
        items = [el for _, el in members]
        placing = set(id(el) for el in items)
        moving = set(el["id"] for el in items)
        inside = [el for el in list(board.all().values()) + list(new_by_id.values())
                  if el.get("type") not in ("section", "arrow") and el["id"] not in moving
                  and id(el) not in placing and _centre_in(el, sec)]
        top = sec["y"] + PAD
        if inside:
            top = max(el["y"] + el["h"] for el in inside) + GAP
        left = sec["x"] + PAD
        cell_w = max(el["w"] for el in items)
        # As many columns as fit in the section's width, so it grows down, not
        # into its neighbours; a new section with no width of its own takes the
        # square root of the count, and was sized for it above.
        cols = max(1, min(len(items), int((sec["w"] - 2 * PAD + GAP) // (cell_w + GAP))))
        right, bottom = _grid(items, cols, left, top)
        need_w = right + PAD - sec["x"]
        need_h = bottom + PAD - sec["y"]
        grow = {}
        if need_w > sec["w"]:
            grow["w"] = min(L.MAX_SIZE, need_w)
        if need_h > sec["h"]:
            grow["h"] = min(L.MAX_SIZE, need_h)
        for change, el in members:
            if change.get("op") == "set":
                change["fields"]["x"], change["fields"]["y"] = el["x"], el["y"]
        if not grow:
            continue
        if key in new_by_id:
            sec.update(grow)
        elif not sec.get("locked") and holders.get(key, caller_id) == caller_id:
            # After its last member, and only if one of them is written.
            first, last = members[0][0], members[-1][0]
            grow_change = {"op": "set", "id": key, "fields": grow}
            if first.get("via"):
                grow_change["via"] = first["via"]
            work.insert(_index(work, last) + 1, Grow(grow_change, [el["id"] for _, el in members]))


def _section_grid_size(sec, items):
    cols = _sqrt_cols(len(items))
    cell_w = max(el["w"] for el in items)
    rows = [items[i:i + cols] for i in range(0, len(items), cols)]
    w = 2 * PAD + cols * cell_w + (cols - 1) * GAP
    h = 2 * PAD + sum(max(el["h"] for el in row) for row in rows) + (len(rows) - 1) * GAP
    return w, h


def _free_grid(board, items, new_by_id, placed):
    """Beside the board's content: to its right, level with its top, FAR away.
    On an empty board at 0, 0."""
    placing = set(id(el) for _, el in placed)
    boxes = [el for el in board.all().values() if _has_box(el)]
    boxes += [el for el in new_by_id.values() if id(el) not in placing and _has_box(el)]
    if boxes:
        left = max(el["x"] + el["w"] for el in boxes) + FAR
        top = min(el["y"] for el in boxes)
    else:
        left = top = 0
    _grid(items, _sqrt_cols(len(items)), left, top)


def _arrow_box(el, new_by_id, board):
    """The box around an arrow's two ends; only drawn from its ends, so this is
    only what the browser would have sent."""
    points = []
    for end in model.ENDS:
        target = el.get(end + "_id")
        if target is not None:
            other = ((new_by_id.get(target) or board.all().get(target))
                     if isinstance(target, str) else None)
            if other is None or not _has_box(other):
                points = None
                break
            points.append((other["x"] + other["w"] / 2.0, other["y"] + other["h"] / 2.0))
        else:
            p = el.get(end + "_point")
            if not (isinstance(p, list) and len(p) == 2
                    and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in p)):
                points = None
                break
            points.append((p[0], p[1]))
    if not points:
        x, y, w, h = 0, 0, 1, 1
    else:
        (x1, y1), (x2, y2) = points
        x, y = min(x1, x2), min(y1, y2)
        w, h = max(1, abs(x2 - x1)), max(1, abs(y2 - y1))
    el.setdefault("x", x)
    el.setdefault("y", y)
    el.setdefault("w", w)
    el.setdefault("h", h)

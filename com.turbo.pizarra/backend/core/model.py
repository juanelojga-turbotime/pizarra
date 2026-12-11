"""The element format and its checks (whiteboard-backend.md, section 6).

Step 3 knew the sticky; step 4 adds the shapes and the text box; step 5 the
arrow; step 6 the section; step 7 the table. Later steps add their types to TYPES. The
server checks the merged element after every create and set, never only the
fields sent, and refuses unknown fields so a typo is never stored.
"""
import json
import math

from core import limits, zkey
from core.errors import Fail
from core.inputs import is_element_id

TINTS = ("blue", "cyan", "green", "orange", "pink", "purple", "red", "teal", "yellow")
COMMON = ("id", "type", "x", "y", "w", "h", "z", "locked")
SERVER_SET = ("author", "author_name", "author_via", "author_pana")
# Fields stored as columns, not in `data`.
COLUMNS = ("id", "type", "z")
IMMUTABLE = ("id", "type") + SERVER_SET

TYPES = {
    "sticky": ("color", "wide", "text", "show_author"),
    "rect": ("fill", "text"),
    "ellipse": ("fill", "text"),
    "diamond": ("fill", "text"),
    "text": ("text", "size", "fixed_width"),
    "arrow": ("from_id", "to_id", "from_anchor", "to_anchor", "from_point", "to_point",
              "style", "label"),
    "section": ("name", "color"),
    "table": ("row_ids", "col_ids", "col_widths", "cells"),
}
SHAPES = ("rect", "ellipse", "diamond")
TEXT_SIZES = ("small", "medium", "large")
ANCHORS = ("top", "right", "bottom", "left")
ARROW_STYLES = ("straight", "elbow")
ENDS = ("from", "to")
# Optional fields: an element without them is still whole (older tables).
OPTIONAL = {"table": ("font_size", "cell_styles")}
TABLE_FONT_SIZES = (12, 14, 18, 24, 32)    # a table's or a cell's text size
CELL_FILLS = ("ink", "muted") + TINTS        # a cell's background ("none" = no style)
CELL_INKS = ("ink", "paper") + TINTS         # a cell's text colour
CELL_STYLE_KEYS = ("fill", "color", "size")

LINK_PREFIXES = ("http://", "https://", "mailto:")
LISTS = ("bullet", "number")


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _bad(detail):
    return Fail("bad_input", detail)


def bad_type():
    """The refusal of an unknown type, the same from `check` and from what the
    server fills in for a Pana (place.fill)."""
    return _bad("type must be one of: %s." % ", ".join(sorted(TYPES)))


def _number(el, key):
    v = el.get(key)
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        raise _bad("%s must be a number." % key)
    return v


def _bool(el, key):
    if not isinstance(el.get(key), bool):
        raise _bad("%s must be true or false." % key)


def _int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def check_text(text, what="text"):
    """A text object: {"s": string, "marks": [...]}."""
    if not isinstance(text, dict) or set(text) != {"s", "marks"}:
        raise _bad("%s must be {s, marks}." % what)
    s, marks = text["s"], text["marks"]
    if not isinstance(s, str):
        raise _bad("%s.s must be a string." % what)
    # The length and mark offsets count UTF-16 code units, as the browser's
    # strings do, so an emoji counts 2 (whiteboard-backend.md, section 6). Half an
    # emoji (a lone surrogate) is not text and is refused, never stored.
    try:
        units = len(s.encode("utf-16-le")) // 2
    except UnicodeEncodeError:
        raise _bad("%s.s holds half a character." % what) from None
    if units > limits.MAX_TEXT:
        raise Fail("too_large", "%s is longer than %d characters." % (what, limits.MAX_TEXT))
    if not isinstance(marks, list):
        raise _bad("%s.marks must be a list." % what)
    lines = s.count("\n") + 1
    for mark in marks:
        if not isinstance(mark, dict):
            raise _bad("A mark must be an object.")
        keys = set(mark)
        if keys == {"bold"} or keys == {"link", "href"}:
            span = mark.get("bold", mark.get("link"))
            if (not isinstance(span, list) or len(span) != 2 or not all(_int(v) for v in span)
                    or not 0 <= span[0] < span[1] <= units):
                raise _bad("A mark's range is not inside the text.")
            if "href" in mark:
                href = mark["href"]
                if (not isinstance(href, str) or len(href) > limits.MAX_HREF
                        or not href.lower().startswith(LINK_PREFIXES)):
                    raise _bad("A link must start with http://, https:// or mailto:.")
        elif keys == {"line", "list", "level"}:
            if (not _int(mark["line"]) or not 0 <= mark["line"] < lines
                    or mark["list"] not in LISTS or not _int(mark["level"])
                    or not 1 <= mark["level"] <= 3):
                raise _bad("A list mark is not valid.")
        else:
            raise _bad("Unknown mark.")


def check_name(name):
    """A section's name: a plain string of at most MAX_NAME characters, counted
    as board names are, with no half characters and no control characters (so
    no new lines). It may be empty."""
    if not isinstance(name, str):
        raise _bad("name must be a string.")
    try:
        name.encode("utf-8")
    except UnicodeEncodeError:
        raise _bad("name holds half a character.") from None
    if any(ord(c) < 32 or ord(c) == 127 for c in name):
        raise _bad("name has control characters.")
    if len(name) > limits.MAX_NAME:
        raise Fail("too_large", "name is longer than %d characters." % limits.MAX_NAME)


def _check_end(el, end):
    """One end of an arrow: attached to an element (with an anchor, or none and
    the side facing the other end is used), or a free point."""
    eid, anchor, point = el[end + "_id"], el[end + "_anchor"], el[end + "_point"]
    if eid is not None:
        if not is_element_id(eid):
            raise _bad("%s_id is not an element id." % end)
        if eid == el["id"]:
            raise _bad("An arrow cannot attach to itself.")
        if anchor is not None and anchor not in ANCHORS:
            raise _bad("%s_anchor must be top, right, bottom, left or null." % end)
        if point is not None:
            raise _bad("An attached end has no %s_point." % end)
        return
    if anchor is not None:
        raise _bad("A free end has no %s_anchor." % end)
    if (not isinstance(point, list) or len(point) != 2 or any(isinstance(v, bool) for v in point)
            or not all(isinstance(v, (int, float)) and math.isfinite(v) and abs(v) <= limits.MAX_POS
                       for v in point)):
        raise _bad("A free end needs %s_point [x, y] on the board." % end)


def cell_key(row, col):
    return "%s:%s" % (row, col)


def _check_ids(el, key, most, what):
    ids = el[key]
    if not isinstance(ids, list) or not all(is_element_id(v) for v in ids):
        raise _bad("%s must be a list of ids." % key)
    if not ids:
        raise _bad("A table needs at least one %s." % what)
    if len(set(ids)) != len(ids):
        raise _bad("%s holds the same id twice." % key)
    if len(ids) > most:
        raise Fail("too_large", "A table has at most %d %ss." % (most, what))


def _check_table(el):
    """A table: ordered row and column ids, a width per column (a column with
    none takes TABLE_COL_W), and a text per non-empty cell, keyed "row:col"."""
    _check_ids(el, "row_ids", limits.MAX_TABLE_ROWS, "row")
    _check_ids(el, "col_ids", limits.MAX_TABLE_COLS, "column")
    if set(el["row_ids"]) & set(el["col_ids"]):
        raise _bad("A row and a column cannot share an id.")
    widths, cols = el["col_widths"], set(el["col_ids"])
    if not isinstance(widths, dict):
        raise _bad("col_widths must be a map from column id to width.")
    for col, w in widths.items():
        if col not in cols:
            raise _bad("col_widths names a column the table does not have.")
        if (isinstance(w, bool) or not isinstance(w, (int, float)) or not math.isfinite(w)
                or not limits.TABLE_COL_MIN <= w <= limits.MAX_SIZE):
            raise _bad("A column width must be a number from %d to %d."
                       % (limits.TABLE_COL_MIN, limits.MAX_SIZE))
    cells, rows = el["cells"], set(el["row_ids"])
    if not isinstance(cells, dict):
        raise _bad("cells must be a map from \"row:col\" to text.")
    for key, text in cells.items():
        row, _, col = key.partition(":")
        if row not in rows or col not in cols:
            raise _bad("cells names a cell the table does not have.")
        check_text(text, "A cell")
    if "font_size" in el and el["font_size"] not in TABLE_FONT_SIZES:
        raise _bad("font_size must be one of %s." % ", ".join(map(str, TABLE_FONT_SIZES)))
    styles = el.get("cell_styles", {})
    if not isinstance(styles, dict):
        raise _bad("cell_styles must be a map from \"row:col\" to a style.")
    for key, st in styles.items():
        row, _, col = key.partition(":")
        if row not in rows or col not in cols:
            raise _bad("cell_styles names a cell the table does not have.")
        check_cell_style(st)


def check_cell_style(st):
    """A cell's style: {fill?, color?, size?}, at least one of them."""
    if not isinstance(st, dict) or not st or set(st) - set(CELL_STYLE_KEYS):
        raise _bad("A cell style is {fill, color, size}, each optional, at least one.")
    if "fill" in st and st["fill"] not in CELL_FILLS:
        raise _bad("A cell fill must be one of: %s." % ", ".join(CELL_FILLS))
    if "color" in st and st["color"] not in CELL_INKS:
        raise _bad("A cell color must be one of: %s." % ", ".join(CELL_INKS))
    if "size" in st and st["size"] not in TABLE_FONT_SIZES:
        raise _bad("A cell size must be one of %s." % ", ".join(map(str, TABLE_FONT_SIZES)))


def check(el):
    """Checks a whole element (columns, data and server-set fields together)."""
    if not isinstance(el, dict):
        raise _bad("An element must be an object.")
    kind = el.get("type")
    if kind not in TYPES:
        raise bad_type()
    allowed = set(COMMON) | set(SERVER_SET) | set(TYPES[kind]) | set(OPTIONAL.get(kind, ()))
    unknown = sorted(set(el) - allowed)
    if unknown:
        raise _bad("Unknown field: %s." % unknown[0])
    missing = [k for k in COMMON + TYPES[kind] if k not in el]
    if missing:
        raise _bad("Missing field: %s." % missing[0])
    if not is_element_id(el["id"]):
        raise _bad("id is not an element id.")
    for key in ("x", "y"):
        if abs(_number(el, key)) > limits.MAX_POS:
            raise _bad("%s is too far from the centre." % key)
    for key in ("w", "h"):
        v = _number(el, key)
        if not 0 < v <= limits.MAX_SIZE:
            raise _bad("%s must be above 0 and at most %d." % (key, limits.MAX_SIZE))
    if not zkey.valid(el["z"]):
        raise _bad("z is not a z key.")
    _bool(el, "locked")
    if kind == "sticky":
        if el["color"] not in TINTS:
            raise _bad("color must be a tint name.")
        _bool(el, "wide")
        _bool(el, "show_author")
        check_text(el["text"])
    elif kind in SHAPES:
        if el["fill"] != "none" and el["fill"] not in TINTS:
            raise _bad("fill must be a tint name or none.")
        check_text(el["text"])
    elif kind == "text":
        if el["size"] not in TEXT_SIZES:
            raise _bad("size must be small, medium or large.")
        _bool(el, "fixed_width")
        check_text(el["text"])
    elif kind == "arrow":
        for end in ENDS:
            _check_end(el, end)
        if el["from_id"] is not None and el["from_id"] == el["to_id"]:
            raise _bad("An arrow's two ends cannot attach to the same element.")
        if el["style"] not in ARROW_STYLES:
            raise _bad("style must be straight or elbow.")
        check_text(el["label"], "label")
    elif kind == "section":
        if el["color"] not in TINTS:
            raise _bad("color must be a tint name.")
        check_name(el["name"])
    elif kind == "table":
        _check_table(el)
    if len(encode(el).encode("utf-8")) > limits.MAX_ELEMENT_BYTES:
        what = "The table" if kind == "table" else "The element"
        raise Fail("too_large", "%s would be larger than %d bytes, too big for one call."
                   % (what, limits.MAX_ELEMENT_BYTES))


def split(el):
    """(type, z, data JSON) for storage."""
    data = {k: v for k, v in el.items() if k not in COLUMNS}
    return el["type"], el["z"], encode(data)


def join(id_, type_, z, data):
    el = json.loads(data)
    el.update({"id": id_, "type": type_, "z": z})
    return el


def element_out(id_, type_, data, z, version, updated_by, via, deleted=0):
    """An element as pull, sync and get_board send it."""
    el = json.loads(data)
    el.update({"id": id_, "type": type_, "z": z, "version": version,
               "updated_by": updated_by, "via": via, "deleted": bool(deleted)})
    return el

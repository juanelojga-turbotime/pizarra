"""Applying one change of a sync call (whiteboard-backend.md, sections 7 and 8).

Each change is checked against the rules and applied on its own: a refused
change does not stop the others. Every kind of change is safe to repeat; a
change that leaves the element as it was writes nothing.
"""
from core import clock, limits, model
from core.errors import Fail
from core.inputs import is_element_id

ROW = ("SELECT type, z, data, deleted FROM elements WHERE board_id = ? AND id = ?")


class Board(object):
    """What the apply loop needs about the board and the caller."""

    def __init__(self, conn, board_id, version, caller_id, author_name, holders, pana_name=""):
        self.conn = conn
        self.id = board_id
        self.new_version = version + 1
        self.caller_id = caller_id
        self.author_name = author_name
        self.pana_name = pana_name    # the caller's Pana's own name, "" if unknown
        self.holders = holders        # {element id: caller id} of fresh holds
        self.changed = []             # ids written by this call, in order
        self.deleted = {}             # id -> via, of the elements this call deleted
        self.count_delta = 0
        self.created = []             # ids this call created or brought back, in order


def _load(board, eid):
    if not is_element_id(eid):
        raise Fail("bad_input", "id is not an element id.")
    row = board.conn.execute(ROW, (board.id, eid)).fetchone()
    if row is None:
        return None, False
    return model.join(eid, row[0], row[1], row[2]), bool(row[3])


def _write(board, el, deleted, via, insert):
    type_, z, data = model.split(el)
    now = int(clock.now())
    if insert:
        board.conn.execute(
            "INSERT INTO elements (board_id, id, type, data, z, version, updated_by, via, "
            "updated_at, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (board.id, el["id"], type_, data, z, board.new_version, board.caller_id, via, now,
             int(deleted)))
    else:
        board.conn.execute(
            "UPDATE elements SET type = ?, data = ?, z = ?, version = ?, updated_by = ?, "
            "via = ?, updated_at = ?, deleted = ? WHERE board_id = ? AND id = ?",
            (type_, data, z, board.new_version, board.caller_id, via, now, int(deleted),
             board.id, el["id"]))
    board.changed.append(el["id"])


def _held(board, eid):
    who = board.holders.get(eid)
    return who is not None and who != board.caller_id


def _client_fields(el):
    return {k: v for k, v in el.items() if k not in model.SERVER_SET}


def apply(board, change):
    """Applies one change. Answers None, or the error code it was refused with."""
    fail = apply_fail(board, change)
    return fail.code if fail else None


def apply_fail(board, change):
    """Applies one change. Answers None, or the Fail it was refused with."""
    try:
        _apply(board, change)
    except Fail as fail:
        return fail
    return None


def _apply(board, change):
    if not isinstance(change, dict):
        raise Fail("bad_input", "A change must be an object.")
    op = change.get("op")
    via = change.get("via", "")
    if via not in ("", "pana"):
        raise Fail("bad_input", "via must be \"pana\" or empty.")
    if op == "create":
        _create(board, change, via)
    elif op == "set":
        _set(board, change, via)
    elif op == "delete":
        _delete(board, change, via)
    elif op == "table":
        _table(board, change, via)
    else:
        raise Fail("bad_input", "op must be create, set, delete or table.")


def _create(board, change, via):
    el = change.get("el")
    if not isinstance(el, dict):
        raise Fail("bad_input", "create needs el.")
    el = _client_fields(el)
    stored, deleted = _load(board, el.get("id"))
    if stored is not None and not deleted:
        # A retry: the type and every field sent are as stored. A Pana's retry
        # may leave out what the server filled in the first time (core/place.py).
        # It changes nothing, but answers the id in `created` as the first send
        # did, so a Pana whose first answer was lost can still undo it.
        if (el.get("type") == stored.get("type")
                and all(k in stored and stored[k] == v for k, v in el.items())):
            if el["id"] not in board.created:
                board.created.append(el["id"])
            return
        raise Fail("bad_input", "This id is already used.")
    if stored is not None:
        # Bringing a tombstone back (undo of a delete) keeps who made it.
        for key in model.SERVER_SET:
            el[key] = stored.get(key, "")
    else:
        el.update({"author": board.caller_id, "author_name": board.author_name,
                   "author_via": via,
                   "author_pana": board.pana_name if via == "pana" else ""})
    model.check(el)
    _check_targets(board, el, None)
    _write(board, el, False, via, insert=stored is None)
    board.count_delta += 1
    board.created.append(el["id"])


def _set(board, change, via):
    eid, fields = change.get("id"), change.get("fields")
    if not isinstance(fields, dict) or not fields:
        raise Fail("bad_input", "set needs fields.")
    stored, deleted = _load(board, eid)
    if stored is None or deleted:
        raise Fail("not_found", "There is no such element.")
    if stored.get("locked") and fields != {"locked": False}:
        raise Fail("locked", "This element is locked.")
    if _held(board, eid):
        raise Fail("held", "Someone else has this element selected.")
    fixed = [k for k in fields if k in model.IMMUTABLE]
    if fixed:
        raise Fail("bad_input", "%s cannot be changed." % fixed[0])
    merged = dict(stored)
    merged.update(fields)
    if stored["type"] == "table" and "cells" in fields:
        merged["cells"] = merge_cells(stored, fields["cells"], merged)
    if stored["type"] == "table" and "cell_styles" in fields:
        merged["cell_styles"] = merge_cell_styles(stored, fields["cell_styles"], merged)
        if not merged["cell_styles"]:
            del merged["cell_styles"]
    if stored["type"] == "table" and fields.get("font_size", 0) is None:
        del merged["font_size"]  # null goes back to the default size
    if merged == stored:
        return  # a retry
    model.check(merged)
    _check_targets(board, merged, stored)
    _write(board, merged, False, via, insert=False)


def merge_cell_styles(stored, given, merged):
    """`cell_styles` in a set is merged per cell, and per key inside a cell:
    {"fill": "ink"} keeps the cell's color and size. A key set to null, or the
    whole cell set to null, clears it. A cell of a gone row or column is dropped."""
    if not isinstance(given, dict):
        raise Fail("bad_input", "cell_styles must be a map from \"row:col\" to a style.")
    rows, cols = merged.get("row_ids"), merged.get("col_ids")
    out = {k: dict(v) for k, v in (stored.get("cell_styles") or {}).items()}
    for key, st in given.items():
        row, _, col = key.partition(":")
        if isinstance(rows, list) and isinstance(cols, list) and (row not in rows or col not in cols):
            continue
        if st is None:
            out.pop(key, None)
            continue
        if not isinstance(st, dict):
            raise Fail("bad_input", "A cell style is {fill, color, size}, each optional.")
        cur = out.get(key, {})
        for k, v in st.items():
            if v is None or (k == "fill" and v == "none"):
                cur.pop(k, None)
            else:
                cur[k] = v
        if cur:
            out[key] = cur
        else:
            out.pop(key, None)
    return out


def merge_cells(stored, given, merged):
    """`cells` in a set is merged per cell: each key replaces that cell, and a
    cell set to null or to empty text is cleared. A cell of a row or column
    that is gone (someone deleted it first) is dropped: the delete wins."""
    if not isinstance(given, dict):
        raise Fail("bad_input", "cells must be a map from \"row:col\" to text.")
    rows, cols = merged.get("row_ids"), merged.get("col_ids")
    out = dict(stored.get("cells") or {})
    for key, text in given.items():
        row, _, col = key.partition(":")
        if isinstance(rows, list) and isinstance(cols, list) and (row not in rows or col not in cols):
            continue
        if text is None or (isinstance(text, dict) and text.get("s") == "" and not text.get("marks")):
            out.pop(key, None)
        else:
            out[key] = text
    return out


ACTIONS = {"insert_row": ("row_ids", "insert"), "insert_col": ("col_ids", "insert"),
           "delete_row": ("row_ids", "delete"), "delete_col": ("col_ids", "delete"),
           "move_row": ("row_ids", "move"), "move_col": ("col_ids", "move")}


def table_action(el, action, target, after):
    """A table with one row or column inserted, deleted or moved (section 7,
    `table`). Every action is safe to repeat; an `after` that is gone puts the
    row or column at the end."""
    key, kind = ACTIONS[action]
    ids = list(el[key])
    out = dict(el)
    if kind == "insert":
        if target in el["row_ids"] or target in el["col_ids"]:
            return out  # a retry
        ids.insert(ids.index(after) + 1 if after in ids else (0 if after is None else len(ids)), target)
    elif kind == "delete":
        if target not in ids:
            return out  # a retry
        if len(ids) == 1:
            raise Fail("bad_input", "A table needs at least one row and one column.")
        ids.remove(target)
        side = 0 if key == "row_ids" else 1
        out["cells"] = {k: v for k, v in el["cells"].items() if k.split(":")[side] != target}
        if el.get("cell_styles"):
            out["cell_styles"] = {k: v for k, v in el["cell_styles"].items() if k.split(":")[side] != target}
        if key == "col_ids":
            out["col_widths"] = {k: v for k, v in el["col_widths"].items() if k != target}
    else:
        if target not in ids or target == after:
            return out
        ids.remove(target)
        ids.insert(ids.index(after) + 1 if after in ids else (0 if after is None else len(ids)), target)
    out[key] = ids
    return out


def _table(board, change, via):
    eid, action = change.get("id"), change.get("action")
    target, after = change.get("target"), change.get("after")
    if action not in ACTIONS:
        raise Fail("bad_input", "action must be one of: %s." % ", ".join(sorted(ACTIONS)))
    if not is_element_id(target):
        raise Fail("bad_input", "target is not an id.")
    if after is not None and not is_element_id(after):
        raise Fail("bad_input", "after must be an id or null.")
    stored, deleted = _load(board, eid)
    if stored is None or deleted:
        raise Fail("not_found", "There is no such element.")
    if stored["type"] != "table":
        raise Fail("bad_input", "This element is not a table.")
    if stored.get("locked"):
        raise Fail("locked", "This element is locked.")
    if _held(board, eid):
        raise Fail("held", "Someone else has this element selected.")
    merged = table_action(stored, action, target, after)
    if merged == stored:
        return  # a retry
    model.check(merged)
    _write(board, merged, False, via, insert=False)


def _delete(board, change, via):
    eid = change.get("id")
    stored, deleted = _load(board, eid)
    if stored is None:
        raise Fail("not_found", "There is no such element.")
    if deleted:
        return  # a retry
    if stored.get("locked"):
        raise Fail("locked", "This element is locked.")
    if _held(board, eid):
        raise Fail("held", "Someone else has this element selected.")
    _write(board, stored, True, via, insert=False)
    board.deleted[eid] = via
    board.count_delta -= 1


def _check_targets(board, el, stored):
    """An arrow's attached ends name live elements of this board that are not
    arrows. An end being attached or moved to another element must not go to
    a locked one; an end that stays where it was is not checked again."""
    if el["type"] != "arrow":
        return
    for end in model.ENDS:
        target = el[end + "_id"]
        if target is None:
            continue
        found, deleted = _load(board, target)
        if found is None or deleted or found["type"] == "arrow":
            raise Fail("bad_input", "An arrow end must attach to a live element that is not an arrow.")
        if found.get("locked") and (stored is None or stored.get(end + "_id") != target):
            raise Fail("locked", "An arrow cannot attach to a locked element.")


def anchor_point(el, anchor, toward):
    """Where an arrow end on element `el` sits: the middle of side `anchor`, or
    without one, of the side facing the point `toward` (gui/canvas/route.js)."""
    x, y, w, h = el["x"], el["y"], el["w"], el["h"]
    cx, cy = x + w / 2, y + h / 2
    if anchor is None:
        dx, dy = toward[0] - cx, toward[1] - cy
        if abs(dx) * h >= abs(dy) * w:
            anchor = "right" if dx >= 0 else "left"
        else:
            anchor = "bottom" if dy >= 0 else "top"
    return {"top": [cx, y], "right": [x + w, cy], "bottom": [cx, y + h], "left": [x, cy]}[anchor]


def _centre(el):
    return [el["x"] + el["w"] / 2, el["y"] + el["h"] / 2]


def free_ends(board):
    """Step 6 of a sync call: every live arrow still attached to an element this
    call deleted gets that end turned into a free point at the anchor's last
    position, so no arrow points at a tombstone. The browser normally sends
    these changes itself; this covers whatever it left attached, and Panas.
    The arrow is written with the `via` of the delete that freed it."""
    if not board.deleted:
        return
    gone = board.deleted
    rows = board.conn.execute(
        "SELECT id, type, z, data FROM elements WHERE board_id = ? AND type = 'arrow' "
        "AND deleted = 0", (board.id,)).fetchall()
    for id_, type_, z, data in rows:
        arrow = model.join(id_, type_, z, data)
        if arrow["from_id"] not in gone and arrow["to_id"] not in gone:
            continue
        via = ""
        for end, other in (("from", "to"), ("to", "from")):
            target = arrow[end + "_id"]
            if target not in gone:
                continue
            via = via or gone[target]
            el, _ = _load(board, target)
            other_id = arrow[other + "_id"]
            if other_id is None:
                toward = arrow[other + "_point"]
            else:
                other_el, _ = _load(board, other_id)
                toward = _centre(other_el) if other_el else _centre(el)
            # Kept on the board, so the arrow can still be changed later.
            point = [max(-limits.MAX_POS, min(limits.MAX_POS, v))
                     for v in anchor_point(el, arrow[end + "_anchor"], toward)]
            arrow.update({end + "_id": None, end + "_anchor": None, end + "_point": point})
        _write(board, arrow, False, via, insert=False)


def change_id(change):
    """The id a refusal names."""
    if isinstance(change, dict):
        if change.get("op") == "create" and isinstance(change.get("el"), dict):
            return change["el"].get("id")
        return change.get("id")
    return None

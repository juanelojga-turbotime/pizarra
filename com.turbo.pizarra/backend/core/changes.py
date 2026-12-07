"""Applying one change of a sync call (pizarra-backend.md, sections 7 and 8).

Each change is checked against the rules and applied on its own: a refused
change does not stop the others. Every kind of change is safe to repeat; a
change that leaves the element as it was writes nothing.
"""
from core import clock, model
from core.errors import Fail
from core.inputs import is_element_id

ROW = ("SELECT type, z, data, deleted FROM elements WHERE board_id = ? AND id = ?")


class Board(object):
    """What the apply loop needs about the board and the caller."""

    def __init__(self, conn, board_id, version, caller_id, author_name, holders):
        self.conn = conn
        self.id = board_id
        self.new_version = version + 1
        self.caller_id = caller_id
        self.author_name = author_name
        self.holders = holders        # {element id: caller id} of fresh holds
        self.changed = []             # ids written by this call, in order
        self.count_delta = 0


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
    try:
        _apply(board, change)
    except Fail as fail:
        return fail.code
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
    else:
        raise Fail("bad_input", "op must be create, set or delete.")


def _create(board, change, via):
    el = change.get("el")
    if not isinstance(el, dict):
        raise Fail("bad_input", "create needs el.")
    el = _client_fields(el)
    stored, deleted = _load(board, el.get("id"))
    if stored is not None and not deleted:
        if _client_fields(stored) == el:
            return  # a retry
        raise Fail("bad_input", "This id is already used.")
    if stored is not None:
        # Bringing a tombstone back (undo of a delete) keeps who made it.
        for key in model.SERVER_SET:
            el[key] = stored.get(key, "")
    else:
        el.update({"author": board.caller_id, "author_name": board.author_name,
                   "author_via": via})
    model.check(el)
    _write(board, el, False, via, insert=stored is None)
    board.count_delta += 1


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
    board.count_delta -= 1


def change_id(change):
    """The id a refusal names."""
    if isinstance(change, dict):
        if change.get("op") == "create" and isinstance(change.get("el"), dict):
            return change["el"].get("id")
        return change.get("id")
    return None

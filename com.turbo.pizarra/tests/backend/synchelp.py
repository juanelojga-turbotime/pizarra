"""Helpers for the pull and sync tests: stickies, changes and calls."""
import itertools
import json

from test_rules import BoardCase

_n = itertools.count(1)


def sid(n=None):
    """A valid element id (20 characters)."""
    return "st%018d" % (next(_n) if n is None else n)


def sticky(id_=None, **fields):
    el = {"id": id_ or sid(), "type": "sticky", "x": 0, "y": 0, "w": 200, "h": 200,
          "z": "a0", "locked": False, "color": "yellow", "wide": False,
          "text": {"s": "Idea", "marks": []}, "show_author": True}
    el.update(fields)
    return el


def shape(id_=None, type_="rect", **fields):
    el = {"id": id_ or sid(), "type": type_, "x": 0, "y": 0, "w": 200, "h": 200,
          "z": "a0", "locked": False, "fill": "blue", "text": {"s": "Step", "marks": []}}
    el.update(fields)
    return el


def textbox(id_=None, **fields):
    el = {"id": id_ or sid(), "type": "text", "x": 0, "y": 0, "w": 120, "h": 34,
          "z": "a0", "locked": False, "text": {"s": "Title", "marks": []},
          "size": "medium", "fixed_width": False}
    el.update(fields)
    return el


def arrow(id_=None, **fields):
    """A free arrow from (0, 0) to (100, 0) unless fields say otherwise."""
    el = {"id": id_ or sid(), "type": "arrow", "x": 0, "y": 0, "w": 100, "h": 1,
          "z": "a0", "locked": False, "from_id": None, "to_id": None,
          "from_anchor": None, "to_anchor": None, "from_point": [0, 0], "to_point": [100, 0],
          "style": "straight", "label": {"s": "", "marks": []}}
    el.update(fields)
    return el


def create(el):
    return {"op": "create", "el": el}


def set_(id_, **fields):
    return {"op": "set", "id": id_, "fields": fields}


def delete(id_):
    return {"op": "delete", "id": id_}


class SyncCase(BoardCase):
    def sync(self, changes, since=0, who=None, presence="", board=None, raw=None):
        payload = {"board_id": board or self.board, "since_version": since,
                   "changes": raw if raw is not None else json.dumps(changes, ensure_ascii=False),
                   "presence": presence if isinstance(presence, str) else json.dumps(presence)}
        r = self.call("sync", "event", payload=payload, **(who or {}))
        if isinstance(r.get("refused"), list):
            # Each refusal carries an English `detail` for Panas (step 11). Most
            # tests compare ids and codes only, so it is kept apart for them.
            r["details"] = [e.pop("detail", None) for e in r["refused"]]
        return r

    def pull(self, since=0, who=None, presence="", board=None):
        return self.call("pull", params={
            "board_id": board or self.board, "since_version": str(since),
            "presence": presence if isinstance(presence, str) else json.dumps(presence)},
            **(who or {}))

    def version(self):
        with self.db() as conn:
            return conn.execute("SELECT version, element_count FROM boards WHERE id = ?",
                                (self.board,)).fetchone()

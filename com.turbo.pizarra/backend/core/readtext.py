"""`read_board_text`: the board as plain text, for a Pana that reads or
summarises it (whiteboard-backend.md, section 10, "read_board_text").

Each section by name, with the elements whose centre is inside its frame, top
to bottom then left to right; then the elements in no section; then the
arrows. Every line carries the element's id in brackets, so a Pana can act on
it. Votes: a running round adds one line with its prompt (and the minutes left
when it has a time limit) and nothing else; an
ended round adds "(votes: n)" to each line that got votes and a last line with
the top ones. Who voted is never in it.
"""
from core import limits, model

TYPE_WORD = {"sticky": "sticky", "rect": "rectangle", "ellipse": "ellipse",
             "diamond": "diamond", "text": "text", "table": "table"}


def _one_line(s):
    return " / ".join(part.strip() for part in s.split("\n") if part.strip())


def _text(el, key="text"):
    t = el.get(key)
    return _one_line(t["s"]) if isinstance(t, dict) and isinstance(t.get("s"), str) else ""


def _short(el):
    """How an arrow names the element at one of its ends."""
    if el is None:
        return "(nothing)"
    if el["type"] == "section":
        return "section \"%s\"" % (el.get("name") or "Section")
    s = _text(el) if el["type"] != "table" else "table"
    if len(s) > 60:
        s = s[:57] + "..."
    return "\"%s\"" % s if s else TYPE_WORD.get(el["type"], el["type"])


def _author(el):
    name = el.get("author_name") or ""
    if el.get("author_via") == "pana" and el.get("author_pana"):
        return el["author_pana"]
    if not name:
        return ""
    return "%s's Pana" % name if el.get("author_via") == "pana" else name


def _flags(el, totals):
    out = ""
    if el.get("locked"):
        out += " (locked)"
    n = totals.get(el["id"])
    if n:
        out += " (votes: %d)" % n
    return out


def element_lines(el, totals, by_id):
    """The lines of one element, without the section header."""
    kind = el["type"]
    head = "- [%s] " % el["id"]
    if kind == "sticky":
        who = _author(el)
        line = head + "sticky: %s" % _text(el)
        if who:
            line += " (%s)" % who
        return [line + _flags(el, totals)]
    if kind == "table":
        lines = [head + "table, %d rows by %d columns%s%s:" % (
            len(el["row_ids"]), len(el["col_ids"]),
            ", text size %d" % el["font_size"] if el.get("font_size") else "", _flags(el, totals))]
        for r in el["row_ids"]:
            cells = []
            for c in el["col_ids"]:
                cell = el["cells"].get(model.cell_key(r, c))
                cells.append(_one_line(cell["s"]) if cell else "")
            line = "  | " + " | ".join(cells) + " |"
            looks = {tuple(sorted((el.get("cell_styles") or {}).get(model.cell_key(r, c), {}).items()))
                     for c in el["col_ids"]}
            if len(looks) == 1 and looks != {()}:
                line += " (style: %s)" % ", ".join("%s %s" % kv for kv in next(iter(looks)))
            lines.append(line)
        return lines
    if kind == "arrow":
        ends = []
        for end in model.ENDS:
            target = el.get(end + "_id")
            ends.append(_short(by_id.get(target)) if target else "(free end)")
        line = head + "arrow: %s → %s" % (ends[0], ends[1])
        label = _text(el, "label")
        if label:
            line += " (label: %s)" % label
        return [line + _flags(el, totals)]
    return [head + "%s: %s%s" % (TYPE_WORD.get(kind, kind), _text(el), _flags(el, totals))]


def _centre(el):
    return el["x"] + el["w"] / 2.0, el["y"] + el["h"] / 2.0


def _inside(el, sec):
    cx, cy = _centre(el)
    return sec["x"] <= cx <= sec["x"] + sec["w"] and sec["y"] <= cy <= sec["y"] + sec["h"]


def _reading_order(els):
    return sorted(els, key=lambda e: (e["y"], e["x"], e["id"]))


def top_ones(totals):
    """The elements among the three highest totals, ties included, as the GUI
    highlights them (whiteboard-frontend.md, section 10, "Voting mode")."""
    best = sorted(set(n for n in totals.values() if n > 0), reverse=True)[:3]
    return [eid for eid, n in sorted(totals.items(), key=lambda kv: (-kv[1], kv[0])) if n in best]


def board_text(name, elements, vote):
    """(text, truncated) for the live elements of a board and its `vote` object."""
    by_id = {el["id"]: el for el in elements}
    totals = (vote or {}).get("totals") or {}
    sections = _reading_order([el for el in elements if el["type"] == "section"])
    arrows = [el for el in elements if el["type"] == "arrow"]
    rest = [el for el in elements if el["type"] not in ("section", "arrow")]
    groups = {sec["id"]: [] for sec in sections}
    loose = []
    for el in rest:
        # A centre inside several sections counts for the smallest of them.
        homes = [sec for sec in sections if _inside(el, sec)]
        if homes:
            home = min(homes, key=lambda s: (s["w"] * s["h"], s["id"]))
            groups[home["id"]].append(el)
        else:
            loose.append(el)
    lines = ["Board: %s" % name]
    if vote and not vote.get("ended"):
        line = ("A vote is running: \"%s\". Its results show when it ends." % vote["prompt"] if vote["prompt"]
                else "A vote is running. Its results show when it ends.")
        if vote.get("ends_in") is not None:
            line += " It ends by itself in about %d min." % max(1, (vote["ends_in"] + 59) // 60)
        lines.append(line)
    elif vote:
        lines.append("Results of the vote \"%s\" (ended):" % vote["prompt"] if vote["prompt"]
                     else "Results of the vote (ended):")
    if not elements:
        lines.append("The board is empty.")
    for sec in sections:
        lines.append("")
        lines.append("## Section \"%s\" [%s]%s" % (sec.get("name") or "Section", sec["id"],
                                                  " (locked)" if sec.get("locked") else ""))
        inside = groups[sec["id"]]
        if not inside:
            lines.append("(empty)")
        for el in _reading_order(inside):
            lines.extend(element_lines(el, totals, by_id))
    if loose:
        lines.append("")
        lines.append("## Not in a section" if sections else "## Elements")
        for el in _reading_order(loose):
            lines.extend(element_lines(el, totals, by_id))
    if arrows:
        lines.append("")
        lines.append("## Arrows")
        for el in _reading_order(arrows):
            lines.extend(element_lines(el, totals, by_id))
    if vote and vote.get("ended"):
        live = {k: v for k, v in totals.items() if k in by_id}
        top = top_ones(live)
        lines.append("")
        if top:
            lines.append("Top: " + "; ".join(
                "[%s] %s (votes: %d)" % (eid, _short(by_id[eid]), live[eid]) for eid in top))
        else:
            lines.append("Top: nothing got votes.")
    out, size = [], 0
    budget = limits.MAX_REPLY_BYTES - 10000
    for line in lines:
        size += len(line.encode("utf-8")) + 1
        if size > budget:
            return "\n".join(out), True
        out.append(line)
    return "\n".join(out), False


def bounds(elements):
    """The box around the board's content, arrows left out, or None on an empty
    board. A Pana puts a recipe to the right of it (SKILL.md, "Recipes")."""
    boxes = [el for el in elements if el["type"] != "arrow"]
    if not boxes:
        return None
    x = min(el["x"] for el in boxes)
    y = min(el["y"] for el in boxes)
    return {"x": x, "y": y, "w": max(el["x"] + el["w"] for el in boxes) - x,
            "h": max(el["y"] + el["h"] for el in boxes) - y}

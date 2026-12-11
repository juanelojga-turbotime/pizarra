"""Presence files and the selection lock (whiteboard-backend.md, section 9).

One JSON file per person per board, written only by that person's own calls,
through a temporary file and a rename, so no lock is needed and the database
is never touched. Every pull and sync writes the caller's file and reads the
others'. A person holds an element while their file lists it and was written
less than HOLD_SECONDS ago; of two holders, the earlier hold wins.
"""
import json
import os

from core import clock, db, limits
from core.errors import Fail
from core.inputs import loads

MAX_PANA_NAME = 40

SAFE = frozenset("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-")


def file_name(caller_id):
    """The caller id if it is safe as a file name, else the caller id in hex."""
    if caller_id and all(c in SAFE for c in caller_id):
        return caller_id + ".json"
    return caller_id.encode("utf-8").hex() + ".json"


def board_folder(board_id):
    return os.path.join(db.data_dir(), "presence", board_id)


def remove(board_id, caller_id):
    """Drop one person's presence file on a board, if there is one."""
    if not caller_id:
        return
    try:
        os.remove(os.path.join(board_folder(board_id), file_name(caller_id)))
    except FileNotFoundError:
        pass


# Ten people colours, far apart in hue and dark enough for white text
# (gui/colors.js holds the same list with the hex values).
PALETTE = ("indigo", "red", "green", "orange", "purple", "teal", "magenta",
           "blue", "olive", "cyan")


def _fnv(text):
    h = 2166136261
    for b in text.encode("utf-8"):
        h = ((h ^ b) * 16777619) & 0xFFFFFFFF
    return h


def color_key(caller_id, email=None):
    """What a person's colour hashes: their email, lowercased, else the caller id."""
    return (email or "").strip().lower() or caller_id


def color_of(key):
    """A person's own colour, the same on every board: FNV-1a of the key."""
    return PALETTE[_fnv(key) % len(PALETTE)]


def free_color(key, used):
    """The key's own colour, or the next one not in used. Past ten people,
    colours repeat."""
    i = PALETTE.index(color_of(key))
    if len(set(used) & set(PALETTE)) < len(PALETTE):
        while PALETTE[i] in used:
            i = (i + 1) % len(PALETTE)
    return PALETTE[i]


def assign_colors(files):
    """Gives each file on a board its colour. A file keeps the colour write()
    gave it when the person joined, so nobody changes colour while they stay.
    A file without one (an older release's) gets one in join order (then
    caller id): a person whose colour is taken shifts to the next free one."""
    ordered = sorted(files, key=lambda d: (d.get("joined", d.get("seen", 0)), d.get("caller", "")))
    used = set()
    shift = []
    for data in ordered:
        if data.get("sticky") and data.get("color") in PALETTE and data["color"] not in used:
            used.add(data["color"])
        else:
            # No colour yet, or two who joined at once kept the same one: the
            # later joiner shifts, the same way for everyone viewing the board.
            shift.append(data)
    for data in shift:
        data["color"] = free_color(data.get("key") or data.get("caller", ""), used)
        data["shifted"] = True
        used.add(data["color"])
    return files


def keep_shifted_color(board_id, caller_id, files):
    """After read_all: when the caller's colour was shifted (they kept the same
    colour as someone who joined at once), store the new one in the caller's
    own file, so it stays theirs when the other person leaves. Only the
    caller's file is written, by the caller's own call."""
    for data in files:
        if data.get("caller") != caller_id or not data.get("shifted"):
            continue
        path = os.path.join(board_folder(board_id), file_name(caller_id))
        old = _read_file(path)
        if not old:
            return
        old.update({"color": data["color"], "sticky": True})
        tmp = "%s.%d.tmp" % (path, os.getpid())
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(old, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(tmp, path)
        return


def parse(raw):
    """The `presence` input: "" (no change, but I am here) or
    {"holding": [ids], "via": "pana"|"", "note": "...", "name": "..."}. Answers
    None or a dict. name is a Pana's own display name, read only with via pana."""
    if raw is None or raw == "":
        return None
    if isinstance(raw, str):
        try:
            raw = loads(raw)
        except ValueError:
            raise Fail("bad_input", "presence is not JSON.")
    if not isinstance(raw, dict):
        raise Fail("bad_input", "presence must be an object.")
    holding = raw.get("holding", [])
    via = raw.get("via", "")
    note = raw.get("note", "")
    if not isinstance(holding, list) or not all(isinstance(i, str) for i in holding):
        raise Fail("bad_input", "presence.holding must be a list of ids.")
    if len(holding) > limits.MAX_HOLDING:
        raise Fail("bad_input", "presence.holding has more than %d ids." % limits.MAX_HOLDING)
    if via not in ("pana", ""):
        raise Fail("bad_input", "presence.via must be \"pana\" or empty.")
    if not isinstance(note, str):
        raise Fail("bad_input", "presence.note must be a string.")
    name = raw.get("name", "")
    if not isinstance(name, str):
        raise Fail("bad_input", "presence.name must be a string.")
    name = " ".join(name.split())[:MAX_PANA_NAME] if via == "pana" else ""
    phone = raw.get("phone", False)
    if not isinstance(phone, bool):
        raise Fail("bad_input", "presence.phone must be true or false.")
    return {"holding": holding, "via": via, "note": note.strip()[:limits.MAX_NOTE],
            "name": name, "phone": phone}


def _read_file(path):
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def write(board_id, caller_id, name, given, can_hold=True, holding_override=None,
          pana_name="", email=None):
    """Writes the caller's file and answers what was written.

    given is parse()'s answer. None keeps the old holding and note and only
    marks the person as seen. A viewer (can_hold False) holds nothing.
    holding_override sets the holding to exactly these ids (a Pana's call).
    pana_name is the name of the caller's Pana as this box knows it (the
    host's own); it wins over a name a call gave. Without it, a name a Pana
    gave is kept across the person's own screen's calls.
    """
    now = clock.now()
    folder = board_folder(board_id)
    path = os.path.join(folder, file_name(caller_id))
    old = _read_file(path) or {}
    old_holding = old.get("holding") if isinstance(old.get("holding"), dict) else {}
    seen = old.get("seen")
    if not isinstance(seen, (int, float)) or now - seen >= limits.HOLD_SECONDS:
        # The holds lapsed: someone else may hold these since. Held again, they
        # count from now, never from before the gap.
        old_holding = {}
    if holding_override is not None:
        ids = holding_override
    elif given is None:
        ids = list(old_holding)
    else:
        ids = given["holding"]
    holding = {}
    if can_hold:
        for i in ids:
            t = old_holding.get(i)
            holding[i] = t if isinstance(t, (int, float)) else now
    via = old.get("via", "") if given is None else given["via"]
    note, note_at = old.get("note", ""), old.get("note_at", 0)
    if given is not None and given["note"]:
        note, note_at = given["note"], now
    if not isinstance(note_at, (int, float)) or now - note_at >= limits.NOTE_SECONDS:
        note, note_at = "", 0
    pname = old.get("pana_name", "") if isinstance(old.get("pana_name"), str) else ""
    if pana_name:
        # The box knows this Pana's own name (the host's YOU.md): it wins over
        # any name a call gave, so a generic "Pana" never sticks.
        pname = pana_name
    elif given is not None and given.get("name"):
        pname = given["name"]
    elif not pname:
        pname = pana_name or ""
    joined = old.get("joined")
    key = color_key(caller_id, email)
    color = old.get("color")
    if not isinstance(seen, (int, float)) or now - seen >= limits.PRESENCE_SECONDS \
            or not isinstance(joined, (int, float)) or old.get("key") != key \
            or not old.get("sticky") or color not in PALETTE:
        # A new visit: the person's own colour, or the next one nobody here has.
        # It stays theirs until they leave, whoever comes or goes meanwhile.
        joined = now
        color = free_color(key, {d.get("color") for d in read_all(board_id)
                                 if d.get("caller") != caller_id})
    phone = bool(old.get("phone")) if given is None else given.get("phone", False)
    data = {"caller": caller_id, "name": name or "", "pana_name": pname, "color": color,
            "sticky": True, "key": key, "joined": joined, "phone": phone,
            "holding": holding, "via": via, "note": note, "note_at": note_at, "seen": now}
    os.makedirs(folder, exist_ok=True)
    tmp = "%s.%d.tmp" % (path, os.getpid())
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)
    return data


def read_all(board_id):
    """Every file seen in the last PRESENCE_SECONDS, the caller's own included."""
    now = clock.now()
    folder = board_folder(board_id)
    try:
        names = os.listdir(folder)
    except FileNotFoundError:
        return []
    out = []
    for name in sorted(names):
        if not name.endswith(".json"):
            continue
        data = _read_file(os.path.join(folder, name))
        if not data or not isinstance(data.get("seen"), (int, float)):
            continue
        if now - data["seen"] >= limits.PRESENCE_SECONDS:
            continue
        if not isinstance(data.get("holding"), dict):
            data["holding"] = {}
        out.append(data)
    return assign_colors(out)


def read_mine(board_id, caller_id):
    """read_all for a reply to the caller: also keeps a shifted colour of theirs."""
    files = read_all(board_id)
    keep_shifted_color(board_id, caller_id, files)
    return files


def holders(files):
    """{element id: caller id} of everyone's fresh holds. Of two holders, the
    earlier first-held time wins; on a tie, the lower caller id."""
    now = clock.now()
    best = {}
    for data in files:
        if now - data["seen"] >= limits.HOLD_SECONDS:
            continue
        who = data.get("caller", "")
        for eid, since in data["holding"].items():
            if not isinstance(since, (int, float)):
                continue
            key = (since, who)
            if eid not in best or key < best[eid]:
                best[eid] = key
    return {eid: key[1] for eid, key in best.items()}


def out(files, caller_id):
    """What a reply carries: everyone else, with holding as {id: first-held time}.
    A hold older than HOLD_SECONDS is no longer fresh and is left out."""
    now = clock.now()
    people = []
    for data in files:
        if data.get("caller") == caller_id:
            continue
        fresh = now - data["seen"] < limits.HOLD_SECONDS
        note_at = data.get("note_at", 0)
        note = data.get("note", "") if isinstance(note_at, (int, float)) and \
            now - note_at < limits.NOTE_SECONDS else ""
        people.append({"caller": data.get("caller", ""), "name": data.get("name", ""),
                       "color": data.get("color", "blue"),
                       "holding": data["holding"] if fresh else {},
                       "pana_name": data.get("pana_name", "") or "",
                       "via": data.get("via", ""), "note": note, "seen": data["seen"]})
    return people


def pana_names(files):
    """{caller id: their Pana's name} for everyone here whose Pana has one,
    the caller included: a Pana's changes carry its person's caller id."""
    return {d.get("caller", ""): d["pana_name"] for d in files
            if isinstance(d.get("pana_name"), str) and d["pana_name"]}


def color_for(files, caller_id):
    """The caller's own colour on this board, or None when they have no file."""
    for data in files:
        if data.get("caller") == caller_id:
            return data.get("color")
    return None


def own(files, caller_id):
    """The caller's own fresh holds, {id: first-held time}."""
    now = clock.now()
    for data in files:
        if data.get("caller") == caller_id and now - data["seen"] < limits.HOLD_SECONDS:
            return data["holding"]
    return {}

"""Voting rounds, votes and results (whiteboard-backend.md, section 10, "Voting").

A board keeps at most one round: the running one, or the last ended one with
its results. Votes are stored with their voter (the caller id, or "admin") so
votes left can be counted, but nothing here ever returns a voter: a running
round answers the caller's own votes only, an ended round answers totals only.
A round may have a time limit (ends_at): once it has passed, the round counts
as ended everywhere, without anything being written, so pull stays read-only.
Votes on deleted elements do not count, so a deleted element gives its votes
back; sync also drops them while the round runs (forget), so an undo of the
delete does not bring them back over the voter's number.
While a round runs the board is read-only for everyone (#169): refuse_change
is the one check the changing calls ask, with a short grace window for sync.

hot.py imports this module for the `vote` object in pull and sync, so it
imports only what hot.py may (section 3).
"""
from core import clock, db, limits
from core.caller import admin_name, need
from core.errors import Fail, check_text
from core.inputs import is_element_id

VOTABLE = frozenset(("sticky", "rect", "ellipse", "diamond", "text"))

ROUND = ("SELECT id, prompt, votes_each, started_by, ended_at, cleared, ends_at, all_voted_at, started_at FROM vote_rounds "
         "WHERE board_id = ? ORDER BY started_at DESC, id DESC LIMIT 1")
# Votes of a round on live elements only.
LIVE = ("FROM votes v JOIN elements e ON e.board_id = ? AND e.id = v.element_id AND e.deleted = 0 "
        "WHERE v.round_id = ?")


def _round(conn, board_id):
    row = conn.execute(ROUND, (board_id,)).fetchone()
    if row is None:
        return None
    ends_at = row[6]
    # Everyone here has used all their votes: the round ends a little later.
    closing_at = None if row[7] is None else row[7] + limits.VOTE_GRACE_SECONDS
    now = clock.now()
    timed_out = (ends_at is not None and now >= ends_at) or (closing_at is not None and now >= closing_at)
    return {"id": row[0], "prompt": row[1], "votes_each": row[2], "started_by": row[3],
            "ended": row[4] is not None or timed_out, "cleared": bool(row[5]), "ends_at": ends_at,
            "closing_at": closing_at, "started_at": row[8]}


def _running(conn, board_id):
    r = _round(conn, board_id)
    if r is None or r["ended"]:
        raise Fail("no_vote", "No vote is running on this board.")
    return r


def refuse_change(conn, board_id, grace=False):
    """The board is read-only while a round runs on it (#169): no exception for
    the starter, the Owner, an Admin, the Host or a Pana. With grace (sync's
    element changes), the first VOTE_START_GRACE_SECONDS of the round still
    take changes, so someone who was typing when it started keeps their work.
    Callers check the role first, so role_refused wins over vote_running."""
    r = _round(conn, board_id)
    if r is None or r["ended"]:
        return
    if grace and clock.now() < (r["started_at"] or 0) + limits.VOTE_START_GRACE_SECONDS:
        return
    raise Fail("vote_running", "A vote is running on this board; the board cannot change until it ends.")


def _mine(conn, board_id, round_id, voter):
    return {el: n for el, n in conn.execute(
        "SELECT v.element_id, v.count " + LIVE + " AND v.voter = ?", (board_id, round_id, voter))}


def _starter_name(conn, started_by):
    if started_by == "admin":
        return admin_name(conn)
    row = conn.execute("SELECT display_name, email FROM people WHERE caller_id = ?",
                       (started_by,)).fetchone()
    if row is None:
        return ""
    return row[0] or row[1].split("@")[0]


def can_end(r, caller, role):
    return caller["id"] == r["started_by"] or role in ("owner", "admin", "host")


def state(conn, board_id, caller, role):
    """The `vote` object of pull, sync and every vote call, for this caller."""
    r = _round(conn, board_id)
    if r is None or r["cleared"]:
        return None
    if r["ended"]:
        totals = {el: n for el, n in conn.execute(
            "SELECT v.element_id, SUM(v.count) " + LIVE + " GROUP BY v.element_id",
            (board_id, r["id"]))}
        return {"id": r["id"], "prompt": r["prompt"], "ended": True, "totals": totals}
    mine = _mine(conn, board_id, r["id"], caller["id"])
    return {"id": r["id"], "prompt": r["prompt"], "votes_each": r["votes_each"],
            "started_by_name": _starter_name(conn, r["started_by"]),
            "can_end": can_end(r, caller, role), "mine": mine,
            "left": max(0, r["votes_each"] - sum(mine.values())),
            "ends_in": None if r["ends_at"] is None else max(0, int(r["ends_at"] - clock.now())),
            "closing_in": None if r["closing_at"] is None else max(0, int(r["closing_at"] - clock.now()))}


def note_all_voted(conn, board_id, present):
    """Marks the running round when every person present (caller ids) has used
    all their votes: it then ends VOTE_GRACE_SECONDS later, so a last vote can
    still be moved. When someone has votes left again, the mark is cleared.
    Checked on vote calls only, so pull stays read-only: someone who opens the
    board during those seconds does not hold the round open (accepted: the
    window is VOTE_GRACE_SECONDS)."""
    r = _round(conn, board_id)
    if r is None or r["ended"] or not present:
        return
    used = {v: n for v, n in conn.execute(
        "SELECT v.voter, SUM(v.count) " + LIVE + " GROUP BY v.voter", (board_id, r["id"]))}
    if all(used.get(p, 0) >= r["votes_each"] for p in present):
        conn.execute("UPDATE vote_rounds SET all_voted_at = ? WHERE id = ? AND all_voted_at IS NULL",
                     (int(clock.now()), r["id"]))
    else:
        conn.execute("UPDATE vote_rounds SET all_voted_at = NULL WHERE id = ?", (r["id"],))


def forget(conn, board_id, element_ids):
    """Inside sync's write: the running round drops its votes on elements that
    were just deleted, so they go back to their voters for good."""
    if not element_ids:
        return
    r = _round(conn, board_id)
    if r is None or r["ended"]:
        return
    ids = list(element_ids)
    dropped = 0
    for i in range(0, len(ids), 500):
        part = ids[i:i + 500]
        dropped += conn.execute("DELETE FROM votes WHERE round_id = ? AND element_id IN (%s)"
                                % ",".join("?" * len(part)), [r["id"]] + part).rowcount
    if dropped:
        # Votes went back to their voters: not everyone has voted any more.
        conn.execute("UPDATE vote_rounds SET all_voted_at = NULL WHERE id = ?", (r["id"],))


def votes_each_of(value):
    if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= limits.MAX_VOTES_EACH:
        raise Fail("bad_input", "votes_each must be a whole number from 1 to %d." % limits.MAX_VOTES_EACH)
    return value


def minutes_of(value):
    """A round's time limit in whole minutes; 0 means no time limit."""
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= limits.MAX_VOTE_MINUTES:
        raise Fail("bad_input", "minutes must be 0 (no time limit) or a whole number from 1 to %d."
                   % limits.MAX_VOTE_MINUTES)
    return value


def start(conn, board_id, caller, role, prompt, votes_each, minutes):
    """Starts a round. Inside a write transaction. Older rounds and their votes go."""
    need(role, "editor")
    prompt = check_text(prompt, "prompt", limits.MAX_PROMPT)
    votes_each = votes_each_of(votes_each)
    minutes = minutes_of(minutes)
    r = _round(conn, board_id)
    if r is not None and not r["ended"]:
        raise Fail("vote_running", "A vote is already running on this board.")
    conn.execute("DELETE FROM votes WHERE round_id IN (SELECT id FROM vote_rounds WHERE board_id = ?)",
                 (board_id,))
    conn.execute("DELETE FROM vote_rounds WHERE board_id = ?", (board_id,))
    now = int(clock.now())
    conn.execute("INSERT INTO vote_rounds (id, board_id, prompt, votes_each, started_by, started_at, ends_at) "
                 "VALUES (?, ?, ?, ?, ?, ?, ?)",
                 (db.new_id(), board_id, prompt, votes_each, caller["id"], now,
                  now + minutes * 60 if minutes else None))


def end(conn, board_id, caller, role):
    """Ends the running round: its starter, the board's owner or the admin."""
    r = _running(conn, board_id)
    if not can_end(r, caller, role):
        raise Fail("role_refused", "Only the person who started the vote, the owner or the admin can end it.")
    conn.execute("UPDATE vote_rounds SET ended_at = ? WHERE id = ?", (int(clock.now()), r["id"]))


def cast(conn, board_id, caller, element_id, delta, via):
    """Adds (delta 1) or takes back (delta -1) one of the caller's votes. Any
    role may vote; a call labelled as a Pana's may not."""
    if via not in ("", "pana"):
        raise Fail("bad_input", "via must be \"pana\" or empty.")
    if via == "pana":
        raise Fail("role_refused", "Panas do not vote. A vote is a person's opinion.")
    if not is_element_id(element_id):
        raise Fail("bad_input", "element_id is not an element id.")
    if isinstance(delta, bool) or delta not in (1, -1):
        raise Fail("bad_input", "delta must be 1 or -1.")
    r = _running(conn, board_id)
    row = conn.execute("SELECT type, deleted FROM elements WHERE board_id = ? AND id = ?",
                       (board_id, element_id)).fetchone()
    if row is None or row[1] or row[0] not in VOTABLE:
        raise Fail("not_votable", "This element cannot get votes.")
    voter = caller["id"]
    key = (r["id"], voter, element_id)
    have = conn.execute("SELECT count FROM votes WHERE round_id = ? AND voter = ? AND element_id = ?",
                        key).fetchone()
    if delta == 1:
        if sum(_mine(conn, board_id, r["id"], voter).values()) >= r["votes_each"]:
            raise Fail("no_votes_left", "You have used all your votes.")
        if have is None:
            conn.execute("INSERT INTO votes (round_id, voter, element_id, count) VALUES (?, ?, ?, 1)", key)
        else:
            conn.execute("UPDATE votes SET count = count + 1 WHERE round_id = ? AND voter = ? "
                         "AND element_id = ?", key)
    elif have is not None:
        if have[0] > 1:
            conn.execute("UPDATE votes SET count = count - 1 WHERE round_id = ? AND voter = ? "
                         "AND element_id = ?", key)
        else:
            conn.execute("DELETE FROM votes WHERE round_id = ? AND voter = ? AND element_id = ?", key)


def clear(conn, board_id, role):
    """Removes the results of the last ended round from the board. A running
    round, or none, is left as it is."""
    need(role, "editor")
    r = _round(conn, board_id)
    if r is not None and r["ended"] and not r["cleared"]:
        conn.execute("UPDATE vote_rounds SET cleared = 1 WHERE id = ?", (r["id"],))

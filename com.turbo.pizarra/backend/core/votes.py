"""Voting rounds, votes and results (whiteboard-backend.md, section 10, "Voting").

A board keeps its running round and its last MAX_PAST_VOTES ended rounds, the
past votes (#216); at most one ended round is on the board (cleared = 0). Votes are stored with their voter (the caller id, or "admin") so
votes left can be counted, but nothing here ever returns a voter: a running
round answers the caller's own votes only, an ended round answers totals only.
A round may have a time limit (ends_at): once it has passed, the round counts
as ended everywhere, without anything being written, so pull stays read-only.
Only the starter ends a round early; the Owner, an Admin or the Host only while
the starter is not on the board (#210). Votes on deleted elements do not count,
so a deleted element gives its votes
back; sync also drops them while the round runs (forget), so an undo of the
delete does not bring them back over the voter's number.
While a round runs the board is read-only for everyone (#169): refuse_change
is the one check the changing calls ask, with a short grace window for sync.

hot.py imports this module for the `vote` object in pull and sync, so it
imports only what hot.py may (section 3).
"""
from core import clock, db, limits, presence
from core.caller import admin_name, need
from core.errors import Fail, check_text
from core.inputs import is_element_id

VOTABLE = frozenset(("sticky", "rect", "ellipse", "diamond", "text"))

COLS = "id, prompt, votes_each, started_by, ended_at, cleared, ends_at, all_voted_at, started_at, end_reason"
ROUND = ("SELECT " + COLS + " FROM vote_rounds WHERE board_id = ? ORDER BY started_at DESC, rowid DESC LIMIT 1")
# Votes of a round on live elements only.
LIVE = ("FROM votes v JOIN elements e ON e.board_id = ? AND e.id = v.element_id AND e.deleted = 0 "
        "WHERE v.round_id = ?")


def _of(row):
    """A vote_rounds row as a dict, with when and how it ended worked out: a
    round that ended by itself has nothing written until the next start."""
    ends_at = row[6]
    # Everyone here has used all their votes: the round ends a little later.
    closing_at = None if row[7] is None else row[7] + limits.VOTE_GRACE_SECONDS
    ended_at, reason = row[4], row[9]
    if ended_at is None:
        now = clock.now()
        passed = [(at, why) for at, why in ((ends_at, "time"), (closing_at, "all_voted"))
                  if at is not None and now >= at]
        if passed:
            ended_at, reason = min(passed)
    return {"id": row[0], "prompt": row[1], "votes_each": row[2], "started_by": row[3],
            "ended": ended_at is not None, "cleared": bool(row[5]), "ends_at": ends_at,
            "closing_at": closing_at, "started_at": row[8], "ended_at": ended_at,
            "end_reason": reason, "written": row[4] is not None}


def _round(conn, board_id):
    """The board's newest round: the running one, if any."""
    row = conn.execute(ROUND, (board_id,)).fetchone()
    return None if row is None else _of(row)


def _shown(conn, board_id):
    """The ended round whose results are on the board, or None."""
    row = conn.execute("SELECT " + COLS + " FROM vote_rounds WHERE board_id = ? AND cleared = 0 "
                       "ORDER BY started_at DESC, rowid DESC LIMIT 1", (board_id,)).fetchone()
    r = None if row is None else _of(row)
    return r if r is not None and r["ended"] else None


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


def _name_of(conn, caller_id):
    """A person's display name from their caller id ("admin": the Host)."""
    if caller_id == "admin":
        return admin_name(conn)
    row = conn.execute("SELECT display_name, email FROM people WHERE caller_id = ?",
                       (caller_id,)).fetchone()
    if row is None:
        return ""
    return row[0] or row[1].split("@")[0]


_starter_name = _name_of


def _here(board_id):
    """Caller ids on the board now (presence files of the last seconds), phone
    view included, and those who can vote (phone view left out)."""
    files = presence.read_all(board_id)
    every = {d.get("caller", "") for d in files}
    voting = {d.get("caller", "") for d in files if not d.get("phone")}
    every.discard("")
    voting.discard("")
    return every, voting


def can_end(r, caller, role, here=None):
    """The starter ends a round; the Owner, an Admin or the Host only while
    the starter is not on the board, so a round never gets stuck (#210)."""
    if caller["id"] == r["started_by"]:
        return True
    if role not in ("owner", "admin", "host"):
        return False
    if here is None:
        return False
    return r["started_by"] not in here


def _totals(conn, board_id, round_id):
    return {el: n for el, n in conn.execute(
        "SELECT v.element_id, SUM(v.count) " + LIVE + " GROUP BY v.element_id", (board_id, round_id))}


def _people(conn, board_id, round_id):
    """How many voters have a vote on a live element."""
    return conn.execute("SELECT COUNT(DISTINCT v.voter) " + LIVE, (board_id, round_id)).fetchone()[0]


def _ended(conn, board_id, r, shown):
    """An ended round's results: totals only, never a voter."""
    totals = _totals(conn, board_id, r["id"])
    return {"id": r["id"], "prompt": r["prompt"], "ended": True, "totals": totals,
            "votes_each": r["votes_each"], "people": _people(conn, board_id, r["id"]),
            "votes": sum(totals.values()), "started_at": r["started_at"],
            "ended_at": None if r["ended_at"] is None else int(r["ended_at"]),
            "end_reason": r["end_reason"], "shown": shown}


def _waiting(conn, board_id, r, voting):
    """Names of the people here (not on the phone view) with votes left."""
    used = {v: n for v, n in conn.execute(
        "SELECT v.voter, SUM(v.count) " + LIVE + " GROUP BY v.voter", (board_id, r["id"]))}
    names = [_name_of(conn, p) for p in voting if used.get(p, 0) < r["votes_each"]]
    return sorted(n for n in names if n)


def state(conn, board_id, caller, role):
    """The `vote` object of pull, sync and every vote call, for this caller."""
    r = _round(conn, board_id)
    if r is None or r["ended"]:
        shown = _shown(conn, board_id)
        if shown is None:
            return None
        out = _ended(conn, board_id, shown, True)
        del out["shown"]
        return out
    mine = _mine(conn, board_id, r["id"], caller["id"])
    out = {"id": r["id"], "prompt": r["prompt"], "votes_each": r["votes_each"],
           "started_by_name": _name_of(conn, r["started_by"]), "mine": mine,
           "left": max(0, r["votes_each"] - sum(mine.values())),
           "ends_in": None if r["ends_at"] is None else max(0, int(r["ends_at"] - clock.now())),
           "closing_in": None if r["closing_at"] is None else max(0, int(r["closing_at"] - clock.now()))}
    # Presence is read only when it can matter: for the starter (the confirm
    # names who has votes left) and for a role that may end in their place.
    here = voting = None
    if caller["id"] == r["started_by"] or role in ("owner", "admin", "host"):
        here, voting = _here(board_id)
    out["can_end"] = can_end(r, caller, role, here)
    if out["can_end"]:
        voting = set(voting) | {caller["id"]}
        out["here"] = len(voting)
        out["waiting"] = _waiting(conn, board_id, r, voting)
    return out


def history(conn, board_id):
    """list_votes: every ended round of the board, newest first, totals only.
    Read-only: a round that ended by itself shows its worked-out end."""
    rows = conn.execute("SELECT " + COLS + " FROM vote_rounds WHERE board_id = ? "
                        "ORDER BY started_at DESC, rowid DESC", (board_id,)).fetchall()
    rounds = [_of(row) for row in rows]
    shown = _shown(conn, board_id)
    shown_id = shown["id"] if shown else None
    return [_ended(conn, board_id, r, r["id"] == shown_id) for r in rounds if r["ended"]]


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
    """Starts a round. Inside a write transaction. Older rounds stay as past
    votes, off the board; beyond MAX_PAST_VOTES the oldest go with their votes."""
    need(role, "editor")
    prompt = check_text(prompt, "prompt", limits.MAX_PROMPT, empty_ok=True)
    votes_each = votes_each_of(votes_each)
    minutes = minutes_of(minutes)
    r = _round(conn, board_id)
    if r is not None and not r["ended"]:
        raise Fail("vote_running", "A vote is already running on this board.")
    if r is not None and not r["written"]:
        # It ended by itself: write how, so one_open_round holds for the new one.
        conn.execute("UPDATE vote_rounds SET ended_at = ?, end_reason = ? WHERE id = ?",
                     (int(r["ended_at"]), r["end_reason"], r["id"]))
    conn.execute("UPDATE vote_rounds SET cleared = 1 WHERE board_id = ?", (board_id,))
    old = [row[0] for row in conn.execute(
        "SELECT id FROM vote_rounds WHERE board_id = ? ORDER BY started_at DESC, rowid DESC LIMIT -1 OFFSET ?",
        (board_id, limits.MAX_PAST_VOTES - 1))]
    for i in range(0, len(old), 500):
        part = old[i:i + 500]
        marks = ",".join("?" * len(part))
        conn.execute("DELETE FROM votes WHERE round_id IN (%s)" % marks, part)
        conn.execute("DELETE FROM vote_rounds WHERE id IN (%s)" % marks, part)
    now = int(clock.now())
    conn.execute("INSERT INTO vote_rounds (id, board_id, prompt, votes_each, started_by, started_at, ends_at) "
                 "VALUES (?, ?, ?, ?, ?, ?, ?)",
                 (db.new_id(), board_id, prompt, votes_each, caller["id"], now,
                  now + minutes * 60 if minutes else None))


def end(conn, board_id, caller, role):
    """Ends the running round: its starter, or the board's Owner, an Admin or
    the Host while the starter is not on the board (#210)."""
    r = _running(conn, board_id)
    here = None
    if caller["id"] != r["started_by"]:
        here, _ = _here(board_id)
    if not can_end(r, caller, role, here):
        raise Fail("role_refused", "Only the person who started the vote can end it. The owner, an admin "
                   "or the host can end it once that person has left the board.")
    conn.execute("UPDATE vote_rounds SET ended_at = ?, end_reason = 'person' WHERE id = ?",
                 (int(clock.now()), r["id"]))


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
    """Takes the results off the board; the rounds stay as past votes. A
    running round is left as it is."""
    need(role, "editor")
    r = _round(conn, board_id)
    if r is not None and not r["ended"]:
        return
    conn.execute("UPDATE vote_rounds SET cleared = 1 WHERE board_id = ? AND cleared = 0", (board_id,))


def show(conn, board_id, role, round_id):
    """Puts a past round's results back on the board, in place of any other."""
    need(role, "editor")
    if not isinstance(round_id, str) or not round_id:
        raise Fail("bad_input", "round_id must be a round id.")
    r = _round(conn, board_id)
    if r is not None and not r["ended"]:
        raise Fail("vote_running", "A vote is running on this board; past results can show once it ends.")
    row = conn.execute("SELECT " + COLS + " FROM vote_rounds WHERE board_id = ? AND id = ?",
                       (board_id, round_id)).fetchone()
    if row is None or not _of(row)["ended"]:
        raise Fail("not_found", "This board has no such past vote.")
    conn.execute("UPDATE vote_rounds SET cleared = 1 WHERE board_id = ?", (board_id,))
    conn.execute("UPDATE vote_rounds SET cleared = 0 WHERE id = ?", (round_id,))

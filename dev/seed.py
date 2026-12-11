"""Fill the local dev server with sample data: people, Groups, boards and elements.

Start the server first (python3 dev/server.py), then:

    python3 dev/seed.py [--port 8765]

It goes through the real calls, as the browser does, so every element passes the
server's checks. It refuses to run when boards already exist, so it never makes
duplicates: delete dev/data/ and restart the server to seed again. Sample data only.
"""
import argparse
import json
import secrets
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://127.0.0.1:8765/tricks/com.turbo.pizarra/_api/"
Z_DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"


def call(kind, name, body=None, as_="admin", params=None):
    url = BASE + ("events/" if kind == "event" else "queries/") + name
    data = None
    if kind == "event":
        data = json.dumps(body or {}).encode()
    elif params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, data=data, headers={"X-Dev-As": as_, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            out = json.loads(r.read())
    except urllib.error.HTTPError as e:
        out = {"http_error": e.code, "body": e.read().decode()}
    if isinstance(out, dict) and (out.get("error") or out.get("http_error")):
        print("!!", name, json.dumps(body, ensure_ascii=False)[:200], "->", out, file=sys.stderr)
    return out


def ev(_ev, as_="admin", **body):
    return call("event", _ev, body, as_)


def eid():
    return "e" + secrets.token_hex(10)


_z = [0]


def z():
    _z[0] += 1
    n = _z[0]
    return "a" + Z_DIGITS[n] if n < 62 else "b" + Z_DIGITS[n // 62] + Z_DIGITS[n % 62]


def t(s, bold=None):
    marks = []
    if bold:
        i = s.find(bold)
        marks.append({"bold": [i, i + len(bold)]})
    return {"s": s, "marks": marks}


def sticky(x, y, text, color="yellow", wide=False):
    return {"id": eid(), "type": "sticky", "x": x, "y": y, "w": 400 if wide else 200, "h": 200,
            "z": z(), "locked": False, "color": color, "wide": wide, "text": t(text), "show_author": False}


def shape(kind, x, y, w, h, text, fill="none"):
    return {"id": eid(), "type": kind, "x": x, "y": y, "w": w, "h": h, "z": z(), "locked": False,
            "fill": fill, "text": t(text)}


def textbox(x, y, s, size="large", bold=None, w=500):
    return {"id": eid(), "type": "text", "x": x, "y": y, "w": w, "h": 60 if size == "large" else 40,
            "z": z(), "locked": False, "text": t(s, bold), "size": size, "fixed_width": False}


def section(x, y, w, h, name, color="blue", locked=False):
    return {"id": eid(), "type": "section", "x": x, "y": y, "w": w, "h": h, "z": z(),
            "locked": locked, "name": name, "color": color}


def arrow(a, b, label="", style="straight"):
    return {"id": eid(), "type": "arrow", "x": 0, "y": 0, "w": 1, "h": 1, "z": z(), "locked": False,
            "from_id": a["id"], "to_id": b["id"], "from_anchor": None, "to_anchor": None,
            "from_point": None, "to_point": None, "style": style, "label": t(label)}


def table(x, y, rows):
    rids = [eid() for _ in rows]
    cids = [eid() for _ in rows[0]]
    cells = {}
    for r, row in zip(rids, rows):
        for c, v in zip(cids, row):
            if v:
                cells["%s:%s" % (r, c)] = t(v)
    styles = {"%s:%s" % (rids[0], c): {"fill": "ink", "color": "paper"} for c in cids}
    return {"id": eid(), "type": "table", "x": x, "y": y, "w": 180 * len(cids), "h": 44 * len(rids),
            "z": z(), "locked": False, "row_ids": rids, "col_ids": cids, "col_widths": {},
            "cells": cells, "font_size": 14, "cell_styles": styles}


def put(board_id, els, as_="admin"):
    changes = [{"op": "create", "el": el} for el in els]
    out = call("event", "sync", {"board_id": board_id, "since_version": 0,
                                 "changes": json.dumps(changes), "presence": ""}, as_)
    refused = [r for r in out.get("results", []) if isinstance(r, dict) and r.get("error")] if isinstance(out, dict) else []
    if refused:
        print("!! refused", refused[:3], file=sys.stderr)
    return out


def main():
    global BASE
    ap = argparse.ArgumentParser(description="Fill the dev server with sample data.")
    ap.add_argument("--port", type=int, default=8765)
    args = ap.parse_args()
    BASE = "http://127.0.0.1:%d/tricks/com.turbo.pizarra/_api/" % args.port
    try:
        existing = call("query", "list_boards").get("boards", [])
    except urllib.error.URLError:
        sys.exit("No dev server on port %d. Start it with: python3 dev/server.py" % args.port)
    if existing:
        sys.exit("The dev server already has boards. Delete dev/data/, restart the server, then seed again.")

    # ---------- people and Groups ----------
    ev("set_admin_name", display_name="Juan Almeida")
    PEOPLE = [
        ("ana@example.com", "Ana Torres"), ("ben@example.com", "Ben Ruiz"),
        ("cy@example.com", "Cy Moreno"), ("dana@example.com", "Dana Vélez"),
        ("eli@example.com", "Eli Navarro"), ("fer@example.com", "Fernanda Paz"),
        ("gabo@example.com", "Gabriel Ortiz"),
    ]
    pid = {}
    for email, name in PEOPLE:
        out = ev("add_person", email=email, display_name=name)
        p = out.get("person") or {}
        pid[email] = p.get("id") or p.get("person_id")
    people = call("query", "list_people")
    for p in people.get("people", []):
        if p.get("email") in pid and not pid[p["email"]]:
            pid[p["email"]] = p.get("id")
    print("people:", pid)
    ev("set_admin", person_id=pid["ben@example.com"], admin=True)

    groups = {}
    for gname, members in (("Design", ["ana", "cy", "fer"]), ("Engineering", ["ben", "dana", "eli", "gabo"])):
        g = ev("create_group", name=gname).get("group") or {}
        groups[gname] = g.get("id")
        ev("add_group_person", group_id=g.get("id", ""),
           person_ids=json.dumps([pid[m + "@example.com"] for m in members]), circle_keys="[]")
    print("groups:", groups)


    def board(name, group="", as_="admin"):
        out = ev("create_board", as_=as_, name=name, group_id=groups.get(group, "") if group else "")
        return (out.get("board") or {}).get("id")


    # ---------- Board 1: retro ----------
    b = board("Sprint 42 retro", "Engineering")
    cols = [("What went well", "green", 0), ("What to improve", "orange", 700), ("Action items", "blue", 1400)]
    els = [textbox(0, -180, "Sprint 42 retro · 3–14 Nov", bold="Sprint 42 retro", w=700)]
    notes = {
        0: ["Shipped tables on time", "Pairing on sync bugs", "Fewer meetings 🎉", "Great UAT feedback"],
        700: ["Flaky GUI tests", "Too many WIP PRs", "Late design changes", "Host checks still pending"],
        1400: ["Fix flaky tests (Ben)", "WIP limit: 3 PRs", "Design freeze on Wed"],
    }
    for title, color, x in cols:
        els.append(section(x, -60, 620, 700, title, color))
        for i, s in enumerate(notes[x]):
            els.append(sticky(x + 30 + (i % 2) * 290, 10 + (i // 2) * 240, s, color if color != "blue" else "cyan"))
    put(b, els)
    ev("set_member", board_id=b, person_id=pid["ana@example.com"], role="editor")
    sticky_ids = [e["id"] for e in els if e["type"] == "sticky"]
    retro = b

    # ---------- Board 2: user flow ----------
    b = board("Onboarding flow", "Design")
    s1 = shape("ellipse", 0, 0, 220, 100, "Open invite link", "green")
    s2 = shape("rect", 340, 0, 220, 100, "Sign in to Pana", "cyan")
    s3 = shape("diamond", 680, -30, 220, 160, "Has a Group?", "yellow")
    s4 = shape("rect", 1020, -140, 220, 100, "See Group boards", "cyan")
    s5 = shape("rect", 1020, 140, 220, 100, "See empty board list", "orange")
    s6 = shape("ellipse", 1360, 0, 220, 100, "Create first board", "green")
    els = [textbox(0, -240, "New Collaborator onboarding", bold="onboarding"), s1, s2, s3, s4, s5, s6,
           arrow(s1, s2), arrow(s2, s3), arrow(s3, s4, "yes", "elbow"), arrow(s3, s5, "no", "elbow"),
           arrow(s4, s6, "", "elbow"), arrow(s5, s6, "", "elbow"),
           sticky(340, 220, "Copy idea: explain what a Group is in one line", "pink"),
           sticky(680, 260, "Edge case: Pana not linked yet", "red")]
    put(b, els)
    ev("set_member", board_id=b, person_id=pid["cy@example.com"], role="editor")
    ev("set_member", board_id=b, person_id=pid["dana@example.com"], role="viewer")

    # ---------- Board 3: roadmap table ----------
    b = board("Q1 2027 roadmap")
    els = [textbox(0, -120, "Q1 2027 roadmap", bold="Q1 2027"),
           table(0, 0, [["Feature", "Owner", "Status", "Target"],
                        ["Comments on elements", "Ana", "Designing", "Jan"],
                        ["Templates", "Ben", "Not started", "Feb"],
                        ["Import from FigJam (PDF)", "Dana", "Spike", "Mar"],
                        ["Timer and music", "Eli", "Not started", "Mar"],
                        ["Stamps and emoji", "Cy", "Ready", "Jan"]]),
           sticky(800, 0, "Templates depend on sections being stable", "purple"),
           sticky(800, 240, "Ask Pana about file size limits for PDF import", "yellow")]
    put(b, els)
    for who, role in (("ben", "editor"), ("eli", "viewer"), ("gabo", "viewer")):
        ev("set_member", board_id=b, person_id=pid[who + "@example.com"], role=role)

    # ---------- Board 4: client workshop ----------
    b = board("Acme workshop — discovery")
    els = [section(0, 0, 900, 600, "Pain points", "red"), section(1000, 0, 900, 600, "Ideas", "teal"),
           textbox(0, -120, "Acme · discovery workshop · 12 Dec", bold="Acme")]
    pains = ["Reports take 2 days", "Data lives in 5 tools", "No owner for onboarding", "Approvals by email",
             "Hard to find past decisions", "Mobile app is slow"]
    ideas = ["Weekly auto-report", "One dashboard", "Onboarding checklist", "Approval flow in chat",
             "Decision log board"]
    for i, s in enumerate(pains):
        els.append(sticky(30 + (i % 3) * 290, 60 + (i // 3) * 260, s, "red" if i % 2 else "orange"))
    for i, s in enumerate(ideas):
        els.append(sticky(1030 + (i % 3) * 290, 60 + (i // 3) * 260, s, "teal" if i % 2 else "green"))
    put(b, els)
    ev("set_member", board_id=b, person_id=pid["fer@example.com"], role="editor")

    # ---------- Board 5: owned by Ana ----------
    b = board("Offsite brainstorm", "Design", as_="ana@example.com")
    els = [textbox(0, -120, "Team offsite: where and what?", bold="offsite")]
    for i, s in enumerate(["Mountains near Quito", "Beach in Montañita", "Cooking class", "Hackathon day",
                           "No laptops after 6 pm", "Board games night"]):
        els.append(sticky((i % 3) * 240, (i // 3) * 240, s, ["yellow", "pink", "purple"][i % 3]))
    put(b, els, as_="ana@example.com")

    # ---------- Board 6: in Trash ----------
    b = board("Old sprint 40 retro")
    put(b, [sticky(0, 0, "Archived notes", "yellow")])
    ev("delete_board", board_id=b)

    # ---------- A voting round on the retro ----------
    ev("start_vote", board_id=retro, prompt="What should we fix first?", votes_each=3, minutes=30)
    ev("vote", board_id=retro, element_id=sticky_ids[4], delta=1, via="")
    ev("vote", board_id=retro, element_id=sticky_ids[5], delta=1, via="")
    ev("vote", as_="ana@example.com", board_id=retro, element_id=sticky_ids[4], delta=1, via="")
    ev("vote", as_="ana@example.com", board_id=retro, element_id=sticky_ids[6], delta=1, via="")

    print("boards:", [(x.get("name")) for x in call("query", "list_boards").get("boards", [])])


if __name__ == "__main__":
    main()

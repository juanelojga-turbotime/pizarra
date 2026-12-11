"""SKILL.md is a contract (step 11): a Pana learns Whiteboard only from it, so what
it shows must work against the real handlers. These tests read the doc itself,
so a change to SKILL.md that no longer matches the code fails here:

- every ```json block and every inline change example is accepted;
- the retro and brainstorm recipes, built from the doc's own tables and texts,
  in English and Spanish, land in one step and come out the same way, on an
  empty board and beside existing content;
- the flow example of "Draw the onboarding flow", in English and Spanish,
  lands in one step in one row, its branch back an elbow with bottom anchors
  (spec #178, part E); a create of an unknown type and an arrow to it are
  refused with their refs, and rule 8 says to check `refused`;
- the error codes listed are exactly the ones the back end uses;
- the reading calls of rule 10 are queries, and the 100 KB rule's numbers hold.

What the doc cannot prove (that a Pana follows the rules) is checked on the
host with docs/uat/pana-from-chat-scenarios.md.
"""
import json
import os
import re
import sys

from helpers import BACKEND, TRICK
from synchelp import sticky
from test_place import PanaCase, note, pana

sys.path.insert(0, BACKEND)
from core import errors  # noqa: E402


def skill_doc():
    with open(os.path.join(TRICK, "SKILL.md"), encoding="utf-8") as f:
        return f.read()


def part(doc, heading):
    """The text under a Markdown heading, up to the next heading of any level."""
    m = re.search(r"^#+ %s\n(.*?)(?=^#|\Z)" % re.escape(heading), doc, re.S | re.M)
    if not m:
        raise AssertionError("SKILL.md has no heading %r" % heading)
    return m.group(1)


def recipe(doc, heading):
    """A recipe, read from the doc: its table rows and its starting stickies.

    Answers {"title": {lang: text}, "sections": [...], "stickies": [...]}. Each
    section has name per language, x, y, w, h, color; each sticky has the
    section's English name, text per language, x, y, wide."""
    body = part(doc, heading)
    out = {"title": None, "title_size": None, "title_xy": None, "sections": [], "stickies": []}
    for line in body.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) != 6 or cells[0] in ("What", "---") or set(cells[0]) <= {"-"}:
            continue
        what, en, es, xy, size, color = cells
        x, y = (int(v) for v in xy.split(","))
        if what.startswith("Title"):
            out["title"] = {"en": en, "es": es}
            out["title_size"] = re.search(r"`(\w+)`", what).group(1)
            out["title_xy"] = (x, y)
        elif what == "Section":
            w, h = (int(v) for v in re.findall(r"\d+", size))
            out["sections"].append({"name": {"en": en, "es": es}, "x": x, "y": y,
                                    "w": w, "h": h, "color": color.strip("`")})
    by_en = {s["name"]["en"]: s for s in out["sections"]}
    for line in body.splitlines():
        if not line.startswith("- "):
            continue
        m = re.match(r"- (?:In )?([^:/]+?):", line)
        sec = by_en.get(m.group(1).strip()) if m else None
        if sec is None:
            continue
        quoted = re.findall(r"\"([^\"]+)\"", line)
        at = re.search(r"\bat (\d+), (\d+)", line)
        x, y = (int(at.group(1)), int(at.group(2))) if at else (sec["x"] + 40, sec["y"] + 40)
        out["stickies"].append({"section": sec["name"]["en"], "text": {"en": quoted[-2], "es": quoted[-1]},
                                "x": x, "y": y, "wide": "wide: true" in line, "color": sec["color"]})
    return out


def recipe_changes(r, lang, origin=(0, 0), subject="Team"):
    """The one sync a Pana sends for a recipe, as SKILL.md says to build it."""
    ox, oy = origin
    title = re.sub(r"<[^>]+>", subject, r["title"][lang])
    tx, ty = r["title_xy"]
    changes = [pana({"type": "text", "size": r["title_size"], "text": {"s": title},
                     "x": ox + tx, "y": oy + ty}, ref="title")]
    for i, s in enumerate(r["sections"]):
        changes.append(pana({"type": "section", "name": s["name"][lang], "color": s["color"],
                             "x": ox + s["x"], "y": oy + s["y"], "w": s["w"], "h": s["h"]},
                            ref="s%d" % i))
    for st in r["stickies"]:
        el = note(st["text"][lang], color=st["color"], show_author=False,
                  x=ox + st["x"], y=oy + st["y"])
        if st["wide"]:
            el["wide"] = True
        changes.append(pana(el))
    return changes


def sections_of(text):
    """read_board_text's text, cut by section: [(name, [lines])], in order."""
    out = []
    for line in text.splitlines():
        m = re.match(r'## Section "(.*)" \[', line)
        if m:
            out.append((m.group(1), []))
        elif line.startswith("## "):
            out.append((line[3:], []))
        elif out:
            out[-1][1].append(line)
    return out


class ExamplesTest(PanaCase):
    """Every change the doc shows is accepted as written."""

    def test_every_json_block_is_accepted(self):
        blocks = re.findall(r"```json\n(.*?)```", skill_doc(), re.S)
        self.assertTrue(blocks, "SKILL.md has no ```json block")
        for block in blocks:
            r = self.ok_sync(json.loads(block))
            self.assertEqual(r["refused"], [], block)
            self.assertTrue(r["created"] or r["ids"] is not None, block)

    def seed(self):
        """A board with what the inline examples name: a sticky, an Ideas
        section and a 2 by 2 table."""
        r = self.ok_sync([
            pana({"type": "section", "name": "Ideas", "x": 0, "y": 0, "w": 600, "h": 400}),
            pana(note("Move me"), ref="a"),
            pana(note("Delete me"), ref="d"),
            pana({"type": "table", "rows": [["Name", "Owner"], ["Ship it", "Ana"]]}, ref="t"),
        ])
        self.assertEqual(r["refused"], [])
        table = self.element(r["ids"]["t"])
        return {"move": r["ids"]["a"], "delete": r["ids"]["d"], "table": table}

    def fill(self, example, seed):
        """The example with its placeholders replaced by real values."""
        t = seed["table"]
        row, col = t["row_ids"][0], t["col_ids"][0]
        target = seed["delete"] if '"delete"' in example else seed["move"]
        out = example
        for old, new in (
                ("<id or ref>", target), ("<id>", target), ("<table>", t["id"]),
                ("<row id>:<col id>", "%s:%s" % (row, col)),
                ("<new id, 20 letters and digits>", "newrow00000000000001"),
                ("<row id or null for the first>", row)):
            out = out.replace(old, new)
        self.assertNotIn("<", out, "an unknown placeholder in SKILL.md: %s" % example)
        return json.loads(out)

    def test_every_inline_change_example_is_accepted(self):
        doc = skill_doc()
        examples = [m for m in re.findall(r"`(\{\"op\":[^`]*\})`", doc) if "..." not in m]
        # set into a section, set of cells, a table row, delete: if a rewrite drops
        # them, this test must not pass with nothing to check.
        self.assertGreaterEqual(len(examples), 4, examples)
        seed = self.seed()
        examples.sort(key=lambda e: '"delete"' in e)   # the delete last
        for example in examples:
            change = self.fill(example, seed)
            r = self.ok_sync([change])
            self.assertEqual(r["refused"], [], (example, r.get("details")))

    def test_a_create_can_leave_out_what_the_table_says(self):
        """Each type of "The types", with only its type: every default applies."""
        types = []
        for line in part(skill_doc(), "Create: what you can leave out").splitlines():
            if line.startswith('- `"'):
                types += re.findall(r'`"(\w+)"`', line.split(":")[0])
        self.assertGreaterEqual(len(types), 7, types)
        anchor = pana(note("Anchor"), ref="anchor")
        changes = [anchor]
        for t in types:
            el = {"type": t}
            if t == "arrow":
                el.update({"from_id": "anchor", "to_point": [900, 900]})
            changes.append(pana(el))
        r = self.ok_sync(changes)
        self.assertEqual((r["refused"], len(r["created"])), ([], len(changes)), r.get("details"))


class RecipeTest(PanaCase):
    """The two recipes, read from the doc, in both languages."""

    def check_recipe(self, heading, lang, origin_board):
        r = recipe(skill_doc(), heading)
        self.assertTrue(r["title"] and len(r["sections"]) >= 3, r)
        self.assertEqual(len(r["stickies"]), len(r["sections"]), r["stickies"])
        origin = (0, 0)
        before = 0
        if origin_board:
            # Content already on the board: the doc's origin rule.
            self.ok_sync([{"op": "create", "el": sticky(x=-300, y=500)},
                          {"op": "create", "el": sticky(x=100, y=-50)}])
            text = self.ok(self.call("read_board_text", params={"board_id": self.board}))
            b = text["bounds"]
            origin = (b["x"] + b["w"] + 200, b["y"] + 200)
            before = self.version()[0]
        changes = recipe_changes(r, lang, origin)
        res = self.ok_sync(changes)
        self.assertEqual(res["refused"], [], res.get("details"))
        self.assertEqual(len(res["created"]), len(changes))
        self.assertEqual(res["version"], before + 1, "the recipe must land in one step")

        text = self.ok(self.call("read_board_text", params={"board_id": self.board}))["text"]
        got = sections_of(text)
        names = [s["name"][lang] for s in r["sections"]]
        self.assertEqual([n for n, _ in got if n in names], sorted(
            names, key=lambda n: next((s["y"], s["x"]) for s in r["sections"] if s["name"][lang] == n)))
        lines = dict(got)
        for st in r["stickies"]:
            sec = next(s for s in r["sections"] if s["name"]["en"] == st["section"])
            inside = lines[sec["name"][lang]]
            self.assertTrue(any(st["text"][lang] in line for line in inside),
                            "%r is not in section %r" % (st["text"][lang], sec["name"][lang]))
        title = re.sub(r"<[^>]+>", "Team", r["title"][lang])
        self.assertIn(title, "\n".join(lines.get("Not in a section", [])))

        # The sections never overlap, and on a board with content the recipe
        # stays clear of what was there.
        frames = [(s["x"] + origin[0], s["y"] + origin[1], s["w"], s["h"]) for s in r["sections"]]
        for i, a in enumerate(frames):
            for b2 in frames[i + 1:]:
                self.assertFalse(a[0] < b2[0] + b2[2] and b2[0] < a[0] + a[2]
                                 and a[1] < b2[1] + b2[3] and b2[1] < a[1] + a[3], (a, b2))
        if origin_board:
            self.assertGreaterEqual(min(f[0] for f in frames), 300, frames)
        return r, origin

    def test_retro_on_an_empty_board(self):
        for lang in ("en", "es"):
            with self.subTest(lang=lang):
                self.setUp_board()
                self.check_recipe("Retro", lang, False)

    def test_retro_beside_content(self):
        for lang in ("en", "es"):
            with self.subTest(lang=lang):
                self.setUp_board()
                self.check_recipe("Retro", lang, True)

    def test_brainstorm_on_an_empty_board(self):
        for lang in ("en", "es"):
            with self.subTest(lang=lang):
                self.setUp_board()
                self.check_recipe("Brainstorm", lang, False)

    def test_brainstorm_beside_content(self):
        for lang in ("en", "es"):
            with self.subTest(lang=lang):
                self.setUp_board()
                self.check_recipe("Brainstorm", lang, True)

    def test_new_retro_stickies_go_below_the_starting_one(self):
        """"New stickies sent with `in_section` go below the starting sticky", by
        the section's name in each language."""
        for lang in ("en", "es"):
            with self.subTest(lang=lang):
                self.setUp_board()
                r, origin = self.check_recipe("Retro", lang, False)
                for s in r["sections"]:
                    name = s["name"][lang]
                    res = self.ok_sync([pana(note("New one"), in_section=name)])
                    self.assertEqual(res["refused"], [], res.get("details"))
                    el = self.element(res["created"][0])
                    start = s["y"] + 40 + origin[1]
                    self.assertGreaterEqual(el["y"], start + 200, (name, el["y"]))
                    self.assertTrue(s["x"] <= el["x"] and el["x"] + el["w"] <= s["x"] + s["w"], (name, el))

    def setUp_board(self):
        """A new empty board for each language."""
        self.board = self.ok(self.call("create_board", "event", payload={"name": "Recipe"}))["board"]["id"]


class DocMatchesCodeTest(PanaCase):
    def test_the_error_codes_are_exactly_the_back_ends(self):
        listed = set()
        for line in part(skill_doc(), "Error codes").splitlines():
            if line.startswith("- "):
                listed.update(re.findall(r"`(\w+)`", line.split(":")[0]))
        self.assertEqual(listed, set(errors.CODES))

    def test_the_reading_calls_of_rule_10_are_queries(self):
        manifest = json.load(open(os.path.join(TRICK, "manifest.json")))
        rule = next(line for line in part(skill_doc(), "Rules for every Pana").splitlines()
                    if line.startswith("10."))
        reading = re.findall(r"`(\w+)`", rule)
        self.assertGreaterEqual(len(reading), 5, rule)
        for name in reading:
            self.assertIn(name, manifest["queries"], name)

    def test_the_100_kb_rule_holds(self):
        """Rule 4: short stickies are about 150 characters each, so about 500
        fit in one call under 90,000 characters, and that call goes through."""
        changes = [pana(note("Short idea number %d for the board" % i), in_section="Ideas")
                   for i in range(500)]
        changes.insert(0, pana({"type": "section", "name": "Ideas"}))
        size = len(json.dumps(changes, ensure_ascii=False))
        self.assertLess(size, 90000)
        self.assertLess(abs(size / 500 - 150), 50, size / 500)
        r = self.ok_sync(changes)
        self.assertEqual((r["refused"], len(r["created"])), ([], 501))


class VoteRunningRuleTest(__import__("unittest").TestCase):
    """#169: while a round runs, a Pana changes nothing; on vote_running it tells
    its person and offers to do it once the vote ends. It may still read the
    board and start or end a round."""

    def test_rule_6_leaves_the_board_alone_while_a_vote_runs(self):
        rule = next(line for line in part(skill_doc(), "Rules for every Pana").splitlines()
                    if line.startswith("6."))
        for words in ("`vote_running`", "change nothing", "a vote is running",
                      "offer to do it once the vote ends", "read the board", "start or end a round"):
            self.assertIn(words, rule)

    def test_voting_and_error_codes_name_the_rule(self):
        doc = skill_doc()
        voting = part(doc, "Voting")
        for call in ("rename_board", "delete_board", "set_member", "add_circle_member",
                     "remove_member", "set_board_group", "duplicate_board"):
            self.assertIn("`%s`" % call, voting)
        self.assertIn("first 5 seconds", voting)
        line = next(l for l in part(doc, "Error codes").splitlines() if l.startswith("- `vote_running`"))
        self.assertIn("offer to do it once the vote ends", line)


class RevealRuleTest(__import__("unittest").TestCase):
    def test_rule_create_one_at_a_time_delete_in_one_go(self):
        doc = skill_doc()
        self.assertIn("Create one at a time, delete in one go", doc)
        self.assertIn("one by one", doc)
        self.assertIn("single call", doc)


# Spec #178, part E: Pana from chat. The flow example, the refusal of an
# unknown type, and rule 8.

def flow_example(doc):
    """The ```json block of "Draw the onboarding flow", and the Spanish texts
    the same example names, in the order of the English ones."""
    m = re.search(r'^\*\*"Draw the onboarding flow\."\*\*(.*?)```json\n(.*?)```', doc, re.S | re.M)
    if not m:
        raise AssertionError('SKILL.md has no ```json block under "Draw the onboarding flow."')
    prose, block = m.group(1), m.group(2)
    line = next(l for l in prose.splitlines() if l.startswith("In Spanish") or " In Spanish " in l)
    spanish = re.findall(r"\"([^\"]+)\"", line[line.index("In Spanish"):])
    return json.loads(block), spanish


def flow_texts(changes):
    """Every text and label of the flow, in order."""
    out = []
    for c in changes:
        for key in ("text", "label"):
            if key in c["el"]:
                out.append(c["el"][key]["s"])
    return out


class FlowTest(PanaCase):
    """The flow example of "Draw the onboarding flow", as SKILL.md writes it."""

    def setUp_board(self):
        self.board = self.ok(self.call("create_board", "event", payload={"name": "Flow"}))["board"]["id"]

    def flow(self, lang, origin):
        changes, spanish = flow_example(skill_doc())
        changes = json.loads(json.dumps(changes))
        if lang == "es":
            english = flow_texts(changes)
            # Each English text has its Spanish one ("No" is the same).
            self.assertEqual(len(set(english)), len(spanish), (english, spanish))
            words = dict(zip(dict.fromkeys(english), spanish))
            for c in changes:
                for key in ("text", "label"):
                    if key in c["el"]:
                        c["el"][key]["s"] = words[c["el"][key]["s"]]
        for c in changes:
            if "x" in c["el"]:
                c["el"]["x"] += origin[0]
                c["el"]["y"] += origin[1]
        return changes

    def check_flow(self, lang, beside):
        self.setUp_board()
        origin, before = (0, 0), 0
        if beside:
            self.ok_sync([{"op": "create", "el": sticky(x=-300, y=500)},
                          {"op": "create", "el": sticky(x=100, y=-50)}])
            b = self.ok(self.call("read_board_text", params={"board_id": self.board}))["bounds"]
            origin = (b["x"] + b["w"] + 200, b["y"] + 200)
            before = self.version()[0]
        changes = self.flow(lang, origin)
        r = self.ok_sync(changes)
        self.assertEqual(r["refused"], [], r["refused"])
        self.assertEqual(len(r["created"]), len(changes))
        self.assertEqual(r["version"], before + 1, "the flow must land in one sync")
        els = self.all()
        ids = r["ids"]
        shapes = [els[ids[c["ref"]]] for c in changes if c["el"]["type"] != "arrow"]
        # The exact types: ellipses at the ends, a diamond for the decision.
        self.assertEqual([s["type"] for s in shapes],
                         ["ellipse", "rect", "rect", "diamond", "rect", "ellipse"])
        # One row, left to right, 280 apart, clear of what was there.
        self.assertEqual({s["y"] for s in shapes}, {origin[1]})
        self.assertEqual([s["x"] - shapes[0]["x"] for s in shapes], [0, 280, 560, 840, 1120, 1400])
        if beside:
            self.assertGreaterEqual(shapes[0]["x"], 300 + 200)
        arrows = [el for el in els.values() if el["type"] == "arrow"]
        self.assertEqual(len(arrows), 6)
        by_id = {s["id"]: s for s in shapes}
        back = [a for a in arrows if a["style"] == "elbow"]
        self.assertEqual(len(back), 1, arrows)
        back = back[0]
        self.assertEqual((back["from_anchor"], back["to_anchor"]), ("bottom", "bottom"))
        self.assertEqual(back["label"]["s"], "No")
        self.assertEqual(by_id[back["from_id"]]["type"], "diamond")
        self.assertEqual(by_id[back["to_id"]]["x"], shapes[1]["x"], "No goes back to the first step")
        yes = next(a for a in arrows if a["label"]["s"] in ("Yes", "Sí"))
        self.assertEqual((yes["style"], by_id[yes["from_id"]]["type"]), ("straight", "diamond"))
        self.assertEqual(yes["label"]["s"], {"en": "Yes", "es": "Sí"}[lang])
        # Every other arrow goes one step to the right along the row.
        for a in arrows:
            if a is not back:
                self.assertEqual((a["style"], by_id[a["to_id"]]["x"] - by_id[a["from_id"]]["x"]),
                                 ("straight", 280), a)

    def test_the_flow_on_an_empty_board(self):
        for lang in ("en", "es"):
            with self.subTest(lang=lang):
                self.check_flow(lang, False)

    def test_the_flow_beside_content(self):
        for lang in ("en", "es"):
            with self.subTest(lang=lang):
                self.check_flow(lang, True)


class UnknownTypeTest(PanaCase):
    """A create of a type Whiteboard does not know is refused first, with the
    list of types, and an arrow to it with it; the rest of the call lands."""

    def test_an_unknown_type_and_an_arrow_to_it_are_refused_the_rest_lands(self):
        for placed in (False, True):
            with self.subTest(placed=placed):
                box = {"type": "process", "text": {"s": "Collect input"}}
                if placed:
                    box.update({"x": 280, "y": 0})
                r = self.ok_sync([
                    pana({"type": "ellipse", "text": {"s": "Start"}}, ref="start"),
                    pana(box, ref="collect"),
                    pana({"type": "arrow", "from_id": "start", "to_id": "collect"}, ref="a1"),
                    pana(note("Still lands")),
                ])
                refused = {x["ref"]: dict(x, detail=d) for x, d in zip(r["refused"], r["details"])}
                self.assertEqual(set(refused), {"collect", "a1"}, r["refused"])
                for x in refused.values():
                    self.assertEqual(x["code"], "bad_input")
                self.assertEqual(refused["collect"]["detail"],
                                 "type must be one of: arrow, diamond, ellipse, rect, section, sticky, table, text.")
                self.assertEqual(len(r["created"]), 2)
                self.assertEqual({self.element(i)["type"] for i in r["created"]}, {"ellipse", "sticky"})
                self.assertIn("start", r["ids"])

    def test_the_fix_lands_with_the_same_refs(self):
        """Rule 8: resend only the refused changes, fixed, with the same refs."""
        first = self.ok_sync([
            pana({"type": "ellipse", "text": {"s": "Start"}}, ref="start"),
            pana({"type": "process", "text": {"s": "Collect input"}}, ref="collect"),
            pana({"type": "arrow", "from_id": "start", "to_id": "collect"}, ref="a1"),
        ])
        self.assertEqual(len(first["refused"]), 2)
        start = first["ids"]["start"]
        r = self.ok_sync([
            pana({"type": "rect", "text": {"s": "Collect input"}}, ref="collect"),
            pana({"type": "arrow", "from_id": start, "to_id": "collect"}, ref="a1"),
        ])
        self.assertEqual(r["refused"], [])
        self.assertEqual(set(r["ids"]), {"collect", "a1"})


class RuleEightTest(__import__("unittest").TestCase):
    def test_rule_8_check_refused_then_answer(self):
        rule = next(line for line in part(skill_doc(), "Rules for every Pana").splitlines()
                    if line.startswith("8."))
        self.assertIn("Check `refused`, then answer in chat", rule)
        self.assertIn('`"ok": true` covers the call, not each change', rule)
        self.assertIn("same refs", rule)
        self.assertIn("Never resend changes refused as `held` or `locked`", rule)
        self.assertIn("Never say a request is done while anything is still refused", rule)
        self.assertIn("?board=<board id>", rule)

    def test_the_arrow_type_names_anchors_label_and_elbow(self):
        line = next(l for l in part(skill_doc(), "Create: what you can leave out").splitlines()
                    if l.startswith('- `"arrow"`'))
        for words in ("`from_anchor`", "`to_anchor`", '`"bottom"`', "half way along",
                      "steers round its own two elements only"):
            self.assertIn(words, line)

"""pull and sync: board versions, reload, presence and the selection lock
(whiteboard-backend.md, sections 8 and 9)."""
import io
import json
import os
import sys
import time
from contextlib import redirect_stdout
from unittest import mock

from helpers import BACKEND, caller, load_module
from synchelp import SyncCase, create, delete, set_, shape, sticky, textbox
from test_rules import ANA, BEN, EVE, MIA


class VersionsTest(SyncCase):
    def test_an_empty_board_pulls_nothing(self):
        r = self.ok(self.pull(0))
        self.assertEqual((r["version"], r["changes"], r["reload"], r["vote"], r["role"]),
                         (0, [], False, None, "admin"))
        self.assertEqual(self.ok(self.pull(0, who=BEN))["role"], "viewer")
        self.assertEqual(self.ok(self.pull(0, who=MIA))["role"], "owner")

    def test_pull_brings_what_changed_since_with_deletes(self):
        a, b = sticky(), sticky()
        self.ok(self.sync([create(a), create(b)]))
        self.ok(self.sync([set_(a["id"], x=3)], since=1))
        self.ok(self.sync([delete(b["id"])], since=2))
        r = self.ok(self.pull(1, who=ANA))
        self.assertEqual(r["version"], 3)
        self.assertEqual([(c["id"], c["version"], c["deleted"]) for c in r["changes"]],
                         [(a["id"], 2, False), (b["id"], 3, True)])
        self.assertEqual(self.ok(self.pull(3))["changes"], [])

    def test_sync_returns_others_changes_too(self):
        a = sticky()
        self.ok(self.sync([create(a)], who=ANA))
        b = sticky()
        r = self.ok(self.sync([create(b)], since=0, who=MIA))
        self.assertEqual({c["id"] for c in r["changes"]}, {a["id"], b["id"]})

    def test_reload_below_the_floor_or_ahead_of_the_board(self):
        self.ok(self.sync([create(sticky())]))
        with self.db() as conn:
            conn.execute("UPDATE boards SET version = 6, floor_version = 5 WHERE id = ?", (self.board,))
        self.assertTrue(self.ok(self.pull(3))["reload"])
        self.assertFalse(self.ok(self.pull(5))["reload"])
        self.assertTrue(self.ok(self.pull(9))["reload"])

    def test_reload_when_the_reply_is_too_big(self):
        text = {"s": "x" * 9000, "marks": []}
        with self.db() as conn:
            for i in range(200):
                el = sticky(text=text)
                data = {k: v for k, v in el.items() if k not in ("id", "type", "z")}
                data.update({"author": "admin", "author_name": "", "author_via": ""})
                conn.execute("INSERT INTO elements (board_id, id, type, data, z, version, updated_by, "
                             "via, updated_at, deleted) VALUES (?, ?, 'sticky', ?, 'a0', 1, 'admin', '', 0, 0)",
                             (self.board, el["id"], json.dumps(data)))
            conn.execute("UPDATE boards SET version = 1, element_count = 200 WHERE id = ?", (self.board,))
        r = self.ok(self.pull(0))
        self.assertEqual((r["reload"], r["changes"]), (True, []))

    def test_bad_inputs(self):
        self.assertEqual(self.pull("x")["error"], "bad_input")
        self.assertEqual(self.pull(-1)["error"], "bad_input")
        self.assertEqual(self.pull(0, board="nope")["error"], "bad_input")
        self.assertEqual(self.pull(0, presence="{")["error"], "bad_input")
        self.assertEqual(self.pull(0, presence={"holding": ["x"] * 1001})["error"], "bad_input")
        self.assertEqual(self.sync(None, raw="{}")["error"], "bad_input")
        self.assertEqual(self.sync(None, raw="[")["error"], "bad_input")
        self.assertEqual(self.call("sync", "event", payload={
            "board_id": self.board, "since_version": True, "changes": "[]", "presence": ""})["error"],
            "bad_input")

    def test_limits(self):
        r = self.sync(["x"] * 2001)
        self.assertEqual(r["error"], "limit_reached")
        with self.db() as conn:
            conn.execute("UPDATE boards SET element_count = 4999 WHERE id = ?", (self.board,))
        self.ok(self.sync([create(sticky())]))
        r = self.sync([create(sticky())], since=1)
        self.assertEqual(r["error"], "limit_reached")
        self.assertEqual(self.version(), (1, 5000), "the whole call was rolled back")
        r = self.call("pull", params={"board_id": self.board, "since_version": "0",
                                      "presence": "x" * 100001})
        self.assertEqual(r["error"], "too_large")

    def test_roles(self):
        self.assertEqual(self.sync([], who=BEN)["error"], "role_refused")
        self.assertEqual(self.sync([create(shape()), create(textbox())], who=BEN)["error"], "role_refused")
        self.assertEqual(self.pull(0, who=EVE)["error"], "not_member")
        self.ok(self.call("rename_board", "event", payload={"board_id": self.board, "name": "R"}))

    def test_polling_never_writes_seen_at(self):
        self.ok(self.call("list_boards", **ANA))
        with self.db() as conn:
            conn.execute("UPDATE people SET seen_at = 1 WHERE email = 'ana@example.com'")
        self.ok(self.pull(0, who=ANA))
        self.ok(self.sync([create(sticky())], who=ANA))
        self.assertEqual(self.people_row("ana@example.com")[4], 1)


class Clocked(SyncCase):
    """Runs hot.py in this process, with the clock patched, for presence timing."""

    def setUp(self):
        super().setUp()
        self.hot = load_module("whiteboard_hot_test", os.path.join(BACKEND, "hot.py"))
        self.clock = sys.modules["core.clock"]
        # Times in a test are seconds after `base`, well past the files setUp wrote.
        self.base = int(time.time()) + 1000
        self.t = self.base

    def at(self, t, name, who, **fields):
        self.t = self.base + t
        env = {"TRICK_APP_SUPPORT": self.data}
        env.update(caller(**who) if who else caller("owner"))
        pres = fields.get("presence", {"holding": []})
        pres = pres if isinstance(pres, str) else json.dumps(pres)
        if name == "pull":
            env["TRICK_QUERY"] = "pull"
            env.update({"TRICK_PARAM_BOARD_ID": self.board, "TRICK_PARAM_SINCE_VERSION": "0",
                        "TRICK_PARAM_PRESENCE": pres})
        else:
            env["TRICK_EVENT"] = "sync"
            env.update({"TRICK_PAYLOAD_BOARD_ID": json.dumps(self.board),
                        "TRICK_PAYLOAD_SINCE_VERSION": "0",
                        "TRICK_PAYLOAD_CHANGES": json.dumps(json.dumps(fields.get("changes", []))),
                        "TRICK_PAYLOAD_PRESENCE": json.dumps(pres)})
        out = io.StringIO()
        with mock.patch.dict(os.environ, env, clear=True), \
                mock.patch.object(self.clock, "now", lambda: self.t), redirect_stdout(out):
            self.hot.main(["hot.py", name])
        return json.loads(out.getvalue())


class PresenceTest(Clocked):
    def setUp(self):
        super().setUp()
        self.el = sticky()
        self.ok(self.sync([create(self.el)]))
        self.eid = self.el["id"]

    def holding(self, who):
        return {"holding": [self.eid]} if who else {"holding": []}

    def test_others_are_seen_for_ten_seconds_with_hold_times(self):
        self.ok(self.at(100, "pull", ANA, presence={"holding": [self.eid]}))
        r = self.ok(self.at(102, "pull", MIA))
        (ana,) = r["presence"]
        self.assertEqual((ana["caller"], ana["name"], ana["holding"]), ("user_ana", "Ana", {self.eid: self.base + 100}))
        self.assertIn(ana["color"], ("blue", "cyan", "green", "orange", "pink", "purple", "red", "teal", "yellow"))
        self.assertEqual(self.ok(self.at(106, "pull", MIA))["presence"][0]["holding"], {},
                         "a hold older than 5 s is not fresh")
        self.assertEqual(self.ok(self.at(111, "pull", MIA))["presence"], [])
        self.assertNotIn("user_mia", [p["caller"] for p in self.ok(self.at(112, "pull", MIA))["presence"]])

    def test_a_hold_keeps_its_first_time(self):
        self.ok(self.at(100, "pull", ANA, presence={"holding": [self.eid]}))
        self.ok(self.at(103, "pull", ANA, presence={"holding": [self.eid]}))
        self.assertEqual(self.ok(self.at(104, "pull", MIA))["presence"][0]["holding"], {self.eid: self.base + 100})

    def test_a_lapsed_hold_starts_again_from_now(self):
        # Ana holds, then is gone for a minute; Mia takes the sticky meanwhile.
        self.ok(self.at(100, "pull", ANA, presence={"holding": [self.eid]}))
        for t in range(110, 160, 4):  # Mia keeps polling, so her hold stays fresh
            self.ok(self.at(t, "pull", MIA, presence={"holding": [self.eid]}))
        # Ana comes back still holding it: her time is now, so Mia keeps it.
        r = self.ok(self.at(160, "pull", ANA, presence={"holding": [self.eid]}))
        self.assertEqual(r["holding"], {self.eid: self.base + 160})
        self.assertEqual(r["presence"][0]["holding"], {self.eid: self.base + 110})
        hold = {"holding": [self.eid]}
        self.assertEqual(self.ok(self.at(161, "sync", MIA, changes=[set_(self.eid, x=1)], presence=hold))["refused"], [])
        r = self.ok(self.at(161, "sync", ANA, changes=[set_(self.eid, x=2)], presence=hold))
        self.assertEqual(r["refused"][0]["code"], "held")

    def test_a_viewer_holds_nothing(self):
        self.ok(self.at(100, "pull", BEN, presence={"holding": [self.eid]}))
        self.assertEqual(self.ok(self.at(101, "pull", ANA))["presence"][0]["holding"], {})
        r = self.ok(self.at(101, "sync", ANA, changes=[set_(self.eid, x=1)]))
        self.assertEqual(r["refused"], [])

    def test_held_elements_refuse_others(self):
        self.ok(self.at(100, "pull", ANA, presence={"holding": [self.eid]}))
        r = self.ok(self.at(101, "sync", MIA, changes=[set_(self.eid, x=1), delete(self.eid)]))
        self.assertEqual([x["code"] for x in r["refused"]], ["held", "held"])
        r = self.ok(self.at(101, "sync", ANA, changes=[set_(self.eid, x=2)]))
        self.assertEqual(r["refused"], [])
        # Ana stops polling: after 5 s the hold is gone.
        r = self.ok(self.at(106, "sync", MIA, changes=[set_(self.eid, x=3)]))
        self.assertEqual(r["refused"], [])

    def test_the_earlier_hold_wins(self):
        self.ok(self.at(100, "pull", ANA, presence={"holding": [self.eid]}))
        r = self.ok(self.at(101, "pull", MIA, presence={"holding": [self.eid]}))
        self.assertEqual((r["me"], r["holding"]), ("user_mia", {self.eid: self.base + 101}))
        self.assertEqual(r["presence"][0]["holding"], {self.eid: self.base + 100})
        self.assertEqual(self.ok(self.at(102, "sync", MIA, changes=[set_(self.eid, x=1)]))["refused"][0]["code"], "held")
        self.assertEqual(self.ok(self.at(102, "sync", ANA, changes=[set_(self.eid, x=2)]))["refused"], [])

    def test_a_tie_goes_to_the_lower_caller_id(self):
        self.ok(self.at(100, "pull", MIA, presence={"holding": [self.eid]}))
        self.ok(self.at(100, "pull", ANA, presence={"holding": [self.eid]}))
        self.assertEqual(self.ok(self.at(101, "sync", MIA, changes=[set_(self.eid, x=1)]))["refused"][0]["code"], "held")

    def test_an_empty_presence_keeps_the_holding(self):
        self.ok(self.at(100, "pull", ANA, presence={"holding": [self.eid]}))
        self.ok(self.at(102, "pull", ANA, presence=""))
        self.assertEqual(self.ok(self.at(103, "pull", MIA))["presence"][0]["holding"],
                         {self.eid: self.base + 100})

    def test_a_pana_holds_what_it_changed_with_a_note(self):
        r = self.ok(self.at(100, "sync", ANA, changes=[dict(set_(self.eid, x=4), via="pana")],
                            presence={"holding": [], "via": "pana", "note": "moved one sticky"}))
        self.assertEqual(r["changes"][0]["via"], "pana")
        (ana,) = self.ok(self.at(101, "pull", MIA))["presence"]
        self.assertEqual((ana["via"], ana["note"], list(ana["holding"])), ("pana", "moved one sticky", [self.eid]))
        (ana,) = self.ok(self.at(106, "pull", MIA))["presence"]
        self.assertEqual((ana["note"], ana["holding"]), ("", {}))

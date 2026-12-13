"""The shared timer travels with board updates independently of voting and edits."""
from synchelp import SyncCase, create, sticky
from test_rules import ANA, BEN, MIA


class BoardTimerTest(SyncCase):
    def control(self, action, revision, minutes=0, who=BEN):
        return self.ev("update_timer", {"board_id": self.board, "action": action,
                                        "revision": revision, "minutes": minutes}, who)

    def test_viewer_and_editor_share_controls(self):
        before = self.version()
        self.assertEqual(self.ok(self.pull(who=BEN))["timer"]["status"], "idle")
        self.assertTrue(self.ok(self.control("start", 0, 3))["applied"])
        running = self.ok(self.sync([], who=ANA))["timer"]
        self.assertEqual(running["status"], "running")
        self.assertTrue(0 < running["seconds"] <= 180)
        paused = self.ok(self.control("pause", 1, who=ANA))["timer"]
        self.assertEqual(paused["status"], "paused")
        self.assertEqual(self.ok(self.pull(who=BEN))["timer"], paused)
        added = self.ok(self.control("add", 2))["timer"]
        self.assertEqual(added["seconds"], paused["seconds"] + 60)
        self.assertEqual(added["status"], "paused")
        self.assertEqual(self.ok(self.control("resume", 3))["timer"]["status"], "running")
        self.assertEqual(self.ok(self.control("end", 4))["timer"]["status"], "idle")
        self.assertEqual(self.version(), before)

    def test_stale_actions_expiry_and_new_timer(self):
        self.ok(self.control("start", 0, 1))
        self.assertFalse(self.ok(self.control("start", 0, 2, ANA))["applied"])
        self.assertFalse(self.ok(self.control("resume", 1))["applied"])
        with self.db() as conn:
            conn.execute("UPDATE board_timers SET ends_at = 1")
        self.assertEqual(self.ok(self.pull())["timer"]["status"], "finished")
        self.assertFalse(self.ok(self.control("add", 1))["applied"])
        self.assertTrue(self.ok(self.control("start", 1, 60))["applied"])
        self.assertFalse(self.ok(self.control("end", 1))["applied"])
        self.assertLessEqual(self.ok(self.control("add", 2))["timer"]["seconds"], 3600)

    def test_edit_vote_and_duplicate(self):
        self.ok(self.control("start", 0, 5))
        self.ok(self.sync([create(sticky())], who=ANA))
        self.ok(self.ev("start_vote", {"board_id": self.board, "prompt": "Pick", "minutes": 1,
                                       "votes_each": 1}, ANA))
        self.ok(self.control("pause", 1))
        reply = self.ok(self.pull(who=BEN))
        self.assertEqual(reply["timer"]["status"], "paused")
        self.assertEqual(reply["vote"]["prompt"], "Pick")
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.board, "name": "Copy"}, MIA))
        self.assertEqual(self.ok(self.pull(board=copy["board"]["id"], who=MIA))["timer"]["status"], "idle")

    def test_invalid_inputs_and_trash(self):
        for value in [0, -1, 61, True, "3", 1.5]:
            self.assertEqual(self.control("start", 0, value)["error"], "bad_input")
        self.assertEqual(self.control("unknown", 0)["error"], "bad_input")
        self.assertEqual(self.control("start", False, 2)["error"], "bad_input")
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertEqual(self.control("start", 0, 3)["error"], "board_in_trash")

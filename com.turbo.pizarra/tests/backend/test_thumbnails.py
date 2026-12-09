"""Board thumbnails (issue #117, whiteboard-backend.md, section 10, "Thumbnails"):
save_thumbnail's rights, refusals, older saves and clearing saves; get_thumbnails
leaves out what the caller may not see; list_boards and get_board give
thumb_version (get_board: issue #118)."""
import base64
import os

from helpers import BACKEND, load_module
from test_rules import ANA, BEN, EVE, MIA, BoardCase

WEBP = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 24
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 30


def b64(data):
    return base64.b64encode(data).decode("ascii")


class ThumbnailCase(BoardCase):
    def setUp(self):
        super().setUp()
        self.set_version(5)

    def set_version(self, version, board=None):
        with self.db() as conn:
            conn.execute("UPDATE boards SET version = ? WHERE id = ?", (version, board or self.board))

    def save(self, image, version=5, who=None, board=None):
        return self.ev("save_thumbnail", {"board_id": board or self.board, "board_version": version,
                                          "image": image}, who or ANA)

    def get(self, ids, who=None):
        return self.ok(self.call("get_thumbnails", params={"board_ids": ",".join(ids)}, **(who or {})))["thumbnails"]

    def thumb_version(self, who=None, board=None):
        boards = self.ok(self.call("list_boards", **(who or {})))["boards"]
        return {b["id"]: b["thumb_version"] for b in boards}[board or self.board]


class SaveThumbnailTest(ThumbnailCase):
    def test_who_may_save(self):
        self.assertTrue(self.ok(self.save(b64(WEBP), who=ANA))["saved"], "an Editor")
        self.assertTrue(self.ok(self.save(b64(WEBP), who=MIA))["saved"], "the Owner")
        self.assertTrue(self.ok(self.save(b64(WEBP), who={}))["saved"], "the Admin")
        self.assertEqual(self.save(b64(WEBP), who=BEN)["error"], "role_refused", "a Viewer")
        self.assertEqual(self.save(b64(WEBP), who=EVE)["error"], "not_member", "not on the board")

    def test_a_group_manager_of_another_group_may_not(self):
        other = self.ok(self.ev("create_group", {"name": "Ops"}))["group"]["id"]
        self.join("eve@example.com", manager=True, group_id=other)
        self.assertEqual(self.save(b64(WEBP), who=EVE)["error"], "not_member")

    def test_a_group_manager_of_the_boards_group_may(self):
        self.join("eve@example.com", manager=True)
        self.assertTrue(self.ok(self.save(b64(WEBP), who=EVE))["saved"])

    def test_refusals(self):
        big = b"RIFF\x00\x00\x00\x00WEBP" + b"\x00" * (32768 - 11)
        self.assertEqual(self.save(b64(big))["error"], "too_large", "over 32 KB")
        self.assertTrue(self.ok(self.save(b64(big[:32768])))["saved"], "exactly 32 KB")
        self.assertEqual(self.save(b64(b"\x89PNG\r\n\x1a\n" + b"\x00" * 20))["error"], "bad_input", "a PNG")
        self.assertEqual(self.save("not base64!")["error"], "bad_input")
        self.assertEqual(self.save(b64(WEBP), version=6)["error"], "bad_input", "newer than the board")
        self.assertEqual(self.save(b64(WEBP), version=-1)["error"], "bad_input")
        self.assertEqual(self.save(7)["error"], "bad_input")

    def test_webp_and_jpeg_come_back_as_sent(self):
        self.ok(self.save(b64(JPEG)))
        [t] = self.get([self.board], MIA)
        self.assertEqual(t, {"board_id": self.board, "board_version": 5, "type": "image/jpeg", "image": b64(JPEG)})
        self.ok(self.save(b64(WEBP)))
        self.assertEqual(self.get([self.board], MIA)[0]["type"], "image/webp")

    def test_an_older_save_is_ignored(self):
        self.ok(self.save(b64(WEBP), version=5))
        r = self.ok(self.save(b64(JPEG), version=4))
        self.assertEqual((r["saved"], r["thumb_version"]), (False, 5))
        self.assertEqual(self.get([self.board])[0]["image"], b64(WEBP))
        self.assertEqual(self.ok(self.save("", version=3))["saved"], False, "an older clearing save too")
        self.assertEqual(self.thumb_version(), 5)

    def test_an_empty_save_clears(self):
        self.ok(self.save(b64(WEBP), version=4))
        r = self.ok(self.save("", version=5))
        self.assertEqual((r["saved"], r["thumb_version"]), (True, None))
        self.assertEqual(self.get([self.board]), [])
        self.assertIsNone(self.thumb_version())

    def test_a_board_in_trash_is_refused(self):
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertEqual(self.save(b64(WEBP))["error"], "board_in_trash")


class GetThumbnailsTest(ThumbnailCase):
    def setUp(self):
        super().setUp()
        self.ok(self.save(b64(WEBP)))
        self.other = self.ok(self.call("create_board", "event", payload={"name": "Mine"}, **MIA))["board"]["id"]
        self.set_version(2, self.other)
        self.ok(self.save(b64(JPEG), version=2, who=MIA, board=self.other))

    def test_only_the_boards_the_caller_may_see(self):
        both = [self.board, self.other]
        self.assertEqual({t["board_id"] for t in self.get(both, MIA)}, set(both))
        self.assertEqual({t["board_id"] for t in self.get(both, ANA)}, {self.board}, "not a Member of Mine")
        self.assertEqual(self.get(both, EVE), [])
        self.assertEqual({t["board_id"] for t in self.get(both)}, set(both), "the Admin sees every board")

    def test_a_group_manager_sees_the_groups_boards(self):
        self.join("eve@example.com", manager=True)
        self.assertEqual({t["board_id"] for t in self.get([self.board, self.other], EVE)},
                         {self.board, self.other})

    def test_unknown_malformed_and_repeated_ids_are_left_out(self):
        got = self.get([self.board, "Z" * 16, "nope", self.board], ANA)
        self.assertEqual([t["board_id"] for t in got], [self.board])
        self.assertEqual(self.get([]), [])

    def test_boards_in_trash_are_left_out(self):
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertEqual(self.get([self.board], MIA), [])

    def test_at_most_twenty_ids(self):
        r = self.call("get_thumbnails", params={"board_ids": ",".join(["Z" * 16] * 21)})
        self.assertEqual(r["error"], "bad_input")
        self.ok(self.call("get_thumbnails", params={"board_ids": ",".join(["Z" * 16] * 20)}))

    def test_list_boards_gives_thumb_version(self):
        self.assertEqual(self.thumb_version(ANA), 5)
        self.assertEqual(self.thumb_version(MIA, self.other), 2)
        fresh = self.ok(self.call("create_board", "event", payload={"name": "New"}, **MIA))["board"]
        self.assertIsNone(fresh["thumb_version"])
        self.assertIsNone(self.thumb_version(MIA, fresh["id"]))

    def test_get_board_gives_thumb_version(self):
        # Issue #118: the board screen skips a redraw that is not out of date.
        page = lambda board: self.ok(self.call("get_board", params={"board_id": board, "cursor": ""}, **MIA))
        self.assertEqual(page(self.board)["thumb_version"], 5)
        self.assertEqual(page(self.other)["thumb_version"], 2)
        self.ok(self.save("", version=2, who=MIA, board=self.other))
        self.assertIsNone(page(self.other)["thumb_version"])

    def test_the_final_delete_removes_the_picture(self):
        with self.db() as conn:
            conn.execute("PRAGMA foreign_keys = ON")
            conn.execute("DELETE FROM members WHERE board_id = ?", (self.board,))
            conn.execute("DELETE FROM boards WHERE id = ?", (self.board,))
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM thumbnails WHERE board_id = ?",
                                          (self.board,)).fetchone()[0], 0)


class CardMembersScopeTest(BoardCase):
    """list_boards reads only the Members of the boards a guest may see (#123 review)."""

    def test_a_guest_reads_only_their_boards_members(self):
        app = load_module("whiteboard_app_scope", os.path.join(BACKEND, "app.py"))
        other = self.ok(self.call("create_board", "event", payload={"name": "Mine"}, **MIA))["board"]["id"]
        with self.db() as conn:
            rows = conn.execute(app.CARD_MEMBERS + " AND " + app.GUEST_SEES,
                                {"p": self.pid("ana@example.com")}).fetchall()
            self.assertEqual({r[0] for r in rows}, {self.board})
            rows = conn.execute(app.CARD_MEMBERS + " AND " + app.GUEST_SEES,
                                {"p": self.pid("mia@example.com")}).fetchall()
            self.assertEqual({r[0] for r in rows}, {self.board, other})

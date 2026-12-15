"""Voting (whiteboard-backend.md, section 10, "Voting"; whiteboard-product.md, 6.14),
through scripts/run.sh: rounds, who may start and end them, votes and votes left,
hidden totals, votes given back on delete, a refused Pana, that no answer
ever names a voter, and the board read-only while a round runs (#169), with its
5-second grace window. The minimum role of each call is in test_rules too."""
import base64
import json
import os

from synchelp import SyncCase, arrow, create, delete, set_, shape, sticky, textbox
from test_rules import ADA, ANA, BEN, CY, EVE, MIA

ADMIN = {}
VOTERS = ("user_mia", "user_ana", "user_ben", "admin")


class VoteCase(SyncCase):
    def setUp(self):
        super().setUp()
        self.a, self.b, self.c = sticky(), shape(), textbox()
        self.ok(self.sync([create(self.a), create(self.b), create(self.c)], who=MIA))

    def start(self, who=ANA, prompt="Which ideas first?", each=3, minutes=0):
        return self.ev("start_vote", {"board_id": self.board, "prompt": prompt, "votes_each": each,
                                      "minutes": minutes}, who)

    def vote(self, el, who, delta=1, via=""):
        return self.ev("vote", {"board_id": self.board, "element_id": el, "delta": delta, "via": via}, who)

    def end(self, who=ANA):
        return self.ev("end_vote", {"board_id": self.board}, who)

    def clear(self, who=ANA):
        return self.ev("clear_vote_results", {"board_id": self.board}, who)

    def state(self, who):
        return self.ok(self.pull(0, who=who))["vote"]

    def here(self, who):
        """Puts a presence file of who on the board (a pull with presence writes one)."""
        self.ok(self.pull(0, who=who, presence={"holding": []}))

    def leave(self, caller_id):
        """Removes caller_id's presence file: they are no longer on the board."""
        folder = os.path.join(self.data, "presence", self.board)
        for name in (caller_id + ".json",):
            path = os.path.join(folder, name)
            if os.path.exists(path):
                os.remove(path)

    def past(self, who=ANA):
        return self.ok(self.call("list_votes", params={"board_id": self.board}, **who))["votes"]

    def show(self, round_id, who=ANA):
        return self.ev("show_vote_results", {"board_id": self.board, "round_id": round_id}, who)

    def in_grace(self):
        """The stubbed clock: the running round started just now, so sync is
        still in the grace window however slow the earlier calls were."""
        with self.db() as conn:
            conn.execute("UPDATE vote_rounds SET started_at = CAST(strftime('%s', 'now') AS INTEGER)")

    def grace_over(self):
        """The stubbed clock: the round started long ago, past the grace window."""
        with self.db() as conn:
            conn.execute("UPDATE vote_rounds SET started_at = started_at - 1000")


class RoundTest(VoteCase):
    def test_no_round_means_no_vote_object(self):
        self.assertIsNone(self.state(BEN))
        self.assertIsNone(self.ok(self.sync([], who=ANA))["vote"])

    def test_a_round_runs_for_everyone_with_their_own_votes(self):
        r = self.ok(self.start(ANA, " Which ideas first? ", 5))["vote"]
        self.assertEqual(r["prompt"], "Which ideas first?")
        self.assertEqual((r["votes_each"], r["left"], r["mine"], r["can_end"]), (5, 5, {}, True))
        for who in (MIA, BEN, ADMIN):
            v = self.state(who)
            self.assertEqual((v["id"], v["votes_each"], v["left"], v["mine"]), (r["id"], 5, 5, {}))
        # Someone who opens the board late gets all their votes.
        self.assertEqual(self.state(BEN)["left"], 5)

    def test_the_starter_is_named(self):
        self.ok(self.ev("set_my_name", {"display_name": "Ana"}, ANA))
        self.ok(self.start(ANA))
        self.assertEqual(self.state(BEN)["started_by_name"], "Ana")
        self.ok(self.end(ANA))
        self.ok(self.ev("set_admin_name", {"display_name": "Juan"}))
        self.ok(self.start(ADMIN))
        self.assertEqual(self.state(BEN)["started_by_name"], "Juan")

    def test_one_round_at_a_time(self):
        self.ok(self.start(ANA))
        self.assertEqual(self.start(MIA)["error"], "vote_running")

    def test_inputs_are_checked(self):
        for prompt, each, code in (("x" * 201, 3, "too_large"), (None, 3, "bad_input"),
                                   ("Ok", 0, "bad_input"), ("Ok", 21, "bad_input"), ("Ok", True, "bad_input"),
                                   ("Ok", 2.5, "bad_input"), ("Ok", "3", "bad_input")):
            with self.subTest(prompt=str(prompt)[:10], each=each):
                self.assertEqual(self.start(ANA, prompt, each).get("error"), code)
        self.ok(self.start(ANA, "x" * 200, 20))

    def test_a_viewer_cannot_start_or_clear(self):
        self.assertEqual(self.start(BEN)["error"], "role_refused")
        self.ok(self.start(ANA))
        self.ok(self.end(ANA))
        self.assertEqual(self.clear(BEN)["error"], "role_refused")

    def test_a_question_is_optional(self):
        r = self.ok(self.start(ANA, "   "))["vote"]
        self.assertEqual(r["prompt"], "")
        self.ok(self.end(ANA))
        self.assertEqual(self.state(BEN)["prompt"], "")

    def test_who_may_end_a_round(self):
        # Ana (an editor) started it: only Ana while she is here (#210).
        self.ok(self.start(ANA))
        self.here(ANA)
        for who in (MIA, ADMIN, BEN):
            with self.subTest(who=who.get("email", "admin")):
                self.assertFalse(self.state(who)["can_end"])
                self.assertEqual(self.end(who)["error"], "role_refused")
        self.assertTrue(self.state(ANA)["can_end"])
        self.ok(self.end(ANA))
        # Once Ana has left, Mia (the owner) and the admin may end it, Ben not.
        for who in (MIA, ADMIN):
            with self.subTest(who=who.get("email", "admin"), left=True):
                self.ok(self.start(ANA))
                self.leave("user_ana")
                self.assertFalse(self.state(BEN)["can_end"])
                self.assertTrue(self.state(who)["can_end"])
                self.assertEqual(self.end(BEN)["error"], "role_refused")
                self.ok(self.end(who))
        # Another editor who did not start it may not.
        self.add("cy@example.com", "editor")
        cy = {"role": "guest", "email": "cy@example.com", "caller_id": "user_cy"}
        self.ok(self.start(ANA))
        self.assertFalse(self.state(cy)["can_end"])
        self.assertEqual(self.end(cy)["error"], "role_refused")
        self.assertEqual(self.end(EVE)["error"], "not_member")

    def test_a_starter_on_the_phone_view_only_counts_as_away(self):
        # The phone view cannot end a round, so it must not keep others from it.
        self.ok(self.start(ANA, minutes=0))
        self.leave("user_ana")
        self.ok(self.pull(0, who=ANA, presence={"holding": [], "phone": True}))
        self.assertTrue(self.state(MIA)["can_end"])
        self.ok(self.end(MIA))

    def test_ending_twice_is_no_vote(self):
        self.ok(self.start(ANA))
        self.ok(self.end(ANA))
        self.assertEqual(self.end(ANA)["error"], "no_vote")

    def test_who_can_end_hears_who_still_has_votes(self):
        self.ok(self.ev("set_my_name", {"display_name": "Benito"}, BEN))
        self.ok(self.start(ANA, each=1))
        for who in (ANA, MIA, BEN):
            self.here(who)
        self.ok(self.vote(self.a["id"], MIA))
        v = self.state(ANA)
        self.assertEqual(v["here"], 3)
        self.assertEqual(len(v["waiting"]), 2)
        self.assertIn("Benito", v["waiting"])
        # Nobody else hears it: not even who voted.
        for who in (MIA, BEN):
            self.assertNotIn("waiting", self.state(who))
            self.assertNotIn("here", self.state(who))

    def test_a_new_round_keeps_the_old_one_as_a_past_vote(self):
        first = self.ok(self.start(ANA))["vote"]["id"]
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.end(ANA))
        second = self.ok(self.start(MIA))["vote"]
        self.assertNotEqual(second["id"], first)
        self.assertEqual(self.state(BEN)["mine"], {})
        past = self.past(BEN)
        self.assertEqual([p["id"] for p in past], [first])
        self.assertEqual(past[0]["totals"], {self.a["id"]: 1})
        self.assertEqual((past[0]["people"], past[0]["votes"], past[0]["end_reason"]), (1, 1, "person"))
        self.assertFalse(past[0]["shown"])

    def test_voting_does_not_move_the_board_version(self):
        before = self.version()
        self.ok(self.start(ANA))
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.end(ANA))
        self.ok(self.clear(ANA))
        self.assertEqual(self.version(), before)

    def test_a_board_in_trash_refuses_voting(self):
        self.ok(self.start(ANA))
        self.ok(self.end(ANA))
        self.ok(self.ev("delete_board", {"board_id": self.board}, MIA))
        self.assertEqual(self.vote(self.a["id"], BEN)["error"], "board_in_trash")
        self.assertEqual(self.start(ANA)["error"], "board_in_trash")

    def test_duplicating_does_not_copy_the_round(self):
        self.ok(self.start(ANA))
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.board, "name": "Copy"}, MIA))["board"]
        self.assertIsNone(self.ok(self.pull(0, who=MIA, board=copy["id"]))["vote"])


class TimerTest(VoteCase):
    """A round with a time limit ends by itself (step 14)."""

    def run_out(self):
        # The time runs out: move the round's end into the past.
        with self.db() as conn:
            conn.execute("UPDATE vote_rounds SET ends_at = ends_at - 1000")

    def test_no_time_limit_by_zero(self):
        r = self.ok(self.start(ANA))["vote"]
        self.assertIsNone(r["ends_in"])
        with self.db() as conn:
            self.assertIsNone(conn.execute("SELECT ends_at FROM vote_rounds").fetchone()[0])

    def test_a_timed_round_says_how_long_it_has(self):
        r = self.ok(self.start(ANA, minutes=3))["vote"]
        self.assertTrue(175 <= r["ends_in"] <= 180, r["ends_in"])
        for who in (MIA, BEN, ADMIN):
            self.assertTrue(175 <= self.state(who)["ends_in"] <= 180)

    def test_minutes_are_checked(self):
        for minutes in (-1, 61, 2.5, True, "3", None):
            with self.subTest(minutes=minutes):
                self.assertEqual(self.start(ANA, minutes=minutes).get("error"), "bad_input")
        self.ok(self.start(ANA, minutes=60))

    def test_the_round_ends_by_itself_and_shows_totals(self):
        self.ok(self.start(ANA, minutes=1))
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.vote(self.a["id"], MIA))
        self.run_out()
        for who in (ANA, BEN, ADMIN):
            v = self.state(who)
            self.assertEqual((v["ended"], v["totals"]), (True, {self.a["id"]: 2}))
        self.assertEqual(self.vote(self.b["id"], BEN)["error"], "no_vote")
        self.assertEqual(self.end(ANA)["error"], "no_vote")
        self.ok(self.clear(ANA))
        self.assertIsNone(self.state(BEN))

    def test_pull_writes_nothing_when_time_runs_out(self):
        self.ok(self.start(ANA, minutes=1))
        self.run_out()
        self.state(BEN)
        with self.db() as conn:
            self.assertIsNone(conn.execute("SELECT ended_at FROM vote_rounds").fetchone()[0])

    def test_a_new_round_can_start_after_time_runs_out(self):
        first = self.ok(self.start(ANA, minutes=1))["vote"]["id"]
        self.run_out()
        second = self.ok(self.start(MIA, minutes=2))["vote"]
        self.assertNotEqual(second["id"], first)
        self.assertFalse(second.get("ended"))

    def test_a_timed_round_can_be_ended_early(self):
        self.ok(self.start(ANA, minutes=5))
        self.assertTrue(self.ok(self.end(MIA))["vote"]["ended"])


class VotingTest(VoteCase):
    def test_votes_and_votes_left(self):
        self.ok(self.start(ANA, each=3))
        v = self.ok(self.vote(self.a["id"], BEN))["vote"]
        self.assertEqual((v["mine"], v["left"]), ({self.a["id"]: 1}, 2))
        v = self.ok(self.vote(self.a["id"], BEN))["vote"]
        self.assertEqual((v["mine"], v["left"]), ({self.a["id"]: 2}, 1))
        v = self.ok(self.vote(self.c["id"], BEN))["vote"]
        self.assertEqual(v["left"], 0)
        self.assertEqual(self.vote(self.b["id"], BEN)["error"], "no_votes_left")
        # Taking one back frees it.
        v = self.ok(self.vote(self.a["id"], BEN, -1))["vote"]
        self.assertEqual((v["mine"], v["left"]), ({self.a["id"]: 1, self.c["id"]: 1}, 1))
        v = self.ok(self.vote(self.a["id"], BEN, -1))["vote"]
        self.assertEqual(v["mine"], {self.c["id"]: 1})
        # Taking back where there is none does nothing.
        v = self.ok(self.vote(self.a["id"], BEN, -1))["vote"]
        self.assertEqual((v["mine"], v["left"]), ({self.c["id"]: 1}, 2))

    def test_every_role_votes_viewers_included(self):
        self.ok(self.start(ANA))
        for who in (MIA, ANA, BEN, ADMIN):
            with self.subTest(who=who.get("email", "admin")):
                self.ok(self.vote(self.b["id"], who))
        self.assertEqual(self.vote(self.b["id"], EVE)["error"], "not_member")

    def test_a_pana_vote_is_refused(self):
        self.ok(self.start(ANA))
        r = self.vote(self.a["id"], ANA, via="pana")
        self.assertEqual(r["error"], "role_refused")
        self.assertEqual(self.state(ANA)["mine"], {})
        self.assertEqual(self.vote(self.a["id"], ANA, via="robot")["error"], "bad_input")

    def test_a_pana_may_start_and_end_a_round(self):
        # Start and end are not votes: a Pana does them as its person (6.9).
        self.ok(self.start(ANA))
        self.ok(self.end(ANA))

    def test_what_can_get_votes(self):
        ar = arrow()
        gone = sticky()
        self.ok(self.sync([create(ar), create(gone)], since=1, who=MIA))
        self.ok(self.sync([delete(gone["id"])], since=2, who=MIA))
        shapes = [shape(type_=t) for t in ("rect", "ellipse", "diamond")]
        self.ok(self.sync([create(s) for s in shapes], who=MIA))
        self.ok(self.start(ANA, each=20))
        for s in shapes:
            self.ok(self.vote(s["id"], BEN))
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.vote(self.c["id"], BEN))
        for el in (ar["id"], gone["id"], "st" + "9" * 18):
            with self.subTest(el=el):
                self.assertEqual(self.vote(el, BEN)["error"], "not_votable")

    def test_locked_and_held_elements_get_votes(self):
        self.ok(self.sync([{"op": "set", "id": self.a["id"], "fields": {"locked": True}}], who=MIA))
        self.ok(self.sync([], who=ANA, presence={"holding": [self.b["id"]], "via": ""}))
        self.ok(self.start(ANA))
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.vote(self.b["id"], BEN))

    def test_inputs_are_checked(self):
        self.ok(self.start(ANA))
        for el, delta, code in (("short", 1, "bad_input"), (self.a["id"], 2, "bad_input"),
                                (self.a["id"], 0, "bad_input"), (self.a["id"], True, "bad_input"),
                                (self.a["id"], "1", "bad_input"), (7, 1, "bad_input")):
            with self.subTest(el=el, delta=delta):
                self.assertEqual(self.vote(el, BEN, delta).get("error"), code)

    def test_no_vote_without_a_running_round(self):
        self.assertEqual(self.vote(self.a["id"], BEN)["error"], "no_vote")
        self.ok(self.start(ANA))
        self.ok(self.end(ANA))
        self.assertEqual(self.vote(self.a["id"], BEN)["error"], "no_vote")


class HiddenTotalsTest(VoteCase):
    def test_totals_only_after_the_end(self):
        self.ok(self.start(ANA, each=3))
        for who, el in ((BEN, self.a), (BEN, self.a), (MIA, self.a), (MIA, self.b), (ADMIN, self.c)):
            self.ok(self.vote(el["id"], who))
        # While it runs, each person sees only their own votes; nobody sees totals.
        self.assertEqual(self.state(BEN)["mine"], {self.a["id"]: 2})
        self.assertEqual(self.state(MIA)["mine"], {self.a["id"]: 1, self.b["id"]: 1})
        self.assertEqual(self.state(ANA)["mine"], {})
        self.assertNotIn("totals", self.state(ADMIN))
        v = self.ok(self.end(ANA))["vote"]
        totals = {self.a["id"]: 3, self.b["id"]: 1, self.c["id"]: 1}
        self.assertEqual(v, {"id": v["id"], "prompt": "Which ideas first?", "ended": True, "totals": totals,
                             "votes_each": 3, "people": 3, "votes": 5, "started_at": v["started_at"],
                             "ended_at": v["ended_at"], "end_reason": "person"})
        for who in (MIA, ANA, BEN, ADMIN):
            self.assertEqual(self.state(who), v)
        self.assertEqual(self.ok(self.sync([], who=ANA))["vote"], v)

    def test_results_stay_until_cleared(self):
        self.ok(self.start(ANA))
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.end(ANA))
        self.assertEqual(self.ok(self.clear(MIA))["vote"], None)
        self.assertIsNone(self.state(BEN))
        self.ok(self.clear(MIA))  # again: nothing to clear, still fine
        # A running round is not cleared.
        self.ok(self.start(ANA))
        self.assertIsNotNone(self.ok(self.clear(ANA))["vote"])

    def test_no_answer_ever_names_a_voter(self):
        self.ok(self.ev("set_my_name", {"display_name": "Benito"}, BEN))
        self.ok(self.start(MIA))
        replies = [self.ok(self.vote(self.a["id"], who)) for who in (BEN, MIA, ADMIN)]
        replies += [self.ok(self.pull(0, who=who)) for who in (MIA, ANA, BEN, ADMIN)]
        replies.append(self.ok(self.sync([], who=ANA)))
        replies.append(self.ok(self.end(MIA)))
        replies += [self.ok(self.pull(0, who=who)) for who in (MIA, ANA, BEN, ADMIN)]
        for r in replies:
            text = json.dumps(r["vote"])
            for secret in VOTERS + ("Benito",):
                self.assertNotIn(secret, text)

    def test_the_owner_and_admin_see_only_their_own_while_it_runs(self):
        self.ok(self.start(ANA))
        self.ok(self.vote(self.a["id"], BEN))
        self.assertEqual(self.state(MIA)["mine"], {})
        self.assertEqual(self.state(ADMIN)["mine"], {})


class DeleteTest(VoteCase):
    def test_a_deleted_element_gives_its_votes_back(self):
        self.ok(self.start(ANA, each=2))
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.vote(self.a["id"], BEN))
        self.assertEqual(self.vote(self.b["id"], BEN)["error"], "no_votes_left")
        # Only in the grace window: a change made before its author saw the round.
        self.in_grace()
        self.ok(self.sync([delete(self.a["id"])], since=1, who=MIA))
        v = self.state(BEN)
        self.assertEqual((v["mine"], v["left"]), ({}, 2))
        self.ok(self.vote(self.b["id"], BEN))
        # An undo that brings the element back does not bring the votes back.
        self.in_grace()
        self.ok(self.sync([create(self.a)], since=2, who=MIA))
        self.assertEqual(self.state(BEN)["mine"], {self.b["id"]: 1})
        self.ok(self.end(ANA))
        self.assertEqual(self.state(BEN)["totals"], {self.b["id"]: 1})

    def test_totals_count_live_elements_only(self):
        self.ok(self.start(ANA))
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.vote(self.b["id"], BEN))
        self.ok(self.end(ANA))
        self.ok(self.sync([delete(self.a["id"])], since=1, who=MIA))
        self.assertEqual(self.state(BEN)["totals"], {self.b["id"]: 1})


class AutoEndTest(VoteCase):
    """Everyone here used all their votes: the round ends VOTE_GRACE_SECONDS later."""

    def grace_passes(self):
        with self.db() as conn:
            conn.execute("UPDATE vote_rounds SET all_voted_at = all_voted_at - 1000 "
                         "WHERE all_voted_at IS NOT NULL")

    def test_the_round_ends_a_little_after_everyone_here_used_their_votes(self):
        self.ok(self.start(ANA, each=1))
        self.ok(self.sync([], who=ANA))
        self.ok(self.sync([], who=MIA))
        self.ok(self.vote(self.a["id"], MIA))
        self.grace_passes()
        self.assertFalse(self.state(MIA).get("ended", False))
        v = self.ok(self.vote(self.b["id"], ANA))["vote"]
        self.assertFalse(v.get("ended", False), "the last vote can still be moved")
        self.assertLessEqual(v["closing_in"], 10)
        self.assertIsNone(v["ends_in"], "an untimed round shows no timer")
        self.grace_passes()
        v = self.state(ANA)
        self.assertTrue(v["ended"])
        self.assertEqual(v["totals"], {self.a["id"]: 1, self.b["id"]: 1})

    def test_taking_a_vote_back_keeps_the_round_open(self):
        self.ok(self.start(ANA, each=1))
        self.ok(self.sync([], who=MIA))
        self.ok(self.vote(self.a["id"], MIA))
        self.ok(self.vote(self.a["id"], ANA))
        self.ok(self.vote(self.a["id"], ANA, delta=-1))
        self.grace_passes()
        self.assertFalse(self.state(MIA).get("ended", False))
        self.ok(self.vote(self.b["id"], ANA))
        self.grace_passes()
        self.assertTrue(self.state(MIA)["ended"])

    def test_a_deleted_element_gives_votes_back_and_keeps_the_round_open(self):
        self.ok(self.start(ANA, each=1))
        self.ok(self.vote(self.b["id"], MIA))
        self.ok(self.vote(self.a["id"], ANA))
        self.assertIsNotNone(self.state(ANA)["closing_in"])
        self.in_grace()
        self.ok(self.sync([delete(self.a["id"])], since=1, who=MIA))
        self.grace_passes()
        v = self.state(ANA)
        self.assertFalse(v.get("ended", False))
        self.assertIsNone(v["closing_in"])

    def test_a_person_whose_pana_wrote_last_still_counts(self):
        self.ok(self.start(ANA, each=1))
        self.ok(self.sync([], who=MIA, presence={"holding": [], "via": "pana"}))
        self.ok(self.vote(self.a["id"], ANA))
        self.grace_passes()
        self.assertFalse(self.state(ANA).get("ended", False))

    def test_a_phone_viewer_does_not_hold_the_round_open(self):
        self.ok(self.start(ANA, each=1))
        self.ok(self.pull(0, who=MIA, presence={"holding": [], "phone": True}))
        self.ok(self.vote(self.a["id"], ANA))
        self.grace_passes()
        self.assertTrue(self.state(ANA)["ended"])


class PastVotesTest(VoteCase):
    """Past votes (#216): a board keeps its ended rounds, totals only."""

    def round_(self, prompt, votes=()):
        r = self.ok(self.start(ANA, prompt))["vote"]["id"]
        for el, who in votes:
            self.ok(self.vote(el["id"], who))
        self.ok(self.end(ANA))
        return r

    def test_past_votes_newest_first_with_totals_only(self):
        first = self.round_("First", ((self.a, BEN), (self.b, MIA)))
        second = self.round_("Second", ((self.c, BEN),))
        past = self.past(BEN)
        self.assertEqual([p["id"] for p in past], [second, first])
        self.assertEqual(past[1]["totals"], {self.a["id"]: 1, self.b["id"]: 1})
        self.assertEqual([p["shown"] for p in past], [True, False])
        self.assertEqual(set(past[0]), {"id", "prompt", "ended", "totals", "votes_each", "people", "votes",
                                        "started_at", "ended_at", "end_reason", "shown"})
        self.assertNotIn("user_ben", json.dumps(past))

    def test_a_running_round_is_not_listed(self):
        self.round_("First")
        self.ok(self.start(ANA, "Now"))
        self.assertEqual([p["prompt"] for p in self.past()], ["First"])

    def test_show_puts_a_past_round_back_on_the_board(self):
        first = self.round_("First", ((self.a, BEN),))
        self.round_("Second", ((self.b, BEN),))
        v = self.ok(self.show(first, MIA))["vote"]
        self.assertEqual((v["id"], v["totals"]), (first, {self.a["id"]: 1}))
        self.assertEqual(self.state(BEN)["id"], first)
        self.assertEqual([p["shown"] for p in self.past()], [False, True])
        # Clearing takes it off the board, but keeps it as a past vote.
        self.assertIsNone(self.ok(self.clear(ANA))["vote"])
        self.assertIsNone(self.state(BEN))
        self.assertEqual(len(self.past()), 2)

    def test_show_is_checked(self):
        first = self.round_("First")
        self.assertEqual(self.show(first, BEN)["error"], "role_refused")
        self.assertEqual(self.show("nope", ANA)["error"], "not_found")
        self.assertEqual(self.show("", ANA)["error"], "bad_input")
        self.ok(self.start(ANA, "Now"))
        self.assertEqual(self.show(first, ANA)["error"], "vote_running")

    def test_how_each_round_ended(self):
        # By the time limit, before anything is written, then once written.
        self.ok(self.start(ANA, "Timed", minutes=1))
        with self.db() as conn:
            conn.execute("UPDATE vote_rounds SET ends_at = ends_at - 120")
        self.assertEqual(self.past()[0]["end_reason"], "time")
        self.assertEqual(self.state(BEN)["end_reason"], "time")
        with self.db() as conn:
            self.assertIsNone(conn.execute("SELECT ended_at FROM vote_rounds").fetchone()[0],
                              "list_votes and pull write nothing")
        self.ok(self.start(ANA, "Everyone voted", each=1))
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT end_reason FROM vote_rounds WHERE prompt = 'Timed'")
                             .fetchone()[0], "time")
        for caller_id in ("user_ben", "user_mia", "admin"):
            self.leave(caller_id)
        self.here(ANA)
        self.ok(self.vote(self.a["id"], ANA))
        with self.db() as conn:
            conn.execute("UPDATE vote_rounds SET all_voted_at = all_voted_at - 1000 WHERE all_voted_at IS NOT NULL")
        self.assertEqual([p["end_reason"] for p in self.past()], ["all_voted", "time"])

    def test_a_board_keeps_its_last_fifty(self):
        with self.db() as conn:
            for i in range(55):
                conn.execute("INSERT INTO vote_rounds (id, board_id, prompt, votes_each, started_by, started_at, "
                             "ended_at, cleared, end_reason) VALUES (?, ?, ?, 3, 'user_ana', ?, ?, 1, 'person')",
                             ("old%02d" % i, self.board, "Old %d" % i, 1000 + i, 1001 + i))
                conn.execute("INSERT INTO votes (round_id, voter, element_id, count) VALUES (?, 'user_ben', ?, 1)",
                             ("old%02d" % i, self.a["id"]))
        self.ok(self.start(ANA, "New"))
        past = self.past()
        self.assertEqual(len(past), 49, "49 past rounds and the running one make 50")
        self.assertEqual(past[-1]["id"], "old06")
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM votes").fetchone()[0], 49)

    def test_deleted_ideas_do_not_count_in_past_votes(self):
        self.round_("First", ((self.a, BEN), (self.b, BEN)))
        self.ok(self.sync([delete(self.a["id"])], since=1, who=MIA))
        self.assertEqual(self.past()[0]["totals"], {self.b["id"]: 1})


PNG_THUMB = base64.b64encode(b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 24).decode("ascii")
HOST = {}
# The five kinds of caller the rule names: no exception for any of them.
ACTORS = (("an Editor", ANA), ("the Owner", MIA), ("an Admin", ADA), ("the Host", HOST))


class ReadOnlyTest(VoteCase):
    """While a round runs the board is read-only for everyone (#169): element
    changes after the 5-second grace window, and the board-level calls, answer
    vote_running and change nothing."""

    def setUp(self):
        super().setUp()
        self.ok(self.call("list_boards", **ADA))
        self.ok(self.ev("set_admin", {"person_id": self.pid("ada@example.com"), "admin": True}))
        self.design = self.group("Design")

    def snapshot(self):
        with self.db() as conn:
            return (conn.execute("SELECT name, deleted_at, group_id, version, element_count FROM boards "
                                 "WHERE id = ?", (self.board,)).fetchone(),
                    sorted(conn.execute("SELECT person_id, role FROM members WHERE board_id = ?",
                                        (self.board,)).fetchall()),
                    sorted(conn.execute("SELECT id, data, deleted FROM elements WHERE board_id = ?",
                                        (self.board,)).fetchall()))

    def board_calls(self, who):
        """Each board-level call that a round blocks, with valid inputs."""
        b = self.board
        ev = lambda n, p: self.ev(n, dict(p, board_id=b), who)  # noqa: E731
        return {
            "rename_board": lambda: ev("rename_board", {"name": "Renamed"}),
            "set_member": lambda: ev("set_member", {"person_id": self.pid("cy@example.com"), "role": "editor"}),
            "add_circle_member": lambda: ev("add_circle_member", {"circle_key": "c" * 16, "role": "editor"}),
            "remove_member": lambda: ev("remove_member", {"person_id": self.pid("ana@example.com")}),
            "set_board_group": lambda: ev("set_board_group", {"group_id": self.design, "group_role": ""}),
            "delete_board": lambda: ev("delete_board", {}),
        }

    def changes(self, n=0):
        return [set_(self.a["id"], text={"s": "Changed %d" % n, "marks": []}), delete(self.c["id"])]

    def test_every_change_is_refused_for_everyone_after_the_grace_window(self):
        self.ok(self.start(ANA))
        self.grace_over()
        before = self.snapshot()
        for label, who in ACTORS:
            with self.subTest(who=label, call="sync"):
                r = self.sync(self.changes(), who=who)
                self.assertEqual(r.get("error"), "vote_running", r)
                self.assertIn("cannot change until it ends", r["detail"])
            with self.subTest(who=label, call="sync via pana"):
                r = self.sync([dict(c, via="pana") for c in self.changes()], who=who,
                              presence={"holding": [], "via": "pana", "note": "x", "name": "Pana"})
                self.assertEqual(r.get("error"), "vote_running", r)
            if who is ANA:
                continue  # an Editor has no board-level calls: role_refused wins
            for name, call in self.board_calls(who).items():
                with self.subTest(who=label, call=name):
                    r = call()
                    self.assertEqual(r.get("error"), "vote_running", r)
        self.assertEqual(self.snapshot(), before)

    def test_the_role_check_comes_first(self):
        self.ok(self.start(ANA))
        self.grace_over()
        for name, call in self.board_calls(ANA).items():
            with self.subTest(call=name):
                self.assertEqual(call()["error"], "role_refused")
        self.assertEqual(self.sync(self.changes(), who=BEN)["error"], "role_refused")
        self.assertEqual(self.sync(self.changes(), who=EVE)["error"], "not_member")

    def test_the_starter_has_no_exception(self):
        self.ok(self.start(MIA))
        self.grace_over()
        self.assertEqual(self.sync(self.changes(), who=MIA)["error"], "vote_running")
        self.assertEqual(self.board_calls(MIA)["rename_board"]()["error"], "vote_running")

    def test_a_second_start_still_says_already_running(self):
        self.ok(self.start(ANA))
        r = self.start(MIA)
        self.assertEqual(r["error"], "vote_running")
        self.assertIn("already running", r["detail"])

    def test_the_grace_window_takes_element_changes(self):
        self.ok(self.start(ANA))
        self.in_grace()
        r = self.ok(self.sync(self.changes(), who=MIA))
        self.assertEqual(r["refused"], [])
        with self.db() as conn:
            data = json.loads(conn.execute("SELECT data FROM elements WHERE id = ?", (self.a["id"],)).fetchone()[0])
            self.assertEqual(data["text"]["s"], "Changed 0")
        # The board-level calls have no grace window.
        self.assertEqual(self.board_calls(MIA)["rename_board"]()["error"], "vote_running")
        # Past the 5 seconds, the next change is refused.
        with self.db() as conn:
            conn.execute("UPDATE vote_rounds SET started_at = started_at - 6")
        self.assertEqual(self.sync(self.changes(1), who=MIA)["error"], "vote_running")

    def test_a_delete_in_the_grace_window_gives_the_votes_back(self):
        self.ok(self.start(ANA, each=2))
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.vote(self.a["id"], BEN))
        self.in_grace()
        self.ok(self.sync([delete(self.a["id"])], who=ANA))
        v = self.state(BEN)
        self.assertEqual((v["mine"], v["left"]), ({}, 2))

    def test_what_still_works_during_a_round(self):
        self.ok(self.start(ANA, minutes=3))
        self.grace_over()
        before = self.snapshot()
        # Presence only: no element changes.
        r = self.ok(self.sync([], who=ANA, presence={"holding": [self.a["id"]], "via": ""}))
        self.assertIn(self.a["id"], r["holding"])
        self.ok(self.sync([], who=HOST))
        self.ok(self.pull(0, who=BEN))
        self.ok(self.vote(self.a["id"], BEN))
        self.ok(self.vote(self.a["id"], BEN, delta=-1))
        self.ok(self.call("get_board", params={"board_id": self.board}, **ANA))
        self.ok(self.call("read_board_text", params={"board_id": self.board}, **ANA))
        self.ok(self.call("list_members", params={"board_id": self.board}, **MIA))
        version = self.version()[0]
        self.ok(self.ev("save_thumbnail", {"board_id": self.board, "board_version": version,
                                           "image": PNG_THUMB}, ANA))
        copy = self.ok(self.ev("duplicate_board", {"board_id": self.board, "name": "Copy"}, MIA))["board"]
        # The copy has no round, so it takes changes.
        self.ok(self.sync([set_(self.a["id"], text={"s": "On the copy", "marks": []})], who=MIA, board=copy["id"]))
        self.assertEqual(self.snapshot(), before)
        self.assertTrue(self.ok(self.end(ANA))["vote"]["ended"])

    def check_everything_works(self):
        r = self.ok(self.sync(self.changes(), who=ANA))
        self.assertEqual(r["refused"], [])
        self.ok(self.sync([dict(set_(self.b["id"], text={"s": "By Pana", "marks": []}), via="pana")], who=ANA,
                          presence={"holding": [], "via": "pana", "note": "x", "name": "Pana"}))
        calls = self.board_calls(MIA)
        for name in ("rename_board", "set_member", "remove_member", "set_board_group", "delete_board"):
            with self.subTest(call=name):
                self.ok(calls[name]())
        # No Circle in tests: the call gets past the round check to the Circle.
        self.ok(self.ev("restore_board", {"board_id": self.board}, MIA))
        self.assertNotEqual(calls["add_circle_member"]().get("error"), "vote_running")

    def test_everything_works_again_after_end_vote(self):
        self.ok(self.start(ANA))
        self.grace_over()
        self.ok(self.end(ANA))
        self.check_everything_works()

    def test_everything_works_again_after_the_time_runs_out(self):
        self.ok(self.start(ANA, minutes=1))
        self.grace_over()
        with self.db() as conn:
            conn.execute("UPDATE vote_rounds SET ends_at = ends_at - 1000")
        self.check_everything_works()
        with self.db() as conn:
            self.assertIsNone(conn.execute("SELECT ended_at FROM vote_rounds").fetchone()[0])

    def test_everything_works_again_after_everyone_voted(self):
        self.ok(self.start(ANA, each=1))
        self.grace_over()
        self.ok(self.vote(self.a["id"], MIA))
        self.ok(self.vote(self.a["id"], ANA))
        with self.db() as conn:
            conn.execute("UPDATE vote_rounds SET all_voted_at = all_voted_at - 1000")
        self.assertTrue(self.state(ANA)["ended"])
        self.check_everything_works()

    def test_cleared_results_block_nothing(self):
        self.ok(self.start(ANA))
        self.ok(self.end(ANA))
        self.ok(self.clear(ANA))
        self.check_everything_works()

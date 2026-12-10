"""set_language / get_language: each person's screen language, set by a Pana."""
from helpers import TrickCase


class LanguageTest(TrickCase):
    def test_unset_is_null(self):
        self.assertIsNone(self.call("get_language")["lang"])

    def test_host_owner_sets_and_reads(self):
        r = self.call("set_language", "event", payload={"lang": "ES"})
        self.assertEqual(r["lang"], "es")
        self.assertEqual(self.call("get_language")["lang"], "es")

    def test_each_person_has_their_own(self):
        self.call("set_language", "event", payload={"lang": "es"})
        self.call("set_language", "event", payload={"lang": "pt"}, role="guest")
        self.assertEqual(self.call("get_language")["lang"], "es")
        self.assertEqual(self.call("get_language", role="guest")["lang"], "pt")
        self.assertIsNone(self.call("get_language", role="guest", email="bo@example.com",
                                    caller_id="user_bo")["lang"])

    def test_empty_clears(self):
        self.call("set_language", "event", payload={"lang": "pt"})
        self.assertIsNone(self.call("set_language", "event", payload={"lang": ""})["lang"])
        self.assertIsNone(self.call("get_language")["lang"])

    def test_unknown_language_is_refused(self):
        r = self.call("set_language", "event", payload={"lang": "fr"})
        self.assertEqual(r["error"], "bad_input")
        self.assertIsNone(self.call("get_language")["lang"])

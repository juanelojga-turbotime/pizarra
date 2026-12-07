import contextlib
import io
import json
import os
from unittest import mock

from helpers import BACKEND, TrickCase, load_module


class HandlersTest(TrickCase):
    def test_overview_on_a_fresh_install(self):
        r = self.call("overview")
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["trick"], "com.turbo.pizarra")
        self.assertEqual(r["schema_version"], 1)
        self.assertEqual((r["boards"], r["elements"]), (0, 0))
        self.assertGreater(r["db_bytes"], 0)
        with open(os.path.join(os.path.dirname(BACKEND), "manifest.json")) as f:
            self.assertEqual(r["version"], json.load(f)["version"])

    def test_overview_is_host_only(self):
        r = self.call("overview", role="guest")
        self.assertEqual(r["error"], "host_only")

    def test_no_caller(self):
        for name, kind in (("overview", "query"), ("probe", "query"), ("probe_echo", "event")):
            r = self.call(name, kind, role=None, payload={"text": "x"})
            self.assertEqual(r["error"], "no_caller", name)
        r = self.call("probe", extra_env={"TRICK_CALLER_ROLE": "admin"}, role=None)
        self.assertEqual(r["error"], "no_caller")

    def test_probe_as_host(self):
        r = self.call("probe")
        self.assertEqual(r["role"], "owner")
        self.assertEqual(r["caller_id"], "host")
        self.assertIsNone(r["caller_email"])
        self.assertEqual(r["app_support"], self.data)
        self.assertEqual(r["trick_id"], "com.turbo.pizarra")
        self.assertTrue(r["install"]["got_trick_app_support"])
        self.assertIn("TRICK_CALLER_ROLE", r["trick_vars"])

    def test_handlers_work_when_install_used_another_folder(self):
        other = os.path.join(self.tmp, "never-installed")
        r = self.call("overview", extra_env={"TRICK_APP_SUPPORT": other})
        self.assertTrue(r["ok"], r)
        r = self.call("probe", extra_env={"TRICK_APP_SUPPORT": other})
        self.assertIsNone(r["install"], "no install record in a folder install.sh never saw")
        self.assertEqual(r["schema_version"], 1)

    def test_probe_reports_a_database_failure_and_still_answers(self):
        blocker = os.path.join(self.tmp, "a-file")
        open(blocker, "w").close()
        r = self.call("probe", role="guest", extra_env={"TRICK_APP_SUPPORT": blocker})
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["role"], "guest")
        self.assertTrue(r["db_error"])
        self.assertIsNone(r["schema_version"])

    def test_probe_as_guest(self):
        r = self.call("probe", role="guest", email="Ben@Example.com", caller_id="user_ben")
        self.assertEqual(r["role"], "guest")
        self.assertEqual(r["caller_id"], "user_ben")
        self.assertEqual(r["caller_email"], "Ben@Example.com")
        self.assertEqual(r["caller_permission"], "edit")
        self.assertNotIn("app_support", r, "the host's path is not for guests")

    def test_probe_never_returns_other_env_values(self):
        secret = "s3cret-value-that-must-not-leak"
        for role in ("owner", "guest"):
            r = self.call("probe", role=role, extra_env={"SECRET_TOKEN": secret, "TRICK_SECRETISH": secret})
            text = json.dumps(r)
            self.assertNotIn(secret, text)
            self.assertNotIn("SECRET_TOKEN", text)
            self.assertIn("TRICK_SECRETISH", r["trick_vars"], "names of TRICK_ vars only")

    def test_probe_echo(self):
        for text in ["", "plain", 'quotes " and \\ backslash', "new\nlines\n", "ñandú, acción, ¿qué?", "a" * 100_000]:
            r = self.call("probe_echo", "event", payload={"text": text})
            self.assertTrue(r["ok"], r)
            self.assertEqual(r["length"], len(text))
            self.assertEqual(r["encoded_bytes"], len(json.dumps(text, ensure_ascii=False).encode()))

    def test_probe_echo_bad_input(self):
        self.assertEqual(self.call("probe_echo", "event")["error"], "bad_input")
        self.assertEqual(self.call("probe_echo", "event", raw_payload={"text": "not json"})["error"], "bad_input")
        self.assertEqual(self.call("probe_echo", "event", payload={"text": 42})["error"], "bad_input")

    def test_unknown_call_and_wrong_kind(self):
        self.assertEqual(self.call("nope")["error"], "bad_input")
        self.assertEqual(self.call("probe_echo", "query")["error"], "bad_input")
        self.assertEqual(self.call("overview", "event")["error"], "bad_input")

    def test_errors_have_a_detail(self):
        r = self.call("overview", role="guest")
        self.assertIsInstance(r["detail"], str)
        self.assertTrue(r["detail"])
        self.assertIs(r["ok"], False)


class WrapperTest(TrickCase):
    """main() itself, loaded by path, so a call can be made to fail."""

    def test_an_exception_becomes_internal_with_exit_0(self):
        app = load_module("pizarra_app", os.path.join(BACKEND, "app.py"))

        def boom(caller):
            raise RuntimeError("boom at /secret/path")

        out, err = io.StringIO(), io.StringIO()
        env = {"TRICK_APP_SUPPORT": self.data, "TRICK_QUERY": "probe", "TRICK_CALLER_ROLE": "owner"}
        with mock.patch.dict(os.environ, env, clear=False), \
                mock.patch.dict(app.CALLS, {"probe": (boom, "query")}), \
                contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = app.main(["app.py", "probe"])
        self.assertEqual(code, 0)
        reply = json.loads(out.getvalue())
        self.assertEqual(reply["error"], "internal")
        self.assertNotIn("/secret/path", out.getvalue())
        self.assertIn("boom", err.getvalue(), "the traceback goes to stderr")

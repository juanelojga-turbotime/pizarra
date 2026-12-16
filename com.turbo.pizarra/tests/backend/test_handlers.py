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
        self.assertEqual(r["schema_version"], 13)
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

    def test_probe_as_admin(self):
        r = self.call("probe")
        self.assertEqual(r["role"], "owner")
        self.assertEqual(r["caller_id"], "admin")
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
        self.assertEqual(r["schema_version"], 13)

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
        self.assertNotIn("app_support", r, "the admin's path is not for guests")

    def test_probe_never_returns_other_env_values(self):
        secret = "-".join(["sample", "value", "not", "to", "leak"])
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
        self.assertEqual(self.call("nope")["error"], "unknown_call")
        self.assertEqual(self.call("probe_echo", "query")["error"], "bad_input")
        self.assertEqual(self.call("overview", "event")["error"], "bad_input")

    def test_errors_have_a_detail(self):
        r = self.call("overview", role="guest")
        self.assertIsInstance(r["detail"], str)
        self.assertTrue(r["detail"])
        self.assertIs(r["ok"], False)


class CircleServer(object):
    """A fake get_circle on a local port, answering `body` with `status`."""

    def __init__(self, body, status=200):
        import http.server
        import threading
        outer = self

        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                outer.paths.append(self.path)
                data = body if isinstance(body, bytes) else json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *a):
                pass

        self.paths = []
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = "http://127.0.0.1:%d/tricks/com.pana.panas/_api/queries/get_circle" % self.server.server_address[1]

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class ReadCircleTest(TrickCase):
    def circle(self, body, status=200):
        srv = CircleServer(body, status)
        self.addCleanup(srv.close)
        return srv

    def test_lists_the_circle_and_marks_who_is_listed(self):
        srv = self.circle({"people": [{"name": "Ana Torres", "email": "Ana@Example.com"},
                                      {"name": "No Mail"}, {"name": "Bad", "email": "nope"},
                                      {"name": "Ben", "email": "ben@example.com"}]})
        self.call("add_person", "event", payload={"email": "ben@example.com", "display_name": "Ben"})
        r = self.call("read_circle", extra_env={"WHITEBOARD_CIRCLE_URL": srv.url})
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["people"], [{"display_name": "Ana Torres", "email": "ana@example.com", "listed": False},
                                       {"display_name": "Ben", "email": "ben@example.com", "listed": True}])
        self.assertEqual(srv.paths, ["/tricks/com.pana.panas/_api/queries/get_circle"])

    def test_the_port_from_the_environment(self):
        srv = self.circle({"people": []})
        port = srv.url.split(":")[2].split("/")[0]
        r = self.call("read_circle", extra_env={"WEBHOOK_PORT": port, "WHITEBOARD_CIRCLE_URL": ""})
        self.assertEqual(r.get("people"), [], r)
        self.assertEqual(srv.paths, ["/tricks/com.pana.panas/_api/queries/get_circle"])

    def test_the_address_without_an_override(self):
        app = load_module("whiteboard_app", os.path.join(BACKEND, "app.py"))
        path = "/tricks/com.pana.panas/_api/queries/get_circle"
        cases = (({"WEBHOOK_PORT": "9001"}, "http://127.0.0.1:9001" + path),
                 ({"WEBHOOK_PORT": ""}, "http://127.0.0.1:8443" + path),
                 ({"WEBHOOK_PORT": "nope"}, "http://127.0.0.1:8443" + path),
                 ({"PORT": "9001"}, "http://127.0.0.1:8443" + path))
        for env, want in cases:
            clean = {k: v for k, v in os.environ.items()
                     if k not in ("WHITEBOARD_CIRCLE_URL", "WEBHOOK_PORT", "PORT")}
            with mock.patch.dict(os.environ, dict(clean, **env), clear=True):
                self.assertEqual(app.circle_url(), want, env)

    def test_any_failure_is_circle_unavailable(self):
        for body, status in (({"error": "x"}, 500), (b"not json", 200), ({"people": "x"}, 200)):
            srv = self.circle(body, status)
            r = self.call("read_circle", extra_env={"WHITEBOARD_CIRCLE_URL": srv.url})
            self.assertEqual(r.get("error"), "circle_unavailable", (body, status))
        r = self.call("read_circle", extra_env={"WHITEBOARD_CIRCLE_URL": "http://127.0.0.1:9/nothing"})
        self.assertEqual(r["error"], "circle_unavailable")


class WrapperTest(TrickCase):
    """main() itself, loaded by path, so a call can be made to fail."""

    def test_an_exception_becomes_internal_with_exit_0(self):
        app = load_module("whiteboard_app", os.path.join(BACKEND, "app.py"))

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

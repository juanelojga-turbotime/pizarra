"""Shared helpers: a fresh data folder per test, the real install.sh, and calls
through scripts/run.sh exactly as the server makes them."""
import importlib.util
import json
import os
import shutil
import subprocess
import tempfile
import unittest

TESTS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRICK = os.path.dirname(TESTS)
BACKEND = os.path.join(TRICK, "backend")
KEEP_ENV = ("PATH", "HOME", "LANG", "LC_ALL", "TMPDIR")


def clean_env(**extra):
    env = {k: os.environ[k] for k in KEEP_ENV if k in os.environ}
    env.update({k: v for k, v in extra.items() if v is not None})
    return env


def caller(role="owner", email="ana@example.com", caller_id="user_ana"):
    if role == "owner":
        return {"TRICK_CALLER_ROLE": "owner"}
    if role == "guest":
        return {"TRICK_CALLER_ROLE": "guest", "TRICK_CALLER_ID": caller_id,
                "TRICK_CALLER_EMAIL": email, "TRICK_CALLER_PERMISSION": "edit"}
    return {}


class TrickCase(unittest.TestCase):
    """Each test gets an empty data folder with the schema made by the real install.sh."""
    install = True

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="whiteboard-test-")
        self.data = os.path.join(self.tmp, "data")
        os.makedirs(self.data)
        if self.install:
            self.run_install()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_install(self, **env):
        base = {"TRICK_APP_SUPPORT": self.data}
        base.update(env)
        proc = subprocess.run(["bash", "install.sh"], cwd=TRICK, env=clean_env(**base),
                              capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertEqual(proc.stdout, "", "install.sh must not print on stdout")
        return proc

    def call(self, name, kind="query", params=None, payload=None, role="owner",
             raw_payload=None, extra_env=None, **who):
        """Run one call through scripts/run.sh; check exit 0 and one JSON document."""
        # A dead Circle address unless a test gives one: on the host, the 8443
        # fallback would reach Pana's real get_circle.
        env = {"TRICK_APP_SUPPORT": self.data, "TRICK_ID": "com.turbo.pizarra",
               "WHITEBOARD_CIRCLE_URL": "http://127.0.0.1:9/no-circle-in-tests"}
        env.update(caller(role, **who))
        if kind == "query":
            env["TRICK_QUERY"] = name
            for k, v in (params or {}).items():
                env["TRICK_PARAM_" + k.upper()] = v
        else:
            env["TRICK_EVENT"] = name
            for k, v in (payload or {}).items():
                env["TRICK_PAYLOAD_" + k.upper()] = json.dumps(v, ensure_ascii=False)
            for k, v in (raw_payload or {}).items():
                env["TRICK_PAYLOAD_" + k.upper()] = v
        env.update(extra_env or {})
        proc = subprocess.run(["bash", "scripts/run.sh"], cwd=TRICK, env=clean_env(**env),
                              capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout)


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

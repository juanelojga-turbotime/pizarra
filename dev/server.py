#!/usr/bin/env python3
"""A local stand-in for Pana's trick server. Python standard library only. Never ships.

  python3 dev/server.py [--port 8765]
  open http://localhost:8765/tricks/com.turbo.pizarra/?as=admin
       http://localhost:8765/tricks/com.turbo.pizarra/?as=ana@example.com&theme=dark

What it does (whiteboard-plan.md, section 4):
- serves com.turbo.pizarra/gui/ at /tricks/com.turbo.pizarra/, and rewrites
  {{CP_BASE_URL}} in .html files to /_dev, where dev/sdk/trick.v3.js stands in
  for the real SDK;
- runs `bash scripts/run.sh` for _api/queries/<name> and _api/events/<name>, with
  TRICK_QUERY or TRICK_EVENT, TRICK_PARAM_* (raw strings), TRICK_PAYLOAD_* (each
  JSON-encoded), TRICK_APP_SUPPORT=dev/data/, and the caller values;
- checks events against the manifest schema (400), refuses one variable over
  128 KiB and a whole environment over 2 MiB, as Linux and Pana do (413), and
  answers 404, 500 (non-zero exit or bad JSON) and 504 (killed after 30 s);
- fakes the caller from the page's ?as=: "admin" (or "host") is the platform's
  owner, an email is a guest;
- answers the Circle trick's get_circle with a small sample Circle (or a 500 with
  --circle-fail), and points the handlers at it with WHITEBOARD_CIRCLE_URL;
- after each successful event, tells open pages over /_dev/events, which the
  stand-in SDK posts into the page as mano-trick-data-changed.

It is a stand-in, not a copy of Pana: the real token, frame and SDK are checked on .beta.
"""
import argparse
import hashlib
import json
import mimetypes
import os
import queue
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, unquote, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRICK_ID = "com.turbo.pizarra"
TRICK = os.path.join(ROOT, TRICK_ID)
GUI = os.path.join(TRICK, "gui")
SDK = os.path.join(ROOT, "dev", "sdk")
DATA = os.path.join(ROOT, "dev", "data")
PREFIX = "/tricks/%s/" % TRICK_ID
MAX_VAR = 128 * 1024        # MAX_ARG_STRLEN: one "KEY=VALUE" string
MAX_ENV = 2 * 1024 * 1024   # about what Pana allows for the whole environment
TIMEOUT = 30
TYPES = {"string": str, "integer": int, "number": (int, float), "boolean": bool}
KEEP_ENV = ("PATH", "HOME", "LANG", "LC_ALL", "TMPDIR")

CIRCLE_PATH = "/tricks/com.pana.panas/_api/queries/get_circle"
# A sample Circle: the people the host's Pana is connected with. Names and emails only.
CIRCLE = {"people": [
    {"name": "Ana Torres", "email": "ana@example.com"},
    {"name": "Ben Ruiz", "email": "ben@example.com"},
    {"name": "Cy Moreno", "email": "cy@example.com"},
    {"name": "Dana Vélez", "email": "dana@example.com"},
]}
circle_url = ""
circle_fail = False

listeners = set()
listeners_lock = threading.Lock()


def manifest():
    with open(os.path.join(TRICK, "manifest.json"), encoding="utf-8") as f:
        return json.load(f)


def caller_env(as_value):
    as_value = (as_value or "admin").strip()
    if as_value in ("", "admin", "host", "owner"):
        return {"TRICK_CALLER_ROLE": "owner"}
    email = as_value.lower()
    fake_id = "user_" + hashlib.sha256(email.encode()).hexdigest()[:16]
    return {"TRICK_CALLER_ROLE": "guest", "TRICK_CALLER_ID": fake_id,
            "TRICK_CALLER_EMAIL": email, "TRICK_CALLER_PERMISSION": "edit"}


def base_env():
    env = {k: os.environ[k] for k in KEEP_ENV if k in os.environ}
    env.update({"TRICK_ID": TRICK_ID, "TRICK_APP_SUPPORT": DATA})
    if circle_url:
        env["WHITEBOARD_CIRCLE_URL"] = circle_url
    return env


def env_size(env):
    return sum(len(k.encode()) + len(v.encode()) + 2 for k, v in env.items())


def run_handler(env):
    """(status, body bytes)."""
    for k, v in env.items():
        if len(k.encode()) + len(v.encode()) + 2 > MAX_VAR:
            # Linux refuses to start the program (E2BIG); Pana answers with an error.
            return 413, b'{"error": "argument list too long"}'
    if env_size(env) > MAX_ENV:
        return 413, b'{"error": "payload too large"}'
    try:
        proc = subprocess.run(["bash", "scripts/run.sh"], cwd=TRICK, env=env,
                              capture_output=True, timeout=TIMEOUT)
    except subprocess.TimeoutExpired:
        return 504, b'{"error": "timeout"}'
    except OSError as err:
        return 413 if err.errno == 7 else 500, b'{"error": "could not start handler"}'
    if proc.stderr:
        sys.stderr.write(proc.stderr.decode("utf-8", "replace"))
    if proc.returncode != 0:
        return 500, b'{"error": "handler failed"}'
    try:
        json.loads(proc.stdout)
    except ValueError:
        return 500, b'{"error": "handler did not print JSON"}'
    return 200, proc.stdout


def notify_changed():
    with listeners_lock:
        for q in list(listeners):
            q.put(TRICK_ID)


class Handler(BaseHTTPRequestHandler):
    server_version = "whiteboard-dev/1"

    def log_message(self, fmt, *args):
        sys.stderr.write("[dev] %s\n" % (fmt % args))

    def send(self, status, body, ctype="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    # ---- GET ----
    def do_GET(self):
        url = urlsplit(self.path)
        path = unquote(url.path)
        if path == "/":
            self.send_response(302)
            self.send_header("Location", PREFIX + "?as=admin")
            self.end_headers()
            return
        if path == "/_dev/events":
            return self.events()
        if path == CIRCLE_PATH:
            if circle_fail:
                return self.send(500, b'{"error": "circle failed"}')
            return self.send(200, json.dumps(CIRCLE).encode())
        if path.startswith("/_dev/sdk/"):
            return self.static(SDK, path[len("/_dev/sdk/"):])
        if path.startswith(PREFIX + "_api/queries/"):
            return self.call("query", path[len(PREFIX + "_api/queries/"):], dict(parse_qsl(url.query, keep_blank_values=True)))
        if path.startswith(PREFIX):
            rel = path[len(PREFIX):] or "index.html"
            return self.static(GUI, rel)
        self.send(404, b'{"error": "not found"}')

    def do_POST(self):
        path = unquote(urlsplit(self.path).path)
        if not path.startswith(PREFIX + "_api/events/"):
            return self.send(404, b'{"error": "not found"}')
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length)
        try:
            body = json.loads(raw or b"{}")
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self.send(400, b'{"error": "bad JSON"}')
        self.call("event", path[len(PREFIX + "_api/events/"):], body)

    # ---- helpers ----
    def static(self, folder, rel):
        full = os.path.realpath(os.path.join(folder, rel))
        if not full.startswith(os.path.realpath(folder) + os.sep) or not os.path.isfile(full):
            return self.send(404, b"not found", "text/plain")
        with open(full, "rb") as f:
            body = f.read()
        if full.endswith(".html"):
            body = body.replace(b"{{CP_BASE_URL}}", b"/_dev")
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if full.endswith(".js") or full.endswith(".mjs"):
            ctype = "text/javascript"
        self.send(200, body, ctype)

    def call(self, kind, name, inputs):
        spec = manifest().get("queries" if kind == "query" else "events", {}).get(name)
        if spec is None:
            return self.send(404, b'{"error": "unknown call"}')
        if (self.headers.get("X-Dev-As") or "").strip() == "nosession":
            # As Pana answers a call with no session: the trick opened outside Pana.
            return self.send(401, b'{"error": "no session"}')
        env = base_env()
        env.update(caller_env(self.headers.get("X-Dev-As")))
        if kind == "query":
            env["TRICK_QUERY"] = name
            for key in spec.get("params", {}):
                if key in inputs:
                    env["TRICK_PARAM_" + key.upper()] = inputs[key]
        else:
            env["TRICK_EVENT"] = name
            for key, typ in spec.get("schema", {}).items():
                if key not in inputs:
                    return self.send(400, ('{"error": "missing %s"}' % key).encode())
                want = TYPES.get(typ)
                value = inputs[key]
                if want and (not isinstance(value, want) or (typ != "boolean" and isinstance(value, bool))):
                    return self.send(400, ('{"error": "%s must be %s"}' % (key, typ)).encode())
                env["TRICK_PAYLOAD_" + key.upper()] = json.dumps(value, ensure_ascii=False)
        status, body = run_handler(env)
        self.send(status, body)
        if kind == "event" and status == 200:
            notify_changed()

    def events(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        q = queue.Queue()
        with listeners_lock:
            listeners.add(q)
        try:
            self.wfile.write(b": connected\n\n")
            self.wfile.flush()
            while True:
                try:
                    trick_id = q.get(timeout=15)
                    self.wfile.write(("event: data-changed\ndata: %s\n\n" % trick_id).encode())
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            with listeners_lock:
                listeners.discard(q)


def install():
    os.makedirs(DATA, exist_ok=True)
    env = base_env()
    proc = subprocess.run(["bash", "install.sh"], cwd=TRICK, env=env, timeout=TIMEOUT)
    if proc.returncode != 0:
        sys.exit("install.sh failed")


def main():
    global DATA, circle_url, circle_fail
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--data", default=DATA, help="data folder (default dev/data/)")
    ap.add_argument("--circle-fail", action="store_true", help="get_circle answers 500")
    args = ap.parse_args()
    DATA = os.path.abspath(args.data)
    circle_fail = args.circle_fail
    circle_url = "http://127.0.0.1:%d%s" % (args.port, CIRCLE_PATH)
    install()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.daemon_threads = True
    print("Whiteboard dev server: http://%s:%d%s?as=admin" % (args.host, args.port, PREFIX), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()

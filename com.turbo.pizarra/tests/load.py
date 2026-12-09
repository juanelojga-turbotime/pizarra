"""The load gate of step 3 (whiteboard-plan.md): about 20 fake people on one board.

Each person pulls once a second, as an open tab does. Every 6 seconds each one
also sends a sync with a new sticky and a move of one of their own, so the board
gets about 200 creates a minute. Calls run the real scripts/run.sh, one process
each, as Pana runs them, in a fresh data folder made by the real install.sh.

    python3 tests/load.py                     # 20 people, 5 minutes: the gate
    python3 tests/load.py --seconds 30        # a short run to try the script

It prints the median and 95th percentile of pull and sync, the errors, and the
CPU: the share of the whole host that was busy, and the share used by the calls
themselves (their user and system time). The gate: pull p95 under 250 ms, sync
p95 under 500 ms, no errors, the calls under half of the host's CPU.

Only the standard library. It never runs in CI and never touches real data.
"""
import argparse
import json
import os
import random
import shutil
import string
import subprocess
import sys
import tempfile
import threading
import time

TRICK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUN = os.path.join(TRICK, "scripts", "run.sh")
KEEP = ("PATH", "HOME", "LANG", "LC_ALL", "TZ")
IDCHARS = string.ascii_letters + string.digits


def env_for(data, who, name, kind, inputs):
    env = {k: os.environ[k] for k in KEEP if k in os.environ}
    env.update({"TRICK_ID": "com.turbo.pizarra", "TRICK_APP_SUPPORT": data})
    if who is None:
        env["TRICK_CALLER_ROLE"] = "owner"
    else:
        env.update({"TRICK_CALLER_ROLE": "guest", "TRICK_CALLER_ID": who["id"],
                    "TRICK_CALLER_EMAIL": who["email"], "TRICK_CALLER_PERMISSION": "edit"})
    if kind == "query":
        env["TRICK_QUERY"] = name
        for k, v in inputs.items():
            env["TRICK_PARAM_" + k.upper()] = v
    else:
        env["TRICK_EVENT"] = name
        for k, v in inputs.items():
            env["TRICK_PAYLOAD_" + k.upper()] = json.dumps(v, ensure_ascii=False)
    return env


def call(data, who, call_name, kind="query", **inputs):
    """One call through run.sh. Answers (seconds, reply or None, error text)."""
    start = time.monotonic()
    proc = subprocess.run(["bash", RUN], cwd=TRICK, env=env_for(data, who, call_name, kind, inputs),
                          capture_output=True, text=True, timeout=30)
    took = time.monotonic() - start
    try:
        reply = json.loads(proc.stdout)
    except ValueError:
        return took, None, "exit %d, not JSON: %s" % (proc.returncode, (proc.stderr or proc.stdout)[-200:])
    if proc.returncode != 0 or not reply.get("ok"):
        return took, reply, "%s: %s" % (reply.get("error"), reply.get("message"))
    return took, reply, None


def must(result):
    took, reply, err = result
    if err:
        sys.exit("setup failed: " + err)
    return reply


def new_id():
    return "".join(random.choice(IDCHARS) for _ in range(20))


def sticky(i, author):
    """A sticky like the ones the board makes, about 150 bytes of text."""
    return {"id": new_id(), "type": "sticky", "x": (i % 40) * 240, "y": (i // 40) * 240,
            "w": 200, "h": 200, "z": "a0", "locked": False, "color": "yellow", "wide": False,
            "text": {"s": ("Idea %d from %s. " % (i, author)) * 6, "marks": []}, "show_author": True}


def cpu_ticks():
    """(busy, total) jiffies of the whole host, from /proc/stat."""
    with open("/proc/stat") as f:
        parts = [int(x) for x in f.readline().split()[1:]]
    idle = parts[3] + (parts[4] if len(parts) > 4 else 0)
    return sum(parts) - idle, sum(parts)


def pct(values, p):
    if not values:
        return float("nan")
    values = sorted(values)
    return values[min(len(values) - 1, int(round(p / 100 * (len(values) - 1))))]


class Person(threading.Thread):
    def __init__(self, n, data, board, stop, stats, lock, offset):
        super().__init__(daemon=True)
        self.who = {"id": "load_%02d" % n, "email": "load%02d@example.com" % n}
        self.n, self.data, self.board, self.stop, self.stats, self.lock = n, data, board, stop, stats, lock
        self.offset = offset
        self.version = 0
        self.mine = []

    def record(self, name, result):
        took, reply, err = result
        with self.lock:
            self.stats[name].append(took)
            if err:
                self.stats["errors"].append("%s %s: %s" % (self.who["email"], name, err))
        if reply and reply.get("ok"):
            self.version = reply["version"]

    def run(self):
        tick = 0
        next_at = time.monotonic() + self.offset
        while not self.stop.is_set():
            pause = next_at - time.monotonic()
            if pause > 0 and self.stop.wait(pause):
                return
            next_at += 1.0
            presence = json.dumps({"holding": self.mine[-1:], "via": "", "note": ""})
            if tick % 6 == self.n % 6:
                el = sticky(self.n * 1000 + tick, self.who["email"])
                changes = [{"op": "create", "el": el}]
                if self.mine:
                    changes.append({"op": "set", "id": self.mine[-1], "fields": {"x": tick * 3}})
                self.mine.append(el["id"])
                self.record("sync", call(self.data, self.who, "sync", "event", board_id=self.board,
                                         since_version=self.version, changes=json.dumps(changes),
                                         presence=presence))
            else:
                self.record("pull", call(self.data, self.who, "pull", board_id=self.board,
                                         since_version=str(self.version), presence=presence))
            tick += 1


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--seconds", type=int, default=300)
    ap.add_argument("--people", type=int, default=20)
    ap.add_argument("--keep", action="store_true", help="keep the data folder and print its path")
    args = ap.parse_args()

    tmp = tempfile.mkdtemp(prefix="whiteboard-load-")
    data = os.path.join(tmp, "data")
    os.makedirs(data)
    try:
        proc = subprocess.run(["bash", "install.sh"], cwd=TRICK, capture_output=True, text=True,
                              env=env_for(data, None, "", "query", {}), timeout=60)
        if proc.returncode != 0:
            sys.exit("install.sh failed: " + proc.stderr)
        people = [{"id": "load_%02d" % n, "email": "load%02d@example.com" % n} for n in range(args.people)]
        for who in people:
            must(call(data, who, "list_boards"))          # their first visit puts them in People
        board = must(call(data, None, "create_board", "event", name="Load test"))["board"]["id"]
        for who in people:
            must(call(data, None, "set_member", "event", board_id=board, email=who["email"], role="editor"))

        print("%d people, %d seconds, board %s" % (args.people, args.seconds, board), flush=True)
        stats = {"pull": [], "sync": [], "errors": []}
        lock, stop = threading.Lock(), threading.Event()
        threads = [Person(n, data, board, stop, stats, lock, n / max(1, args.people))
                   for n in range(args.people)]
        busy0, total0 = cpu_ticks()
        kids0 = os.times()
        wall0 = time.monotonic()
        for t in threads:
            t.start()
        try:
            stop.wait(args.seconds)
        except KeyboardInterrupt:
            pass
        stop.set()
        for t in threads:
            t.join(35)
        wall = time.monotonic() - wall0
        busy1, total1 = cpu_ticks()
        kids1 = os.times()

        host = (busy1 - busy0) / max(1, total1 - total0)
        cores = os.cpu_count() or 1
        calls_cpu = ((kids1.children_user - kids0.children_user)
                     + (kids1.children_system - kids0.children_system)) / (wall * cores)
        print()
        for name, cap in (("pull", 0.250), ("sync", 0.500)):
            v = stats[name]
            print("%-5s %6d calls  median %4.0f ms  p95 %4.0f ms  max %4.0f ms  (gate: p95 under %d ms) %s"
                  % (name, len(v), pct(v, 50) * 1000, pct(v, 95) * 1000, max(v or [0]) * 1000,
                     cap * 1000, "ok" if v and pct(v, 95) < cap else "FAIL"))
        errors = stats["errors"]
        print("errors %d %s" % (len(errors), "ok" if not errors else "FAIL"))
        for e in errors[:10]:
            print("  " + e)
        print("cpu   host busy %.0f%% of %d cores; the calls used %.0f%% (gate: under 50%%) %s"
              % (host * 100, cores, calls_cpu * 100, "ok" if calls_cpu < 0.5 else "FAIL"))
        ok = (stats["pull"] and stats["sync"] and pct(stats["pull"], 95) < 0.25
              and pct(stats["sync"], 95) < 0.5 and not errors and calls_cpu < 0.5)
        print("load gate: %s" % ("passed" if ok else "FAILED"))
        if args.keep:
            print("data kept in " + data)
        return 0 if ok else 1
    finally:
        if not args.keep:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())

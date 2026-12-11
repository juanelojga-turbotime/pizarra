#!/bin/bash
# Whiteboard's tests (whiteboard-backend.md, section 15; whiteboard-frontend.md, section 22).
#   bash tests/run.sh       unit and integration tests (Python unittest, node --test)
#   bash tests/run.sh e2e   the browser flows too (needs agent-browser and dev/server.py)
# Only what is on the host: no pip, no npm install.
set -e
TESTS="$(cd "$(dirname "$0")" && pwd)"
TRICK="$(dirname "$TESTS")"
cd "$TRICK"
echo "== back end (python3 $(python3 -c 'import sys; print(sys.version.split()[0])'))"
python3 -m unittest discover -s "$TESTS/backend" -t "$TESTS/backend" -p 'test_*.py' "${UNITTEST_ARGS:--q}"
echo "== front end (node $(node --version))"
node --test "$TESTS"/gui/*.test.js
if [ "${1:-}" = "e2e" ]; then
  echo "== browser flows"
  node "$TESTS/e2e/probe.mjs"
  node "$TESTS/e2e/flows.mjs"
  node "$TESTS/e2e/groups.mjs"
  node "$TESTS/e2e/cards.mjs"
  node "$TESTS/e2e/typing.mjs"
  node "$TESTS/e2e/canvas.mjs"
fi

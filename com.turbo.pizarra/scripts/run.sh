#!/bin/bash
# The handler of every query and event (whiteboard-backend.md, section 3).
# It picks the program by the call's name. Nothing else here writes to stdout.
DIR="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${TRICK_EVENT:-$TRICK_QUERY}"
case "$NAME" in
  pull|sync) exec python3 -I -S "$DIR/backend/hot.py" "$NAME" ;;
  *)         exec python3 -I "$DIR/backend/app.py" "$NAME" ;;
esac

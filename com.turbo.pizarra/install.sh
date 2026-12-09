#!/bin/bash
# Runs on install and again on every update (Backstage), so it must be safe to repeat.
# Creates the data folder and the database, and applies any missing migration.
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -n "${TRICK_APP_SUPPORT:-}" ]; then
  export WHITEBOARD_DATA_SOURCE=env
else
  # Fallback used by Pana's scaffold. Named after this folder, so a .beta install
  # gets its own data folder.
  export TRICK_APP_SUPPORT="${MANO_USER_DIR:-$HOME}/app_support/$(basename "$DIR")"
  export WHITEBOARD_DATA_SOURCE=fallback
fi
chmod +x "$DIR/install.sh" "$DIR/uninstall.sh" "$DIR/scripts/run.sh"
exec python3 -I "$DIR/backend/install.py"

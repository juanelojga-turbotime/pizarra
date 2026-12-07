#!/bin/bash
set -e
APP_SUPPORT="${MANO_USER_DIR:-$HOME}/app_support/com.turbo.pizarra"
mkdir -p "$APP_SUPPORT"
# TODO: initialize SQLite schema or other state, e.g.:
# sqlite3 "$APP_SUPPORT/state.db" "CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY, created_at TEXT);"

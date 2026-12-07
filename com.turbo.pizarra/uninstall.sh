#!/bin/bash
APP_SUPPORT="${MANO_USER_DIR:-$HOME}/app_support/com.turbo.pizarra"
rm -rf "$APP_SUPPORT"
rm -rf "$(dirname "$0")/state"

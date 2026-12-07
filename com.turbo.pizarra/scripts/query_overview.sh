#!/bin/bash
# overview: cheap health check for Backstage. Host only. Must answer 200 on a fresh install.
# Prints one JSON object on stdout; anything else goes to stderr.
set -u
VERSION=$(jq -r '.version // "unknown"' manifest.json 2>/dev/null || echo unknown)
jq -n --arg v "$VERSION" '{ok: true, trick: "com.turbo.pizarra", version: $v, schema_version: 0, boards: 0, elements: 0}'

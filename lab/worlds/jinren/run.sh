#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$HERE"
PORT="${1:-8799}"
echo "《金稔纪 · 万穗长明》 → http://127.0.0.1:${PORT}/"
exec node serve.mjs --port "$PORT"

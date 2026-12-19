#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$HERE"
PORT="${1:-8798}"
echo "《晞壤 · 心潮》 → http://127.0.0.1:${PORT}/"
exec node serve.mjs --port "$PORT"

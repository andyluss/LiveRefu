#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
./worldc bake nav --pack "$HERE/content" >/dev/null
./worldc build --pack "$HERE/content" --out "$ROOT/dist/lab.brass" >/dev/null
cp "$ROOT/dist/lab.brass/pack.data" "$HERE/pack.data"
printf 'built %s\n' "$HERE/pack.data"

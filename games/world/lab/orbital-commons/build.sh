#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
./worldc bake nav --pack "$HERE/content" >/dev/null
./worldc build --pack "$HERE/content" --out "$ROOT/dist/lab.orbital"
cp "$ROOT/dist/lab.orbital/pack.data" "$HERE/pack.data"
echo "built $HERE/pack.data"

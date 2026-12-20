#!/usr/bin/env bash
# 《栖澜 · 万卷潮》一键启动
cd "$(dirname "$0")" || exit 1
exec node serve.mjs "${1:-8804}"

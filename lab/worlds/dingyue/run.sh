#!/usr/bin/env bash
# 《锭月 · 长班》一键启动
cd "$(dirname "$0")" || exit 1
exec node serve.mjs "${1:-8802}"

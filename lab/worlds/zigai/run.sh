#!/usr/bin/env bash
# 《紫垓 · 环外长夜》一键启动
cd "$(dirname "$0")" || exit 1
exec node serve.mjs "${1:-8806}"

#!/usr/bin/env bash
# Runs one of this folder's scripts with its dependencies: run.sh lab.py [step…]
cd "$(dirname "$0")"
exec env PYTHONUNBUFFERED=1 uv run -q --with httpx --with pyarrow --with pyyaml --with httpx2 --with attrs --with python-dateutil python "$@"

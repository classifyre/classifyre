#!/usr/bin/env bash
# Runs one of the showcase's Python scripts with its dependencies.
#   development/showcase/run.sh crm.py [step…]
cd "$(dirname "$0")/setup"
exec env PYTHONUNBUFFERED=1 uv run -q --with httpx --with pyarrow --with pillow python "$@"

#!/usr/bin/env bash
# The stage that builds the patched libxml2 has to be the same in every
# Dockerfile that has it: a fix in one alone would leave the others open.
set -euo pipefail

cd "$(dirname "$0")/.."

stage() { sed -n '/^# ── libxml2 with the fix/,/^    mv .*\/deb\/libxml2\.deb$/p' "$1"; }

wanted=$(stage Dockerfile)
[ -n "$wanted" ] || { echo "No libxml2 stage in Dockerfile" >&2; exit 1; }

failed=0
for file in docker/postgres/Dockerfile docker/postgres-upgrade/Dockerfile; do
  diff <(echo "$wanted") <(stage "$file") >&2 || { echo "The libxml2 stage of ${file} differs from Dockerfile's." >&2; failed=1; }
done
[ "$failed" = 0 ] || exit 1
echo "The same patched libxml2 in every image."

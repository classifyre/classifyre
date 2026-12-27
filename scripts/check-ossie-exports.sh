#!/usr/bin/env bash
# What the API exports as Apache Ossie passes upstream's own validator, which
# also checks what a JSON Schema cannot: a link to a table that is not there, a
# name used twice, a mapping of a column no table has.
#
#   scripts/check-ossie-exports.sh             fetch from github.com/apache/ossie
#   scripts/check-ossie-exports.sh <checkout>  use a local clone
#   OSSIE_FILES=<folder> …                     check files from elsewhere instead
#
# The commit is the one the compiler and the schemas are copied from
# (scripts/update-ossie.sh).
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
commit="$(sed -n 's/^commit: //p' "$root/apps/cli/src/query/semantic/_ossie/UPSTREAM")"
checkout="${1:-}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if [[ -z "$checkout" ]]; then
  checkout="$work/clone"
  git clone --quiet --filter=blob:none --no-checkout https://github.com/apache/ossie "$checkout"
fi
mkdir "$work/ossie"
git -C "$checkout" archive "$commit" validation core-spec ontology python | tar -x -C "$work/ossie"

files="${OSSIE_FILES:-}"
if [[ -z "$files" ]]; then
  files="$work/files"
  examples="$root/docs/prd/semantic_layer/examples"
  bun "$root/apps/api/scripts/ossie-exports.ts" "$files"
fi

checked=0
failed=0
while IFS= read -r file; do
  case "$file" in
    *.semantic_model.yaml) schema=core-spec/ossie-schema.json ;;
    *.ontology.yaml) schema=ontology/ontology.json ;;
    *.mapping.yaml) schema=ontology/mapping.json ;;
    *) continue ;;
  esac
  checked=$((checked + 1))
  if ! said="$(uv run --quiet --no-project "$work/ossie/validation/validate.py" "$file" \
    --schema "$work/ossie/$schema" 2>&1)" ||
    # Rules somebody imported go out again as they are; the validator only says it cannot read them.
    grep -v 'no parser for derived_by and requires' <<<"$said" | grep -qi 'warning'; then
    failed=$((failed + 1))
    printf '%s\n%s\n\n' "${file#"$files"/}" "$said" >&2
  fi
done < <(find "$files" ${examples:+"$examples"} -name '*.yaml' | sort)

[[ "$checked" -gt 0 ]] || { echo "No Ossie files to check." >&2; exit 1; }
echo "$checked Ossie files checked, $failed refused by the official validator."
[[ "$failed" -eq 0 ]]

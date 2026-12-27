#!/usr/bin/env bash
# Copy Apache Ossie's metric compiler, its compliance cases and its JSON Schemas
# at one commit.
#
#   scripts/update-ossie.sh <commit>             fetch from github.com/apache/ossie
#   scripts/update-ossie.sh <commit> <checkout>  copy from a local clone
#
# The packages are not on PyPI and an install from git would break offline and
# air-gapped installations, so the files are copied. Only their import paths are
# rewritten; nobody edits the copies by hand (docs/prd/semantic_layer/02 §2).
set -euo pipefail

commit="${1:?usage: scripts/update-ossie.sh <commit> [checkout]}"
root="$(cd "$(dirname "$0")/.." && pwd)"
checkout="${2:-}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

repository="${checkout:-https://github.com/apache/ossie}"
if [[ -z "$checkout" ]]; then
  git clone --quiet --filter=blob:none --no-checkout "$repository" "$work/clone"
  checkout="$work/clone"
fi
commit="$(git -C "$checkout" rev-parse --verify "$commit^{commit}")"
date="$(git -C "$checkout" show -s --format=%cs "$commit")"

compiler="$root/apps/cli/src/query/semantic/_ossie"
compliance="$root/apps/cli/tests/ossie_compliance"
standards="$root/apps/api/src/standards"

# <path in the repository> <file here>
copy() {
  mkdir -p "$(dirname "$2")"
  git -C "$checkout" show "$commit:$1" >"$2"
}

# Upstream's two packages (ossie, ossie_ost) become modules beside each other.
in_package() {
  sed -E \
    -e 's/^from ossie\.models import/from .models import/' \
    -e 's/^from ossie\._loading import/from ._loading import/' \
    -e 's/^from ossie_ost\.(expander|lowering) import/from .\1 import/' \
    "$1" >"$1.new"
  mv "$1.new" "$1"
}
in_tests() {
  sed -E \
    -e 's/^from ossie_ost\.(expander|lowering) import/from src.query.semantic._ossie.\1 import/' \
    -e 's/^from ossie_ost\.parser import/from .parser import/' \
    -e 's/^from ossie_ost import json_binding/from . import json_binding/' \
    -e 's/resources\.files\("ossie_ost"\)/resources.files(__package__)/' \
    "$1" >"$1.new"
  mv "$1.new" "$1"
}

rm -rf "$compiler" "$compliance"

copy ost/src/ossie_ost/lowering.py "$compiler/lowering.py"
copy ost/src/ossie_ost/expander.py "$compiler/expander.py"
copy python/src/ossie/models.py "$compiler/models.py"
copy python/src/ossie/_loading.py "$compiler/_loading.py"
copy LICENSE "$compiler/LICENSE"
copy NOTICE "$compiler/NOTICE"
for file in lowering expander models _loading; do in_package "$compiler/$file.py"; done
echo '"""Apache Ossie'"'"'s metric compiler, copied by scripts/update-ossie.sh. Do not edit."""' \
  >"$compiler/__init__.py"

copy ost/src/ossie_ost/runner.py "$compliance/runner.py"
copy ost/src/ossie_ost/parser.py "$compliance/parser.py"
copy ost/src/ossie_ost/json_binding.py "$compliance/json_binding.py"
for file in runner parser json_binding; do in_tests "$compliance/$file.py"; done
echo '"""Apache Ossie'"'"'s compliance suite, copied by scripts/update-ossie.sh. Do not edit."""' \
  >"$compliance/__init__.py"
while IFS= read -r path; do
  copy "$path" "$compliance/${path#compliance/}"
done < <(git -C "$checkout" ls-tree -r --name-only "$commit" compliance/wide_table)
while IFS= read -r path; do
  copy "$path" "$compliance/${path#ost/src/ossie_ost/}"
done < <(git -C "$checkout" ls-tree -r --name-only "$commit" ost/src/ossie_ost/fixtures)

# What exports and imports are checked against. The version is in the file name:
# a new one is a change to apps/api/src/standards/ossie.ts as well.
version="$(git -C "$checkout" show "$commit:core-spec/ossie-schema.json" |
  python3 -c 'import json, sys; print(json.load(sys.stdin)["properties"]["version"]["const"])')"
copy core-spec/ossie-schema.json "$standards/ossie-core-$version.schema.json"
copy ontology/ontology.json "$standards/ossie-ontology-$version.schema.json"
copy ontology/mapping.json "$standards/ossie-mapping-$version.schema.json"

left="$(grep -rnE '^(from|import) ossie' "$compiler" "$compliance" --include='*.py' || true)"
if [[ -n "$left" ]]; then
  echo "Imports that were not rewritten:" >&2
  echo "$left" >&2
  exit 1
fi

{
  echo "repository: https://github.com/apache/ossie"
  echo "commit: $commit"
  echo "date: $date"
  echo "sha256 (as copied, import paths rewritten):"
  (cd "$compiler" && shasum -a 256 LICENSE NOTICE ./*.py | sed 's|\./||; s/^/  /')
} >"$compiler/UPSTREAM"

echo "Apache Ossie $commit ($date) copied."

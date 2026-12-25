#!/usr/bin/env bash
# Moves the dependencies of a Helm chart to their newest version within the same
# major, and Chart.lock with them. Prints one line per change; newer majors are
# only named (on stderr), they need a look at the values.
#
#   scripts/update-chart-deps.sh helm/otel-receiver
set -euo pipefail

chart=${1:?usage: update-chart-deps.sh <chart directory>}
file="$chart/Chart.yaml"

newest() { # newest <repository> <chart> [constraint]
  helm show chart "$2" --repo "$1" ${3:+--version "$3"} | sed -n 's/^version: *//p' | tr -d "\"'"
}

changed=0
while read -r name version repository; do
  new=$(newest "$repository" "$name" "^${version%%.*}")
  [ -n "$new" ] || { echo "No version of $name in $repository" >&2; exit 1; }
  if [ "$new" != "$version" ]; then
    echo "$name: $version -> $new"
    # Only that one line, so the comments and quotes of the file stay.
    awk -v name="$name" -v old="$version" -v new="$new" '
      $1 == "-" && $2 == "name:" { here = ($3 == name) }
      here && $1 == "version:" { sub(old, new); here = 0 }
      { print }' "$file" > "$file.new"
    mv "$file.new" "$file"
    changed=1
  fi
  latest=$(newest "$repository" "$name")
  [ "${latest%%.*}" = "${version%%.*}" ] || echo "$name: major ${latest} is out" >&2
done < <(awk '
  /^dependencies:/ { on = 1; next }
  on && $1 == "-" && $2 == "name:" { name = $3 }
  on && $1 == "version:" { gsub(/["'"'"']/, "", $2); version = $2 }
  on && $1 == "repository:" { gsub(/["'"'"']/, "", $2); print name, version, $2 }' "$file")

[ "$changed" = 0 ] || helm dependency update "$chart" >&2

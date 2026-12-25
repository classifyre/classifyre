#!/usr/bin/env bash
# Opens the pull request for a branch a scheduled workflow just pushed, or
# updates the one that is open.
#
#   scripts/open-deps-pr.sh <branch> <title> <body>
#
# Needs GH_TOKEN with pull-requests: write and GH_REPO, and the setting
# "Allow GitHub Actions to create and approve pull requests".
set -euo pipefail

branch=$1 title=$2 body=$3

if [ -n "$(gh pr list --head "$branch" --state open --json number --jq '.[].number')" ]; then
  gh pr edit "$branch" --title "$title" --body "$body"
else
  gh pr create --base "${BASE:-develop}" --head "$branch" --title "$title" \
    --label skip-changelog --label dependencies --body "$body"
fi

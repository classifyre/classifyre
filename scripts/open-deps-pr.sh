#!/usr/bin/env bash
# Offers a branch a scheduled workflow just pushed for review: as a pull
# request, or, where GitHub Actions may not open one (Settings → Actions →
# General → "Allow GitHub Actions to create and approve pull requests"), as an
# issue with the link that opens it. Without the issue such a branch goes
# unnoticed: nobody watches a scheduled run.
#
#   scripts/open-deps-pr.sh <branch> <title> <body>   offer it
#   scripts/open-deps-pr.sh --none <title>            nothing to offer (any more)
#
# Needs GH_TOKEN with pull-requests: write and issues: write, and GH_REPO.
set -euo pipefail

BASE=${BASE:-develop}
SERVER=${GITHUB_SERVER_URL:-https://github.com}

issue_number() {
  gh issue list --state open --label dependencies --limit 200 --json number,title |
    jq -r --arg title "$1" '[.[] | select(.title == $title)][0].number // empty'
}

if [ "$1" = --none ]; then
  issue=$(issue_number "$2")
  [ -z "$issue" ] || gh issue close "$issue" --comment "Everything is current."
  exit 0
fi

branch=$1 title=$2 body=$3
issue=$(issue_number "$title")

if [ -n "$(gh pr list --head "$branch" --state open --json number --jq '.[].number')" ]; then
  gh pr edit "$branch" --body "$body"
elif ! gh pr create --base "$BASE" --head "$branch" --title "$title" \
  --label skip-changelog --label dependencies --body "$body"; then
  url="${SERVER}/${GH_REPO}/compare/${BASE}...${branch}?expand=1&labels=skip-changelog,dependencies"
  echo "::warning::GitHub Actions may not open pull requests here; offering ${branch} as an issue instead."
  body="**[Open the pull request](${url})**"$'\n\n'"${body}"
  if [ -n "$issue" ]; then
    gh issue edit "$issue" --body "$body"
  else
    gh issue create --title "$title" --label dependencies --body "$body"
  fi
  exit 0
fi
[ -z "$issue" ] || gh issue close "$issue" --comment "There is a pull request for it now."

#!/usr/bin/env bash
# Zeigt die offenen Factory-Aufgaben eines Projekts. Liest nur.
#   stand.sh [projekt]     ohne Angabe: Projekt der Session, sonst alle
# Je Aufgabe ein Block: Nummer, Titel, Zustand, Link, Pull Request, letzte Meldung der Factory.
set -uo pipefail
. "$(dirname "$0")/_lib.sh"
ziel_bestimmen "${1:-}"
stand() {
R="$1"
echo "##### PROJEKT $R"
if ! LISTE=$(gh api "repos/$R/issues?labels=factory&state=open&per_page=100" \
  --jq '.[] | select(.pull_request|not) | [(.number|tostring), ((.labels|map(.name)|map(select(startswith("factory:")))|first) // "keines"), .html_url, ([(.body // "")|match("(?m)^Nach:[ ]*(#[0-9, #]+)")|.captures[0].string]|first // "-"), .title] | @tsv' 2>&1); then
  echo "NICHT-LESBAR $R: $(echo "$LISTE" | tail -1)"
  return 0
fi
[ -n "$LISTE" ] || { echo "KEINE-OFFENEN-AUFGABEN $R"; return 0; }
while IFS=$'\t' read -r nr zustand url nach titel; do
  echo "=== #$nr $titel"
  echo "zustand: $zustand"
  echo "link: $url"
  [ "$nach" = "-" ] || echo "baut-auf: $nach"
  pr=$(gh api "repos/$R/pulls?state=open&per_page=100" --jq ".[] | select(.head.ref==\"factory/$nr\") | .html_url" 2>/dev/null | head -1)
  echo "pull-request: ${pr:-keiner}"
  echo "letzte-meldung:"
  gh api "repos/$R/issues/$nr/comments?per_page=100" \
    --jq '[.[] | select(.body|contains("<!-- software-factory:"))] | last | if . then "\(.created_at)\n\(.body[0:1500])" else "keine" end' 2>/dev/null || echo "nicht lesbar"
  echo
done <<< "$LISTE"
}
while IFS= read -r z; do [ -n "$z" ] && stand "$z"; done <<< "$ZIELE"

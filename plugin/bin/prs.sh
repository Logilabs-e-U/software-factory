#!/usr/bin/env bash
# Zeigt die offenen Pull Requests eines Projekts mit dem Stand der zugehörigen Factory-Aufgabe. Liest nur.
#   prs.sh <besitzer>/<repo>
set -uo pipefail
R="${1:?Aufruf: prs.sh <besitzer>/<repo>}"
case "$R" in */*) ;; *) echo "Erwartet wird <besitzer>/<repo>, nicht: $R"; exit 2 ;; esac
if ! LISTE=$(gh api "repos/$R/pulls?state=open&per_page=100" \
  --jq '.[] | [(.number|tostring), .head.ref, (.draft|tostring), .html_url, .title] | @tsv' 2>&1); then
  echo "NICHT-LESBAR $R: $(echo "$LISTE" | tail -1)"
  exit 2
fi
[ -n "$LISTE" ] || { echo "KEINE-OFFENEN-PULL-REQUESTS $R"; exit 0; }
while IFS=$'\t' read -r nr branch entwurf url titel; do
  echo "=== PR #$nr $titel"
  echo "link: $url"
  echo "branch: $branch"
  echo "entwurf: $entwurf"
  gh api "repos/$R/pulls/$nr" --jq '"umfang: \(.changed_files) Dateien, +\(.additions) -\(.deletions)\nzusammenfuehrbar: \(.mergeable // "noch unbekannt") (\(.mergeable_state))"' 2>/dev/null || echo "umfang: nicht lesbar"
  echo "dateien:"
  gh api "repos/$R/pulls/$nr/files?per_page=100" --jq '.[] | "  \(.status) \(.filename)"' 2>/dev/null | head -60
  case "$branch" in
    factory/*)
      a="${branch#factory/}"
      echo "aufgabe: #$a"
      gh api "repos/$R/issues/$a" --jq '"aufgabe-titel: \(.title)\naufgabe-zustand: \((.labels|map(.name)|map(select(startswith("factory:")))|first) // "keines")"' 2>/dev/null || echo "aufgabe: nicht lesbar"
      echo "letzte-meldung-der-factory:"
      gh api "repos/$R/issues/$a/comments?per_page=100" \
        --jq '[.[] | select(.body|contains("<!-- software-factory:"))] | last | if . then "\(.created_at)\n\(.body[0:3000])" else "keine" end' 2>/dev/null || echo "nicht lesbar"
      ;;
    *) echo "aufgabe: keine (nicht von der Factory)" ;;
  esac
  echo
done <<< "$LISTE"

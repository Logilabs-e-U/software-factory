#!/usr/bin/env bash
# Zeigt die offenen Pull Requests eines Projekts mit dem Stand der zugehörigen Factory-Aufgabe. Liest nur.
#   prs.sh [projekt] [nummer]     ohne Projekt: Projekt der Session, sonst alle
set -uo pipefail
. "$(dirname "$0")/_lib.sh"
# Eine reine Zahl als erstes Wort ist die Nummer eines Pull Requests, kein Projekt.
case "${1:-}" in ''|*[!0-9]*) WORT="${1:-}" ;; *) WORT="" ;; esac
ziel_bestimmen "$WORT"
vorschau() { gh api "repos/$R/issues/$1/comments?per_page=100" --jq '[.[] | select(.body|contains("<!-- software-factory:preview -->"))] | last | if . then "vorschau: \(.body | capture("(?<l>https?://[^ \n]+)").l)" else "vorschau: keine" end' 2>/dev/null || echo "vorschau: nicht lesbar"; }
prs() {
R="$1"
echo "##### PROJEKT $R"
if ! LISTE=$(gh api "repos/$R/pulls?state=open&per_page=100" \
  --jq '.[] | [(.number|tostring), .head.ref, (.draft|tostring), .html_url, .title] | @tsv' 2>&1); then
  echo "NICHT-LESBAR $R: $(echo "$LISTE" | tail -1)"
  return 0
fi
[ -n "$LISTE" ] || { echo "KEINE-OFFENEN-PULL-REQUESTS $R"; return 0; }
while IFS=$'\t' read -r nr branch entwurf url titel; do
  echo "=== PR #$nr $titel"
  echo "link: $url"
  echo "branch: $branch"
  echo "entwurf: $entwurf"
  gh api "repos/$R/pulls/$nr" --jq '"stand: \(.head.sha)\nherkunft: \(if .head.repo.full_name == .base.repo.full_name then "dieses Repo" else "FREMDES REPO, nicht von der Factory" end)\nziel: \(.base.ref)\numfang: \(.changed_files) Dateien, +\(.additions) -\(.deletions)\nzusammenfuehrbar: \(.mergeable // "noch unbekannt") (\(.mergeable_state))"' 2>/dev/null || echo "umfang: nicht lesbar"
  echo "dateien:"
  gh api "repos/$R/pulls/$nr/files?per_page=100" --jq '.[] | "  \(.status) \(.filename)"' 2>/dev/null | head -60
  case "$branch" in
    factory/*)
      a="${branch#factory/}"
      echo "aufgabe: #$a"
      gh api "repos/$R/issues/$a" --jq '"aufgabe-titel: \(.title)\naufgabe-zustand: \((.labels|map(.name)|map(select(startswith("factory:")))|first) // "keines")"' 2>/dev/null || echo "aufgabe: nicht lesbar"
      vorschau "$nr"
      echo "letzte-meldung-der-factory:"
      gh api "repos/$R/issues/$a/comments?per_page=100" \
        --jq '[.[] | select(.body|contains("<!-- software-factory:"))] | last | if . then "\(.created_at)\n\(.body[0:20000])\(if (.body|length) > 20000 then "\n(gekürzt, Rest am Issue)" else "" end)" else "keine" end' 2>/dev/null || echo "nicht lesbar"
      ;;
    factory-teststand)
      echo "aufgabe: Teststand (mehrere abgenommene Features zusammen)"
      gh api "repos/$R/pulls/$nr" --jq '.body[0:6000]' 2>/dev/null || echo "nicht lesbar"
      vorschau "$nr" ;;
    *) echo "aufgabe: keine (nicht von der Factory)" ;;
  esac
  echo
done <<< "$LISTE"
}
while IFS= read -r z; do [ -n "$z" ] && prs "$z"; done <<< "$ZIELE"

#!/usr/bin/env bash
# Führt einen Pull Request der Factory zusammen, wenn die Abnahme bestanden ist.
#   merge.sh <besitzer>/<repo> <nummer>
set -euo pipefail
R="${1:-}"; NR="${2:-}"
fail() { echo "NICHT-ZUSAMMENGEFUEHRT: $*"; exit 1; }
[[ "$R" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail "Erwartet wird <besitzer>/<repo>."
[[ "$NR" =~ ^[0-9]+$ ]] || fail "Nummer des Pull Requests fehlt."
PR="$(gh api "repos/$R/pulls/$NR" --jq '[.state, .head.ref, (.draft|tostring), (.mergeable|tostring), .head.sha, .title] | @tsv' 2>/dev/null)" || fail "Pull Request $NR in $R nicht gefunden."
IFS=$'\t' read -r zustand branch entwurf mergeable sha titel <<< "$PR"
[ "$zustand" = "open" ] || fail "Pull Request $NR ist nicht offen (Zustand: $zustand)."
case "$branch" in factory/[0-9]*) ;; *) fail "Pull Request $NR stammt nicht von der Factory (Branch $branch). Bitte auf GitHub zusammenführen." ;; esac
[ "$entwurf" = "false" ] || fail "Pull Request $NR ist noch ein Entwurf."
A="${branch#factory/}"
STUFE="$(gh api "repos/$R/issues/$A" --jq '(.labels|map(.name)|map(select(startswith("factory:")))|first) // "keines"' 2>/dev/null)" || fail "Aufgabe #$A nicht lesbar."
[ "$STUFE" = "factory:review" ] || fail "Aufgabe #$A steht auf $STUFE, nicht auf factory:review. Die Abnahme ist nicht bestanden oder läuft noch."
[ "$mergeable" != "false" ] || fail "Konflikt mit dem Standard-Branch. Änderung bei der Factory verlangen."
if [ "${FACTORY_PROBE:-0}" = 1 ]; then echo "PROBE: würde zusammenführen: $R #$NR ($sha)"; exit 0; fi
# Nur genau den geprüften Stand zusammenführen: Kommt inzwischen ein neuer Commit, lehnt GitHub ab.
gh api -X PUT "repos/$R/pulls/$NR/merge" -f merge_method=merge -f sha="$sha" --jq .message >/dev/null
echo "ZUSAMMENGEFUEHRT: $R #$NR „$titel“ (Commit ${sha:0:7}), Aufgabe #$A"
echo "link: https://github.com/$R/pull/$NR"

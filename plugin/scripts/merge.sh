#!/usr/bin/env bash
# Führt einen Pull Request der Factory zusammen, wenn die Abnahme bestanden ist.
#   merge.sh <besitzer>/<repo> <nummer> <stand>     stand = Commit aus der Zeile "stand:" von prs.sh
set -euo pipefail
R="${1:-}"; NR="${2:-}"; STAND="${3:-}"
fail() { echo "NICHT-ZUSAMMENGEFUEHRT: $*"; exit 1; }
[[ "$R" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail "Erwartet wird <besitzer>/<repo>."
[[ "$NR" =~ ^[0-9]+$ ]] || fail "Nummer des Pull Requests fehlt."
PR="$(gh api "repos/$R/pulls/$NR" --jq '[.state, .base.ref, .head.ref, (.draft|tostring), (.mergeable|tostring), .head.sha, (.head.repo.full_name // "keins"), .title] | @tsv' 2>/dev/null)" || fail "Pull Request $NR in $R nicht gefunden."
IFS=$'\t' read -r zustand ziel branch entwurf mergeable sha herkunft titel <<< "$PR"
[ "$zustand" = "open" ] || fail "Pull Request $NR ist nicht offen (Zustand: $zustand)."
[ "${herkunft,,}" = "${R,,}" ] || fail "Pull Request $NR kommt aus einem fremden Repo ($herkunft), nicht von der Factory."
case "$branch" in factory-teststand|factory/[0-9]*) ;; *) fail "Pull Request $NR stammt nicht von der Factory (Branch $branch). Bitte auf GitHub zusammenführen." ;; esac
[ "$entwurf" = "false" ] || fail "Pull Request $NR ist noch ein Entwurf."
if [ "$branch" = factory-teststand ]; then
  # Alle Features darin sind einzeln abgenommen. Ziel darf nur der Standard-Branch sein.
  [ "$ziel" = "$(gh api "repos/$R" --jq .default_branch 2>/dev/null)" ] || fail "Der Teststand geht nur in den Standard-Branch, dieser Pull Request zielt auf $ziel."
  A="Teststand"
else
A="${branch#factory/}"
STUFE="$(gh api "repos/$R/issues/$A" --jq '(.labels|map(.name)|map(select(startswith("factory:")))|first) // "keines"' 2>/dev/null)" || fail "Aufgabe #$A nicht lesbar."
[ "$STUFE" = "factory:review" ] || fail "Aufgabe #$A steht auf $STUFE, nicht auf factory:review. Die Abnahme ist nicht bestanden oder läuft noch."
fi
[ -n "$STAND" ] || fail "Der angezeigte Stand fehlt (Zeile „stand:“ aus den Daten von prs.sh)."
[ "$STAND" = "$sha" ] || fail "Seit der Anzeige ist etwas dazugekommen. Bitte die Daten neu holen und noch einmal ansehen."
[ "$mergeable" != "false" ] || { [ "$branch" = factory-teststand ] && fail "Konflikt zwischen Teststand und Standard-Branch. Mit /factory:bug eine Aufgabe „Konflikt zwischen Teststand und Hauptstand lösen“ anlegen, die Factory löst ihn beim Bauen."; fail "Konflikt mit dem Standard-Branch. Änderung bei der Factory verlangen."; }
if [ "${FACTORY_PROBE:-0}" = 1 ]; then echo "PROBE: würde zusammenführen: $R #$NR ($sha)"; exit 0; fi
# Nur genau den geprüften Stand zusammenführen: Kommt inzwischen ein neuer Commit, lehnt GitHub ab.
gh api -X PUT "repos/$R/pulls/$NR/merge" -f merge_method=merge -f sha="$sha" --jq .message >/dev/null
echo "ZUSAMMENGEFUEHRT: $R #$NR „$titel“ (Commit ${sha:0:7}) in $ziel, Aufgabe: $A"
echo "link: https://github.com/$R/pull/$NR"

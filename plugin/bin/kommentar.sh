#!/usr/bin/env bash
# Schickt eine Antwort oder einen Änderungswunsch an die Factory (Kommentar an der Aufgabe).
#   kommentar.sh <besitzer>/<repo> <nummer-der-aufgabe> <datei-mit-text>
set -euo pipefail
R="${1:-}"; NR="${2:-}"; DATEI="${3:-}"
fail() { echo "FEHLER: $*"; exit 1; }
[[ "$R" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail "Erwartet wird <besitzer>/<repo>."
[[ "$NR" =~ ^[0-9]+$ ]] || fail "Nummer der Aufgabe fehlt."
[ -s "$DATEI" ] || fail "Textdatei fehlt oder ist leer: $DATEI"
grep -q 'software-factory:' "$DATEI" && fail "Der Text enthält eine Markierung der Factory."
INFO="$(gh api "repos/$R/issues/$NR" --jq '[.state, (has("pull_request")|tostring), ((.labels|map(.name)|index("factory")) != null | tostring)] | @tsv' 2>/dev/null)" || fail "Aufgabe #$NR in $R nicht gefunden."
IFS=$'\t' read -r zustand istpr hatlabel <<< "$INFO"
[ "$istpr" = "false" ] || fail "#$NR ist ein Pull Request. Die Factory liest Antworten nur an der Aufgabe."
[ "$hatlabel" = "true" ] || fail "#$NR ist keine Aufgabe der Factory (Label factory fehlt)."
[ "$zustand" = "open" ] || fail "Aufgabe #$NR ist geschlossen."
if [ "${FACTORY_PROBE:-0}" = 1 ]; then echo "PROBE: würde kommentieren: $R #$NR"; exit 0; fi
URL="$(gh api "repos/$R/issues/$NR/comments" -F body=@"$DATEI" --jq .html_url)"
echo "GESENDET: $URL"

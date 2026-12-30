#!/usr/bin/env bash
# Legt eine Aufgabe für die Factory an (GitHub-Issue mit dem Label factory).
#   aufgabe.sh <besitzer>/<repo> <datei-mit-text> <titel ...>
set -euo pipefail
R="${1:-}"; DATEI="${2:-}"; shift 2 2>/dev/null || true
TITEL="$*"
fail() { echo "FEHLER: $*"; exit 1; }
[[ "$R" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail "Erwartet wird <besitzer>/<repo>."
[ -f "$DATEI" ] || fail "Textdatei nicht gefunden: $DATEI"
[ -n "$TITEL" ] || fail "Titel fehlt."
[ "${#TITEL}" -le 200 ] || fail "Titel zu lang (höchstens 200 Zeichen)."
[ -s "$DATEI" ] || fail "Der Text ist leer."
grep -q 'software-factory:' "$DATEI" && fail "Der Text enthält eine Markierung der Factory. So würde die Aufgabe falsch gelesen."
gh api "repos/$R/contents/.factory/setup.json" --jq .path >/dev/null 2>&1 || fail "$R ist kein Factory-Projekt (keine .factory/setup.json) oder nicht lesbar."
# Doppelte Übergabe eines Features verhindern: gleicher Anfang "PROJ-X:" in einer offenen Aufgabe.
case "$TITEL" in
  PROJ-[0-9]*:*)
    ID="${TITEL%%:*}"
    DOPPELT="$(gh api "repos/$R/issues?labels=factory&state=open&per_page=100" --jq ".[] | select(.pull_request|not) | select(.title|startswith(\"$ID:\")) | .html_url" 2>/dev/null | head -1 || true)"
    [ -z "$DOPPELT" ] || fail "$ID ist schon übergeben: $DOPPELT"
    ;;
esac
if [ "${FACTORY_PROBE:-0}" = 1 ]; then echo "PROBE: würde anlegen in $R: $TITEL"; exit 0; fi
URL="$(gh api "repos/$R/issues" -f title="$TITEL" -F body=@"$DATEI" -f 'labels[]=factory' --jq .html_url)"
echo "ANGELEGT: $URL"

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
if grep -qiE '^[*_ -]*Nach[*_]*:' "$DATEI"; then
  ! grep -iE '^[*_ -]*Nach[*_]*:' "$DATEI" | grep -qvE '^Nach: #[0-9]+(, ?#[0-9]+)*$' || fail "Die Zeile „Nach:“ braucht genau die Form „Nach: #12“ oder „Nach: #12, #13“."
  gh api "repos/$R/labels/factory%3Astaged" --jq .name >/dev/null 2>&1 || fail "Der Factory-Server kennt noch keine Reihenfolge, die Pakete würden alle sofort starten. Erst den Server aktualisieren: /factory:server aktualisieren"
fi
gh api "repos/$R/contents/.factory/setup.json" --jq .path >/dev/null 2>&1 || fail "$R ist kein Factory-Projekt (keine .factory/setup.json) oder nicht lesbar."
# Offene Factory-Aufgaben mit gleichem Anfang "PROJ-X:", älteste zuerst: "<nummer> <link>"
offene() { gh api "repos/$R/issues?labels=factory&state=open&sort=created&direction=asc&per_page=100" --jq ".[] | select(.pull_request|not) | select(.title|startswith(\"$ID:\")) | \"\(.number) \(.html_url)\""; }
# Doppelte Übergabe eines Features verhindern. Lässt sich das nicht prüfen, wird nichts angelegt.
ID=""
case "$TITEL" in
  PROJ-[0-9]*:*)
    ID="${TITEL%%:*}"
    LISTE="$(offene 2>/dev/null)" || fail "Offene Aufgaben nicht lesbar, deshalb nichts angelegt. Bitte noch einmal versuchen."
    [ -z "$LISTE" ] || fail "$ID ist schon übergeben: $(head -1 <<< "$LISTE" | cut -d' ' -f2)"
    ! grep -q '^Spec:' "$DATEI" || grep -qE '^Spec: features/[^[:space:]/]+/spec\.md$' "$DATEI" || fail "Die Zeile „Spec:“ braucht den Pfad features/<ordner>/spec.md, der Ordner ohne Leerzeichen."
    ! grep -q '^Spec:' "$DATEI" || grep -qE '^Freigabe: [0-9a-f]{40}$' "$DATEI" || fail "Im Text fehlt die Zeile „Freigabe: <commit>“ aus den Daten von spec.sh."
    ;;
esac
if [ "${FACTORY_PROBE:-0}" = 1 ]; then echo "PROBE: würde anlegen in $R: $TITEL"; exit 0; fi
URL="$(gh api "repos/$R/issues" -f title="$TITEL" -F body=@"$DATEI" -f 'labels[]=factory' --jq .html_url)"
# Zwei gleichzeitige Übergaben: Die ältere Aufgabe bleibt, die eigene wird sofort wieder geschlossen.
if [ -n "$ID" ]; then
  NR="${URL##*/}"; sleep 2
  ERSTE="$(offene 2>/dev/null | head -1 || true)"
  if [ -n "$ERSTE" ] && [ "${ERSTE%% *}" -lt "$NR" ]; then
    gh api -X PATCH "repos/$R/issues/$NR" -f state=closed -f state_reason=not_planned >/dev/null || fail "$ID wurde doppelt angelegt. Bitte diese Aufgabe schließen: $URL"
    fail "$ID wurde gleichzeitig schon übergeben: ${ERSTE#* } (die doppelte Aufgabe #$NR ist wieder geschlossen)"
  fi
fi
echo "ANGELEGT: $URL"

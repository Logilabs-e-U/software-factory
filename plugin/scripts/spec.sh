#!/usr/bin/env bash
# Holt alles, was die Übergabe eines Features braucht. Liest nur.
#   spec.sh <projekt> <PROJ-X>
set -uo pipefail
. "$(dirname "$0")/_lib.sh"
WORT="${1:-}"; ID="${2:-}"
# Nur "PROJ-X" angegeben: Projekt der Session.
case "$WORT" in [Pp][Rr][Oo][Jj]-[0-9]*) ID="$WORT"; WORT="" ;; esac
case "$ID" in [Pp][Rr][Oo][Jj]-[0-9]*) ID="PROJ-${ID#*-}" ;; *) echo "FEATURE-FEHLT: Erwartet wird PROJ-<zahl>."; exit 2 ;; esac
case "$ID" in *[!A-Za-z0-9-]*) echo "UNGUELTIG: $ID"; exit 2 ;; esac
ziel_bestimmen "$WORT"
[ "$(printf '%s\n' "$ZIELE" | wc -l)" = 1 ] || { echo "PROJEKT-FEHLT: Mehrere Projekte möglich, bitte eines nennen:"; printf '%s\n' "$ZIELE" | sed 's/^/  /'; exit 4; }
R="$ZIELE"
echo "projekt: $R"
if gh api "repos/$R/labels/factory:new" --jq .name >/dev/null 2>&1; then echo "angebunden: ja"; else echo "angebunden: nein"; fi
B="$(gh api "repos/$R" --jq .default_branch 2>/dev/null)" || { echo "NICHT-LESBAR $R"; exit 2; }
echo "standard-branch: $B"
# Alles ab hier aus genau einem Commit lesen: Diese Fassung gibt der Nutzer mit der Übergabe frei.
F="$(gh api "repos/$R/commits/$B" --jq .sha 2>/dev/null)" || { echo "NICHT-LESBAR $R"; exit 2; }
echo "freigabe: $F"
O="$(gh api "repos/$R/contents/features?ref=$F" --jq '.[] | select(.type=="dir") | .name' 2>/dev/null | grep -i "^$ID-" | head -1 || true)"
if [ -z "$O" ]; then echo "SPEC-FEHLT: Auf $B gibt es keinen Ordner features/$ID-*"; else
  echo "spec-pfad: features/$O/spec.md"
  if S="$(gh api "repos/$R/contents/features/$O/spec.md?ref=$F" --jq .content 2>/dev/null)"; then
    echo "----- SPEC ANFANG -----"; printf '%s' "$S" | base64 -d; echo; echo "----- SPEC ENDE -----"
    # Entwürfe, auf die die Spec verweist, müssen auf demselben Branch liegen: Die Factory liest nur dort.
    V="$(printf '%s' "$S" | base64 -d | grep -oE 'docs/concept/[A-Za-z0-9_./-]+\.(png|html|md)' | sort -u || true)"
    if [ -n "$V" ]; then
      echo "konzept-dateien:"
      BAUM="$(gh api "repos/$R/git/trees/$F?recursive=1" --jq '.tree[] | select(.type=="blob") | .path' 2>/dev/null || true)"
      while IFS= read -r v; do
        if [ -z "$BAUM" ]; then echo "  nicht prüfbar $v"
        elif grep -qxF -- "$v" <<< "$BAUM"; then echo "  vorhanden $v"
        else echo "  KONZEPT-FEHLT $v"; fi
      done <<< "$V"
    fi
  else echo "SPEC-FEHLT: features/$O/spec.md liegt nicht auf $B"; fi
fi
echo "offene-factory-aufgaben:"
gh api "repos/$R/issues?labels=factory&state=open&per_page=100" --jq '.[] | select(.pull_request|not) | "  #\(.number) \(.title)"' 2>/dev/null || echo "  nicht lesbar"

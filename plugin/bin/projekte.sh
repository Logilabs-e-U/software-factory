#!/usr/bin/env bash
# Listet die Factory-Projekte. Liest nur.
#   projekte.sh
# Ausgabe je Zeile, durch Tab getrennt: repo, angebunden (ja|nein|nicht-lesbar), offene Aufgaben
set -uo pipefail
. "$(dirname "$0")/_lib.sh"
LISTE="$(projekte_holen)"
case "$LISTE" in "#factory.json"*) echo "QUELLE: factory.json (Organisation nicht auflistbar, Liste kann unvollständig sein)" ;; esac
LISTE="$(printf '%s\n' "$LISTE" | grep -v '^#' || true)"
HIER_P="$(projekt_hier)"
[ -n "$HIER_P" ] && echo "PROJEKT-DER-SESSION: $HIER_P"
printf 'repo\tangebunden\toffen\n'
while IFS=$'\t' read -r r an; do
  [ -n "$r" ] || continue
  if [ "$an" = "nicht-lesbar" ]; then n="?"; else
    n=$(gh api "repos/$r/issues?labels=factory&state=open&per_page=100" --jq '[.[] | select(.pull_request|not)] | length' 2>/dev/null || echo "?")
  fi
  printf '%s\t%s\t%s\n' "$r" "$an" "$n"
done <<< "$LISTE"

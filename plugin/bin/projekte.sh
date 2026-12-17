#!/usr/bin/env bash
# Listet die Factory-Projekte einer Organisation. Liest nur.
#   projekte.sh [organisation]
# Ausgabe je Zeile, durch Tab getrennt: repo, angebunden (ja|nein), offene Aufgaben
set -uo pipefail
HIER="$(cd "$(dirname "$0")/.." && pwd)"
wert() { sed -n "s/.*\"$1\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" "$HIER/factory.json" | head -1; }
ORG="${1:-$(wert organisation)}"
VORLAGE="$(wert vorlage)"
if ! REPOS=$(gh api "orgs/$ORG/repos?per_page=100&sort=pushed" --jq '.[] | select(.archived|not) | .full_name' 2>&1); then
  # Cloud-Sessions dürfen die Organisation nicht auflisten: dann die Liste aus factory.json nehmen.
  REPOS=$(tr -d '\n' < "$HIER/factory.json" | sed -n 's/.*"projekte"[[:space:]]*:[[:space:]]*\[\([^]]*\)\].*/\1/p' | tr ',' '\n' | sed 's/[" ]//g')
  echo "QUELLE: factory.json (Organisation nicht auflistbar)"
  FEST=1
fi
printf 'repo\tangebunden\toffen\n'
while IFS= read -r r; do
  [ -n "$r" ] || continue
  [ "$r" = "$VORLAGE" ] && continue
  if ! gh api "repos/$r/contents/.factory/setup.json" --jq .path >/dev/null 2>&1; then
    # Aus der festen Liste: Projekt ist bekannt, aber von dieser Session aus nicht lesbar.
    [ "${FEST:-0}" = 1 ] && printf '%s\t%s\t%s\n' "$r" "nicht-lesbar" "?"
    continue
  fi
  if gh api "repos/$r/labels/factory:new" --jq .name >/dev/null 2>&1; then an=ja; else an=nein; fi
  n=$(gh api "repos/$r/issues?labels=factory&state=open&per_page=100" --jq '[.[] | select(.pull_request|not)] | length' 2>/dev/null || echo "?")
  printf '%s\t%s\t%s\n' "$r" "$an" "$n"
done <<< "$REPOS"

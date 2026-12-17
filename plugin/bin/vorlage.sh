#!/usr/bin/env bash
# Kopiert die Projekt-Vorlage des Plugins in einen Ordner. Überschreibt nichts.
#   vorlage.sh <zielordner>
# Ausgabe je Datei: "neu <pfad>" oder "vorhanden <pfad>" (dann unverändert gelassen).
set -euo pipefail
ZIEL="${1:?Aufruf: vorlage.sh <zielordner>}"
QUELLE="$(cd "$(dirname "$0")/.." && pwd)/template"
[ -d "$QUELLE" ] || { echo "Vorlage fehlt: $QUELLE"; exit 2; }
[ -d "$ZIEL" ] || { echo "Zielordner fehlt: $ZIEL"; exit 2; }
ZIEL="$(cd "$ZIEL" && pwd)"
case "$ZIEL/" in "$QUELLE"/*) echo "Ziel liegt in der Vorlage: $ZIEL"; exit 2 ;; esac
cd "$QUELLE"
find . -type f | sort | while IFS= read -r f; do
  f="${f#./}"
  # Zwei Namen sind in der Vorlage ohne Punkt abgelegt, damit sie im Factory-Repo nichts bewirken.
  case "$f" in
    gitignore) z=".gitignore" ;;
    factory/*) z=".factory/${f#factory/}" ;;
    *) z="$f" ;;
  esac
  if [ -e "$ZIEL/$z" ]; then
    echo "vorhanden $z"
  else
    mkdir -p "$(dirname "$ZIEL/$z")"
    cp "$f" "$ZIEL/$z"
    echo "neu $z"
  fi
done

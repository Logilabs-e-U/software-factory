#!/usr/bin/env bash
# Installiert das Factory-Plugin für Claude Code auf deinem Rechner (einmalig).
# Danach gibt es in jedem Projekt /factory:init, /factory:write-spec, /factory:to-factory,
# /factory:bug, /factory:status und /factory:projects.
#   ./scripts/install-local-skills.sh
# Updates: claude plugin marketplace update logilabs
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
command -v claude >/dev/null || { echo "Claude Code (Befehl 'claude') ist nicht installiert."; exit 1; }

# Frühere Fassung: Verknüpfungen unter ~/.claude/skills. Sie hätten Vorrang und sind veraltet.
for name in init write-spec to-factory; do
  link="$HOME/.claude/skills/$name"
  if [ -L "$link" ] && readlink "$link" | grep -q "local-skills"; then
    rm -f -- "$link"
    echo "  alte Verknüpfung /$name entfernt"
  fi
done

for name in init write-spec to-factory; do
  dir="$HOME/.claude/skills/$name"
  if [ -e "$dir" ] && [ ! -L "$dir" ]; then
    echo "  Hinweis: alter Skill /$name liegt noch unter $dir. Bitte löschen, sonst gibt es ihn doppelt."
  fi
done

claude plugin marketplace add "$ROOT" || claude plugin marketplace update logilabs
claude plugin install factory@logilabs
echo "Fertig. Claude Code neu starten, dann stehen die Befehle unter /factory: bereit."

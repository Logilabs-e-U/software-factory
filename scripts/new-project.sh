#!/usr/bin/env bash
# Legt ein neues Projekt aus der Factory-Vorlage (plugin/template) an und hängt es an deine Factory.
# Läuft auf deinem Rechner (nicht auf dem Server). In Claude geht dasselbe mit /factory:init.
#
#   ./scripts/new-project.sh <projektname> [--public]
#
# Einstellungen (Umgebungsvariablen oder ~/.config/software-factory/env):
#   FACTORY_SERVER    SSH-Ziel deines Servers, z. B. root@203.0.113.10
#   FACTORY_OWNER     Besitzer des neuen Repos, z. B. eine Organisation (Standard: Logilabs-e-U)
#   FACTORY_DIR       Pfad der Factory auf dem Server (Standard: /opt/software-factory)
set -euo pipefail
[ -f "$HOME/.config/software-factory/env" ] && . "$HOME/.config/software-factory/env"

NAME="${1:?Aufruf: ./scripts/new-project.sh <projektname> [--public]}"
VISIBILITY="--private"; [ "${2:-}" = "--public" ] && VISIBILITY="--public"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SERVER="${FACTORY_SERVER:?FACTORY_SERVER fehlt, z. B. export FACTORY_SERVER=root@1.2.3.4}"
FDIR="${FACTORY_DIR:-/opt/software-factory}"
OWNER="${FACTORY_OWNER:-Logilabs-e-U}"
REPO="$OWNER/$NAME"

[ -e "$NAME" ] && { echo "Den Ordner $NAME gibt es hier schon. Wähl einen anderen Namen oder verschieb den Ordner."; exit 1; }
if gh api "repos/$REPO" --jq .full_name >/dev/null 2>&1; then
  echo "Das Repo $REPO gibt es schon. Für ein bestehendes Repo: darin Claude starten und /factory:init ausführen."
  exit 1
fi
GIT_NAME="$(git config user.name || true)"; GIT_MAIL="$(git config user.email || true)"
[ -n "$GIT_NAME" ] || GIT_NAME="$(gh api user --jq .login)"
[ -n "$GIT_MAIL" ] || GIT_MAIL="$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"

echo "▶ Repo $REPO anlegen"
gh repo create "$REPO" $VISIBILITY --clone >/dev/null
cd "$NAME"

echo "▶ Vorlage einspielen"
"$ROOT/plugin/scripts/vorlage.sh" "$PWD"
git add -A
git -c user.name="$GIT_NAME" -c user.email="$GIT_MAIL" commit -q -m "Projekt aus der Factory-Vorlage angelegt"
git branch -M main
git push -q -u origin main

echo "▶ An die Factory auf $SERVER hängen"
ssh "$SERVER" "cd $FDIR && ./scripts/add-repo.sh $REPO" || {
  echo "Anbinden fehlgeschlagen. Meist fehlt die Freigabe: Repo $REPO im Factory-Token ergänzen,"
  echo "dann auf dem Server: cd $FDIR && ./scripts/add-repo.sh $REPO"
}

echo
echo "Fertig: $(pwd)"
echo "Nächste Schritte:"
echo "  1. Briefing in docs/briefing.md legen"
echo "  2. Claude Code hier starten und /factory:init ausführen"
echo "  3. Pro Feature: /factory:write-spec PROJ-X, dann /factory:to-factory PROJ-X"

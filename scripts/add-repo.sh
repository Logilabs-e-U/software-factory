#!/usr/bin/env bash
# Bindet ein GitHub-Repo an die Factory an: legt die Labels an, trägt das Repo in die Config ein
# und verknüpft es mit dem Board. Gibt es noch kein Board, wird eins angelegt.
#   ./scripts/add-repo.sh besitzer/repo
# Für jedes weitere Repo einfach erneut ausführen; alle Repos teilen sich ein Board.
#   ./scripts/add-repo.sh besitzer/repo --ohne-board   (kein Board anlegen, der Status steht dann nur als Label am Issue)
set -euo pipefail
USAGE="Aufruf: ./scripts/add-repo.sh besitzer/repo [--ohne-board]"
REPO=""; BOARD=1
for ARG in "$@"; do
  case "$ARG" in
    --ohne-board) BOARD=0 ;;
    -*) echo "Unbekannte Option: $ARG" >&2; echo "$USAGE" >&2; exit 2 ;;
    *) [ -z "$REPO" ] || { echo "$USAGE" >&2; exit 2; }; REPO="$ARG" ;;
  esac
done
[ -n "$REPO" ] || { echo "$USAGE" >&2; exit 2; }
CONF="${FACTORY_CONFIG:-/etc/software-factory/config.json}"
SECRETS="$(dirname "$CONF")/secrets.env"

# Mit Bot-Account: als der Bot arbeiten, nicht als der Mensch, der gerade angemeldet ist.
# So zeigt sich hier schon, ob der Token für dieses Repo reicht.
if [ -z "${GH_TOKEN:-}" ] && [ -r "$SECRETS" ] && grep -qE '^GH_TOKEN=.' "$SECRETS"; then
  # Wie systemd beim Einlesen der Datei: Leerraum und Zeilenende (auch CR) am Schluss sowie umschließende Anführungszeichen entfernen
  GH_TOKEN="$(grep -E '^GH_TOKEN=' "$SECRETS" | tail -n 1 | cut -d= -f2- | sed -E 's/[[:space:]]+$//; s/^"(.*)"$/\1/; s/^'"'"'(.*)'"'"'$/\1/')"
  if [ -n "$GH_TOKEN" ]; then export GH_TOKEN; else unset GH_TOKEN; fi
fi

gh repo view "$REPO" --json name >/dev/null 2>&1 || { echo "Repo $REPO nicht gefunden oder kein Zugriff (gh auth status prüfen)."; exit 1; }

label() { gh label create "$1" -R "$REPO" --color "$2" --description "$3" --force >/dev/null; echo "  ✓ $1"; }
echo "Labels in $REPO:"
label "factory"                "5319E7" "Die Software Factory soll dieses Issue bearbeiten"
label "factory:new"            "D4C5F9" "Factory: Neu, noch nicht geprüft"
label "factory:checking"       "BFD4F2" "Factory: prüft Spec bzw. Bug-Beschreibung"
label "factory:question"       "FBCA04" "Factory: Rückfrage, braucht eine Antwort von dir"
label "factory:rejected"       "B60205" "Factory: so nicht baubar, Spec überarbeiten"
label "factory:approved"       "8250DF" "Factory: freigegeben, wartet auf freien Platz"
label "factory:working"        "F9A03F" "Factory: in Arbeit (Architektur, Umsetzung, Tests)"
label "factory:accepting"      "1D76DB" "Factory: unabhängige Abnahme läuft"
label "factory:review"         "E99695" "Factory: PR bereit, du bist dran"
label "factory:staged"         "0E8A16" "Factory: bestanden, im Teststand"
label "factory:done"           "0E8A16" "Factory: gemergt"
label "factory:failed"         "D93F0B" "Factory: technisch hängen geblieben"
# Labels aus der ersten Version entfernen
for old in queued triage investigating implementing verifying pr waiting; do gh label delete "factory:$old" -R "$REPO" --yes >/dev/null 2>&1 || true; done

if [ -f "$CONF" ]; then
  TMP=$(mktemp)
  jq --arg r "$REPO" '.repos = ((.repos // []) | map(select(. != "DEIN-GITHUB-NAME/dein-repo")) + [$r] | unique)' "$CONF" > "$TMP" && mv "$TMP" "$CONF"
  echo "In $CONF eingetragen."
fi

# Factory-Repo für den Verbesserungs-Lauf: deine eigene Kopie (Fork), aus der dieser Server installiert wurde
if [ -f "$CONF" ] && jq -e '.factoryRepo == "AUTO"' "$CONF" >/dev/null 2>&1; then
  ORIGIN=$(git -C "$(dirname "$0")/.." remote get-url origin 2>/dev/null | sed -E 's#^(git@github\.com:|https://github\.com/)##; s#\.git$##')
  ME=$(gh api user --jq .login)
  FR=""
  if [ -n "$ORIGIN" ] && [ "${ORIGIN%%/*}" = "$ME" ]; then FR="$ORIGIN"
  # Mit Bot-Account gehört der Fork nicht dem angemeldeten Login: Es zählt, ob der Token dort schreiben darf
  elif [ -n "$ORIGIN" ] && [ "$(gh api "repos/$ORIGIN" --jq .permissions.push 2>/dev/null || true)" = "true" ]; then FR="$ORIGIN"; fi
  TMP=$(mktemp)
  jq --arg r "$FR" '.factoryRepo = $r' "$CONF" > "$TMP" && mv "$TMP" "$CONF"
  if [ -n "$FR" ]; then echo "Verbesserungs-Vorschläge landen in $FR."
  else echo "Hinweis: Für Verbesserungs-Vorschläge brauchst du eine eigene Kopie der Factory (Fork), siehe Anleitung."; fi
fi

# Board: vorhandenes verknüpfen, sonst einmalig anlegen
NEW_BOARD=0
if [ "$BOARD" = 0 ]; then
  echo "Ohne Board: Den Status siehst du als Label am Issue."
elif [ -f "$CONF" ]; then
  if ! jq -e '(.project.number | type) == "number" and .project.owner != "DEIN-GITHUB-NAME"' "$CONF" >/dev/null 2>&1; then
    OWNER="${REPO%%/*}"
    echo "Noch kein Board eingetragen, lege eins an ($OWNER):"
    if NR=$(gh project create --owner "$OWNER" --title "Software Factory" --format json --jq .number); then
      TMP=$(mktemp)
      jq --arg o "$OWNER" --argjson n "$NR" '.project = {owner: $o, number: $n}' "$CONF" > "$TMP" && mv "$TMP" "$CONF"
      echo "  ✓ Board $NR angelegt und in $CONF eingetragen"
      NEW_BOARD=1
    else
      # Kein Abbruch: Das Repo ist angebunden, die Factory arbeitet auch ohne Board (Status als Label am Issue)
      echo "  Board konnte nicht angelegt werden, es geht ohne Board weiter. Dem Token fehlt das Recht für Projects"
      echo "  (Login mit gh auth login: gh auth refresh -s project). Ohne diese Meldung: --ohne-board anhängen."
      BOARD=0
    fi
  fi
fi
if [ "$BOARD" = 1 ] && [ -f "$CONF" ]; then
  OWNER=$(jq -r '.project.owner' "$CONF"); NR=$(jq -r '.project.number' "$CONF")
  gh project link "$NR" --owner "$OWNER" --repo "$REPO" >/dev/null 2>&1 && echo "Mit Board $OWNER/$NR verknüpft." || true
  URL=$(gh project view "$NR" --owner "$OWNER" --format json --jq .url 2>/dev/null || true)
  [ -n "$URL" ] && echo "Board: $URL"
fi

# Neues Board: Runner neu starten, damit er die Spalten einrichtet
if [ "$NEW_BOARD" = 1 ] && systemctl is-active --quiet software-factory 2>/dev/null; then
  systemctl restart software-factory && echo "Runner neu gestartet, die Spalten erscheinen in wenigen Sekunden."
fi
echo "Fertig. Die Factory übernimmt Issues mit Label 'factory' in $REPO ab der nächsten Minute."

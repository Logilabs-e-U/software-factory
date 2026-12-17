#!/usr/bin/env bash
# Stellt die Factory vom eigenen GitHub-Account auf einen Bot-Account um. Läuft auf dem Server, als root.
#
#   ./scripts/use-bot-account.sh <login-des-bots> [bisheriger-login]
#
# Der bisherige Login wird aus dem alten Token gelesen. Nur wenn der schon abgelaufen ist, muss er dabeistehen.
#
# Vorher bei GitHub: Bot-Account anlegen, in die Organisation einladen, Rolle Write auf den Factory-Repos geben
# und als Bot einen Fine-grained Token für diese Repos erstellen (Contents, Issues, Pull requests: Read and write).
#
# Das Skript fragt den Token ab und prüft ihn, bevor es etwas ändert:
#   - gehört er wirklich dem genannten Bot?
#   - darf er in jedes angebundene Repo schreiben?
# Erst dann trägt es ihn ein. Der bisherige Login bleibt als Mensch berechtigt (allowedUsers) und als früherer
# Login der Factory bekannt (formerLogins, bis zum Zeitpunkt der Umstellung). Offene Aufgaben laufen deshalb weiter.
# Solange noch ein Lauf arbeitet, stellt das Skript nicht um: Der Lauf schreibt noch mit dem alten Token.
# Von beiden Dateien bleibt eine Sicherung mit der Endung .vor-bot liegen.
set -euo pipefail

BOT="${1:?Aufruf: ./scripts/use-bot-account.sh <login-des-bots> [bisheriger-login]}"
CONF="${FACTORY_CONFIG:-/etc/software-factory/config.json}"
SECRETS="$(dirname "$CONF")/secrets.env"
TMP_CONF=""; TMP_SECRETS=""
cleanup() { [ -z "$TMP_CONF" ] || rm -f -- "$TMP_CONF"; [ -z "$TMP_SECRETS" ] || rm -f -- "$TMP_SECRETS"; }
trap cleanup EXIT
fail() { echo "Abbruch: $*" >&2; echo "Es wurde nichts geändert." >&2; exit 1; }
lower() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]'; }

[ -f "$CONF" ] || fail "$CONF fehlt. Ist die Factory installiert?"
[ -f "$SECRETS" ] || fail "$SECRETS fehlt."
command -v jq >/dev/null && command -v gh >/dev/null || fail "jq und gh werden gebraucht."
jq -e 'type == "object"' "$CONF" >/dev/null 2>&1 || fail "$CONF ist kein gültiges JSON."

# Wert einer Zeile NAME=wert so lesen, wie systemd es tut (Leerraum am Ende und umschließende Anführungszeichen weg)
secret() { grep -E "^$1=" "$SECRETS" | tail -n 1 | cut -d= -f2- | sed -E 's/[[:space:]]+$//; s/^"(.*)"$/\1/; s/^'"'"'(.*)'"'"'$/\1/' || true; }

# Unter welchem Login arbeitet die Factory bisher?
OLD_TOKEN="$(secret GH_TOKEN)"
if [ -n "$OLD_TOKEN" ]; then CURRENT="$(GH_TOKEN="$OLD_TOKEN" gh api user --jq .login 2>/dev/null || true)"
else CURRENT="$(env -u GH_TOKEN gh api user --jq .login 2>/dev/null || true)"; fi
CONF_BOT="$(jq -r '.botLogin // "" | strings' "$CONF")"
if [ "$(lower "$CURRENT")" = "$(lower "$BOT")" ]; then
  [ "$(lower "$CONF_BOT")" != "$(lower "$BOT")" ] || fail "Die Factory läuft schon als $CURRENT."
  CURRENT=""   # Token schon umgestellt, Config noch nicht (abgebrochener Lauf): bisherigen Login angeben
fi
OLD="${2:-$CURRENT}"
[ -n "$OLD" ] || fail "Der bisherige Login der Factory ließ sich nicht ermitteln (alter Token abgelaufen oder GitHub nicht erreichbar). Gib ihn an: ./scripts/use-bot-account.sh $BOT <bisheriger-login>"
[ "$(lower "$OLD")" != "$(lower "$BOT")" ] || fail "Bisheriger Login und Bot sind derselbe Account."
[ -z "$CURRENT" ] || [ "$(lower "$OLD")" = "$(lower "$CURRENT")" ] || fail "Der alte Token gehört \"$CURRENT\", angegeben wurde \"$OLD\"."

# Laufende Jobs schreiben noch mit dem alten Token. Ihre Kommentare würden nach der Umstellung nicht mehr erkannt.
if command -v docker >/dev/null; then
  RUNNING="$(docker ps -q --filter label=software-factory=1 2>/dev/null | wc -l | tr -d ' ')"
  [ "$RUNNING" = "0" ] || fail "$RUNNING Lauf/Läufe der Factory arbeiten noch. Warten, bis 'docker ps --filter label=software-factory=1' leer ist."
fi

# Neuen Token abfragen, ohne dass er auf dem Bildschirm oder im Verlauf landet
if [ -n "${FACTORY_NEW_GH_TOKEN:-}" ]; then NEW="$FACTORY_NEW_GH_TOKEN"
else
  printf "Token des Bots einfügen, dann Enter: " >&2
  IFS= read -rs NEW || true; echo >&2
fi
NEW="$(printf '%s' "$NEW" | tr -d '[:space:]')"
[ -n "$NEW" ] || fail "Kein Token eingegeben."

# Prüfen, bevor etwas geändert wird
LOGIN="$(GH_TOKEN="$NEW" gh api user --jq .login 2>/dev/null || true)"
[ -n "$LOGIN" ] || fail "GitHub nimmt den Token nicht an (abgelaufen oder falsch kopiert)."
[ "$(lower "$LOGIN")" = "$(lower "$BOT")" ] || fail "Der Token gehört \"$LOGIN\", nicht \"$BOT\"."
while IFS= read -r REPO; do
  [ -n "$REPO" ] || continue
  PUSH="$(GH_TOKEN="$NEW" gh api "repos/$REPO" --jq .permissions.push 2>/dev/null || true)"
  [ "$PUSH" = "true" ] || fail "Der Token darf in $REPO nicht schreiben. Mögliche Ursachen: Repo im Token nicht ausgewählt, dem Bot fehlt dort die Rolle Write, oder die Organisation hat den Token noch nicht freigegeben (Organization settings → Personal access tokens → Pending requests)."
  echo "  ✓ $REPO"
done < <(jq -r '.repos[]? | strings' "$CONF")

# Beide neuen Dateien erst vollständig bauen, dann einsetzen
umask 077
TMP_CONF="$(mktemp "$CONF.XXXXXX")"; TMP_SECRETS="$(mktemp "$SECRETS.XXXXXX")"
jq --arg bot "$LOGIN" --arg old "$OLD" --arg now "$(date -u +%Y-%m-%dT%H:%M:%SZ)" '
  def list: if type == "array" then map(strings) else [] end;
  def add($x): if any(.[]; ascii_downcase == ($x | ascii_downcase)) then . else . + [$x] end;
  .botLogin = $bot
  | .allowedUsers = (.allowedUsers | list | add($old))
  | .formerLogins = (.formerLogins | list | add($old))
  | .formerLoginsUntil = $now' "$CONF" > "$TMP_CONF" || fail "Die Config ließ sich nicht umschreiben."
jq -e '.botLogin != "" and (.formerLogins | length > 0)' "$TMP_CONF" >/dev/null || fail "Die neue Config ist unvollständig."
{ grep -vE '^GH_TOKEN=' "$SECRETS" || true; printf 'GH_TOKEN=%s\n' "$NEW"; } > "$TMP_SECRETS"
unset NEW OLD_TOKEN

cp -p "$CONF" "$CONF.vor-bot"; cp -p "$SECRETS" "$SECRETS.vor-bot"
chmod 600 "$CONF.vor-bot" "$SECRETS.vor-bot" "$TMP_CONF" "$TMP_SECRETS"
mv "$TMP_CONF" "$CONF"; TMP_CONF=""; mv "$TMP_SECRETS" "$SECRETS"; TMP_SECRETS=""

echo "Eingetragen: Die Factory arbeitet ab jetzt als $LOGIN."
echo "$OLD bleibt berechtigt zu antworten. Die bisherigen Kommentare der Factory unter diesem Login zählen weiter."
if systemctl is-active --quiet software-factory 2>/dev/null; then
  systemctl restart software-factory && echo "Runner neu gestartet. Prüfen: journalctl -u software-factory --since '1 min ago' | grep runner:started"
else
  echo "Der Runner läuft gerade nicht. Starten: systemctl restart software-factory"
fi
echo "Sicherungen: $CONF.vor-bot und $SECRETS.vor-bot (enthält den alten Token, nach erfolgreichem Test löschen)."

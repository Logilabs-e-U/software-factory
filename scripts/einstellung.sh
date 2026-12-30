#!/usr/bin/env bash
# Zeigt und ändert die Einstellungen der Factory auf dem Server. Läuft auf dem Server, als root.
# Das Plugin ruft dieses Skript über SSH auf (/factory:server). Zugangsdaten zeigt es nie.
#
#   ./scripts/einstellung.sh zeigen
#   ./scripts/einstellung.sh setzen <name> <wert> [--trotzdem]
#   ./scripts/einstellung.sh teststand <besitzer>/<repo> an|aus
#   ./scripts/einstellung.sh neustart
#   ./scripts/einstellung.sh aktualisieren
#
# Namen: maxParallel (1-4), model (opus|sonnet|haiku|fable oder volle Kennung wie claude-opus-5-5), effort (low|medium|high|xhigh|max|vorgabe), context7 (an|aus), containerMemory (z. B. 3g, 2500m),
#        jobTimeoutMinutes (10-240), preview.max (0-3), preview.memory (z. B. 1500m)
set -euo pipefail
CONF="${FACTORY_CONFIG:-/etc/software-factory/config.json}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fail() { echo "FEHLER: $*" >&2; exit 1; }
command -v jq >/dev/null || fail "jq fehlt."
[ -f "$CONF" ] || fail "Konfiguration nicht gefunden: $CONF"

laeufe() { docker ps -q --filter label=software-factory=1 2>/dev/null | wc -l | tr -d ' '; }
# Größe wie 3g oder 1500m in MB
mb() { case "$1" in *g) echo $(( ${1%g} * 1024 )) ;; *m) echo "${1%m}" ;; *) echo 0 ;; esac; }
speicher() { awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2} /^SwapTotal:/{s=$2} END{printf "%d %d %d\n", t/1024, a/1024, s/1024}' "${FACTORY_MEMINFO:-/proc/meminfo}"; }

zeigen() {
  echo "== Einstellungen"
  jq -r '"maxParallel: \(.maxParallel // 1)
model: \(.model // "opus")
context7: \(if .context7 == false then "aus" else "an" end)
effort: \(.effort // "" | if . == "" then "Vorgabe von Claude Code" else . end)
containerMemory: \(.containerMemory // "3g")
jobTimeoutMinutes: \(.jobTimeoutMinutes // 90)
preview.max: \(.preview.max // 0)
preview.memory: \(.preview.memory // "-")
teststand: \((.teststand // []) | if length == 0 then "aus" else join(", ") end)
projekte: \((.repos // []) | join(", "))
login-der-factory: \(.botLogin // "" | if . == "" then "(eigener Account)" else . end)"' "$CONF"
  local m; m="$(jq -r '.dataDir // "/var/lib/software-factory"' "$CONF")/metrics.jsonl"
  if [ -s "$m" ]; then
    echo "zuletzt-gelaufen: $(tail -n 1 "$m" | jq -r '"\(.t) \(.phase): " + (if .models then (.models|join(", ")) else "\(.model) (genaue Kennung erst ab dem nächsten Lauf)" end) + (if .effort then ", Denkstufe \(.effort)" else "" end)' 2>/dev/null || echo unbekannt)"
  fi
  echo "== Server"
  read -r total frei swap <<< "$(speicher)"
  echo "speicher: ${total} MB gesamt, ${frei} MB verfügbar, ${swap} MB Auslagerung"
  echo "laufende-factory-laeufe: $(laeufe)"
  echo "runner: $(systemctl is-active software-factory 2>/dev/null || echo unbekannt)"
  echo "stand-der-factory: $(git -C "$ROOT" log -1 --format='%h %s' 2>/dev/null || echo unbekannt)"
}

neustart() {
  local n; n="$(laeufe)"
  if [ "$n" != "0" ]; then
    echo "NICHT-NEU-GESTARTET: $n Lauf/Läufe arbeiten noch. Die Änderung gilt ab dem nächsten Neustart."
    echo "Später: ./scripts/einstellung.sh neustart"
    return 0
  fi
  systemctl restart software-factory
  sleep 3
  if systemctl is-active --quiet software-factory; then echo "NEU-GESTARTET: Runner läuft."; else fail "Runner läuft nach dem Neustart nicht. Log: journalctl -u software-factory -n 30"; fi
}

setzen() {
  local name="${1:-}" wert="${2:-}" trotzdem="${3:-}" filter
  [ -n "$name" ] && [ -n "$wert" ] || fail "Aufruf: einstellung.sh setzen <name> <wert>"
  case "$name" in
    maxParallel)
      [[ "$wert" =~ ^[1-4]$ ]] || fail "maxParallel muss 1 bis 4 sein."
      filter='.maxParallel = ($w|tonumber)' ;;
    model)
      [[ "$wert" =~ ^(opus|sonnet|haiku|fable|claude-[a-z0-9-]{3,40})$ ]] || fail "model muss opus, sonnet, haiku, fable oder eine volle Kennung wie claude-opus-5-5 sein."
      filter='.model = $w' ;;
    context7)
      [[ "$wert" =~ ^(an|aus)$ ]] || fail "context7 muss an oder aus sein."
      filter='.context7 = ($w == "an")' ;;
    effort)
      [[ "$wert" =~ ^(low|medium|high|xhigh|max|vorgabe)$ ]] || fail "effort muss low, medium, high, xhigh, max oder vorgabe sein."
      if [ "$wert" = vorgabe ]; then filter='del(.effort)'; else filter='.effort = $w'; fi ;;
    containerMemory)
      [[ "$wert" =~ ^[0-9]+[mg]$ ]] || fail "containerMemory braucht die Form 3g oder 2500m."
      [ "$(mb "$wert")" -ge 1024 ] || fail "Unter 1 GB startet kein Lauf zuverlässig."
      filter='.containerMemory = $w' ;;
    jobTimeoutMinutes)
      [[ "$wert" =~ ^[0-9]+$ ]] && [ "$wert" -ge 10 ] && [ "$wert" -le 240 ] || fail "jobTimeoutMinutes muss 10 bis 240 sein."
      filter='.jobTimeoutMinutes = ($w|tonumber)' ;;
    preview.max)
      [[ "$wert" =~ ^[0-3]$ ]] || fail "preview.max muss 0 bis 3 sein."
      jq -e '.preview' "$CONF" >/dev/null || fail "Die Vorschau ist nicht eingerichtet."
      filter='.preview.max = ($w|tonumber)' ;;
    preview.memory)
      [[ "$wert" =~ ^[0-9]+[mg]$ ]] || fail "preview.memory braucht die Form 1500m oder 2g."
      jq -e '.preview' "$CONF" >/dev/null || fail "Die Vorschau ist nicht eingerichtet."
      filter='.preview.memory = $w' ;;
    *) fail "Unbekannte Einstellung: $name. Erlaubt: maxParallel, model, effort, context7, containerMemory, jobTimeoutMinutes, preview.max, preview.memory" ;;
  esac

  local tmp; tmp="$(mktemp "$(dirname "$CONF")/.config.XXXXXX")"
  trap 'rm -f -- "${tmp:?}"' EXIT
  jq --arg w "$wert" "$filter" "$CONF" > "$tmp"

  # Speicher-Rechnung: alle Läufe plus alle Vorschauen am Limit
  local bedarf total frei swap
  bedarf=$(( $(jq -r '.maxParallel // 1' "$tmp") * $(mb "$(jq -r '.containerMemory // "3g"' "$tmp")") + $(jq -r '.preview.max // 0' "$tmp") * $(mb "$(jq -r '.preview.memory // "0m"' "$tmp")") ))
  read -r total frei swap <<< "$(speicher)"
  echo "speicher-rechnung: bis zu ${bedarf} MB für die Factory, ${frei} MB verfügbar, ${swap} MB Auslagerung"
  if [ "$bedarf" -gt $(( frei + swap )) ] && [ "$trotzdem" != "--trotzdem" ]; then
    fail "Das übersteigt verfügbaren Speicher plus Auslagerung. Nichts geändert. Bewusst trotzdem: --trotzdem anhängen."
  fi
  [ "$bedarf" -le "$frei" ] || echo "WARNUNG: Im schlimmsten Fall reicht der verfügbare Speicher nicht, dann wird ausgelagert und es wird langsam."

  local alt neu
  alt="$(jq -c --arg n "$name" 'getpath($n|split("."))' "$CONF")"
  neu="$(jq -c --arg n "$name" 'getpath($n|split("."))' "$tmp")"
  cp -p "$CONF" "$CONF.vorher"
  chmod --reference="$CONF" "$tmp" 2>/dev/null || chmod 600 "$tmp"
  chown --reference="$CONF" "$tmp" 2>/dev/null || true
  mv "$tmp" "$CONF"
  trap - EXIT
  echo "GEAENDERT: $name von $alt auf $neu (vorherige Fassung: $CONF.vorher)"
  neustart
}

teststand() {
  local repo="${1:-}" wert="${2:-}" tmp name
  [[ "$wert" =~ ^(an|aus)$ ]] || fail "Aufruf: einstellung.sh teststand <besitzer>/<repo> an|aus"
  name="$(jq -r --arg r "$repo" '[(.repos // [])[] | select(ascii_downcase == ($r|ascii_downcase))] | first // ""' "$CONF")"
  [ -n "$name" ] || fail "$repo ist kein Projekt der Factory. Angebunden: $(jq -r '(.repos // []) | join(", ")' "$CONF")"
  tmp="$(mktemp "$(dirname "$CONF")/.config.XXXXXX")"
  jq --arg r "$name" --arg w "$wert" '.teststand = ((.teststand // []) - [$r] + (if $w == "an" then [$r] else [] end))' "$CONF" > "$tmp" || { rm -f -- "${tmp:?}"; fail "Konfiguration nicht lesbar."; }
  cp -p "$CONF" "$CONF.vorher"
  chmod --reference="$CONF" "$tmp" 2>/dev/null || chmod 600 "$tmp"
  chown --reference="$CONF" "$tmp" 2>/dev/null || true
  mv "$tmp" "$CONF"
  echo "GEAENDERT: Teststand für $name ist $wert (vorherige Fassung: $CONF.vorher)"
  echo "Gilt sofort für neue Läufe, ohne Neustart. Laufende Läufe arbeiten so weiter, wie sie begonnen haben."
  [ "$wert" = an ] || echo "HINWEIS: Pakete, die noch im Teststand liegen, erst mit dem Pull Request „Teststand übernehmen“ zusammenführen. Bis dahin warten die Pakete, die darauf aufbauen."
}

aktualisieren() {
  local n; n="$(laeufe)"
  [ "$n" = "0" ] || fail "$n Lauf/Läufe arbeiten noch. Erst aktualisieren, wenn nichts läuft."
  cd "$ROOT"
  local vorher; vorher="$(git rev-parse --short HEAD)"
  git pull --ff-only
  # Entscheidend ist, was eingebaut ist, nicht ob gerade etwas geholt wurde: Wer vorher selbst "git pull" macht, bekäme sonst nie ein neues Image
  local eingebaut; eingebaut="$(docker image inspect -f '{{index .Config.Labels "sf.commit"}}' software-factory-job:latest 2>/dev/null || true)"
  if [ "$eingebaut" = "$(git rev-parse HEAD)" ]; then echo "AKTUELL: schon auf dem neuesten Stand ($vorher), auch das Job-Image."; return 0; fi
  echo "Job-Image neu bauen (dauert ein paar Minuten) ..."
  docker build -q --label "sf.commit=$(git rev-parse HEAD)" -t software-factory-job:latest -f image/Dockerfile . >/dev/null
  echo "AKTUALISIERT: $vorher -> $(git log -1 --format='%h %s')"
  neustart
}

case "${1:-}" in
  zeigen) zeigen ;;
  setzen) shift; setzen "$@" ;;
  teststand) shift; teststand "$@" ;;
  neustart) neustart ;;
  aktualisieren) aktualisieren ;;
  *) fail "Aufruf: einstellung.sh zeigen | setzen <name> <wert> | teststand <repo> an|aus | neustart | aktualisieren" ;;
esac

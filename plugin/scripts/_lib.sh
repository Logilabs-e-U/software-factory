# Gemeinsame Funktionen der Lese-Skripte. Wird mit "." eingebunden.
HIER="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
wert() { sed -n "s/.*\"$1\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" "$HIER/factory.json" | head -1; }

# Schreibt die Factory-Projekte nach stdout, je Zeile "repo<TAB>angebunden".
# Kommt die Liste aus factory.json, steht davor die Zeile "#factory.json".
projekte_holen() {
  local org repos tmp r
  org="$(wert organisation)"
  QUELLE="github"
  if ! repos=$(gh api "orgs/$org/repos?per_page=100&sort=pushed" --jq '.[] | select(.archived|not) | .full_name' 2>/dev/null); then
    # Cloud-Sessions dürfen die Organisation nicht auflisten: dann die Liste aus factory.json.
    repos=$(tr -d '\n' < "$HIER/factory.json" | sed -n 's/.*"projekte"[[:space:]]*:[[:space:]]*\[\([^]]*\)\].*/\1/p' | tr ',' '\n' | sed 's/[" ]//g')
    QUELLE="factory.json"
  fi
  tmp="$(mktemp -d)"
  local i=0
  while IFS= read -r r; do
    [ -n "$r" ] || continue
    i=$((i+1))
    (
      if gh api "repos/$r/contents/.factory/setup.json" --jq .path >/dev/null 2>&1; then
        if gh api "repos/$r/labels/factory:new" --jq .name >/dev/null 2>&1; then an=ja; else an=nein; fi
        printf '%s\t%s\n' "$r" "$an" > "$tmp/$(printf '%04d' "$i")"
      elif [ "$QUELLE" = "factory.json" ]; then
        printf '%s\t%s\n' "$r" "nicht-lesbar" > "$tmp/$(printf '%04d' "$i")"
      fi
    ) &
  done <<< "$repos"
  wait
  [ "$QUELLE" = "factory.json" ] && echo "#factory.json"
  cat "$tmp"/* 2>/dev/null || true
  rm -rf -- "${tmp:?}"
}

# Projekt der Session: Repo des Arbeitsordners, wenn dort .factory/setup.json liegt. Sonst leer.
projekt_hier() {
  [ -f .factory/setup.json ] || return 0
  git remote get-url origin 2>/dev/null | sed -E 's#\.git$##; s#^.*[:/]([^/]+/[^/]+)$#\1#'
}

# aufloesen <wort> <liste>: schreibt das passende Repo. Rückgabe 0 = eindeutig, 3 = keines, 4 = mehrere (dann die Treffer).
aufloesen() {
  local wort liste namen treffer
  wort="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')"
  liste="$2"
  namen="$(printf '%s\n' "$liste" | cut -f1)"
  # voller Name oder genauer Repo-Name
  treffer="$(printf '%s\n' "$namen" | awk -v w="$wort" 'BEGIN{IGNORECASE=1} { n=tolower($0); split(n,a,"/"); if (n==w || a[2]==w) print $0 }')"
  if [ -z "$treffer" ]; then
    # ganzer Namensteil zwischen Bindestrichen, der nicht in jedem Projekt vorkommt
    treffer="$(printf '%s\n' "$namen" | awk -v w="$wort" '
      { n=tolower($0); split(n,a,"/"); k=split(a[2],t,"-"); hit=0; for(i=1;i<=k;i++) if (t[i]==w) hit=1; all[NR]=$0; h[NR]=hit; if (hit) c++ }
      END { if (NR>1 && c==NR) exit; for(i=1;i<=NR;i++) if (h[i]) print all[i] }')"
  fi
  [ -n "$treffer" ] || return 3
  if [ "$(printf '%s\n' "$treffer" | wc -l)" -gt 1 ]; then printf '%s\n' "$treffer"; return 4; fi
  printf '%s\n' "$treffer"
}

# ziel_bestimmen <erstes-argument>: setzt ZIELE (Repos, je Zeile) oder beendet mit einer Meldung.
# Ohne Argument: Projekt der Session, sonst alle Projekte.
ziel_bestimmen() {
  local wort="${1:-}" liste hier rc=0
  if [ -z "$wort" ]; then
    hier="$(projekt_hier)"
    if [ -n "$hier" ]; then ZIELE="$hier"; return 0; fi
    liste="$(projekte_holen)"
    case "$liste" in "#factory.json"*) echo "QUELLE: factory.json (Organisation nicht auflistbar, Liste kann unvollständig sein)" ;; esac
    liste="$(printf '%s\n' "$liste" | grep -v '^#' || true)"
    ZIELE="$(printf '%s\n' "$liste" | awk -F'\t' '$2!="nicht-lesbar"{print $1}')"
    printf '%s\n' "$liste" | awk -F'\t' '$2=="nicht-lesbar"{print "NICHT-LESBAR " $1 " (hängt nicht an dieser Session)"}'
    [ -n "$ZIELE" ] || { echo "KEINE-PROJEKTE"; exit 0; }
    return 0
  fi
  case "$wort" in *[!A-Za-z0-9_./-]*) echo "UNGUELTIG: $wort ist kein Projektname"; exit 2 ;; esac
  liste="$(projekte_holen | grep -v '^#' || true)"
  ZIELE="$(aufloesen "$wort" "$liste")" || rc=$?
  case "$rc" in
    3) echo "UNBEKANNT: kein Projekt passt auf \"$wort\". Vorhanden:"; printf '%s\n' "$liste" | cut -f1 | sed 's/^/  /'; exit 3 ;;
    4) echo "MEHRDEUTIG: \"$wort\" passt auf mehrere Projekte:"; printf '%s\n' "$ZIELE" | sed 's/^/  /'; exit 4 ;;
  esac
}

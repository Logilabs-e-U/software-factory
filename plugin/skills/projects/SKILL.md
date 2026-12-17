---
name: projects
description: Zeigt alle Projekte, die an der Software Factory hängen, mit offenen Aufgaben. Nutze es, wenn der Nutzer wissen will, welche Factory-Projekte es gibt.
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/bin/stand.sh:*)
user-invocable: true
disable-model-invocation: true
---

# Factory-Projekte anzeigen

1. Ruf genau diesen Befehl auf, ohne etwas anzuhängen: `${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh`
2. Zeige das Ergebnis als Tabelle: Projekt, Kurzname für die Befehle (ein eindeutiger Namensteil, z. B. `office`), angebunden, offene Aufgaben, Link (`https://github.com/<repo>`).
3. Was die Werte `nein`, `nicht-lesbar` und die Zeile `QUELLE:` bedeuten, steht in `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md` (Einstellungen: `${CLAUDE_PLUGIN_ROOT}/factory.json`, Projektliste: `${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh`). Sag es dem Nutzer in einem Satz, wenn es vorkommt.

Schließe mit einer Zeile, wie man ein Projekt anspricht: `/factory:to-factory <projekt> PROJ-X`, `/factory:bug <projekt> <was falsch ist>`, `/factory:status <projekt>`.

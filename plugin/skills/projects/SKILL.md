---
name: projects
description: Zeigt alle Projekte, die an der Software Factory hängen, mit offenen Aufgaben. Nutze es, wenn der Nutzer wissen will, welche Factory-Projekte es gibt.
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh:*)
user-invocable: true
disable-model-invocation: true
---

# Factory-Projekte anzeigen

## Daten (beim Aufruf geholt)
```
!`${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh`
```
Spalten: Repo, angebunden (`ja`, `nein`, `nicht-lesbar`), offene Aufgaben.

## Ausgabe
Ohne weiteren Werkzeugaufruf direkt antworten. Tabelle: Projekt, Kurzname für die Befehle (ein Namensteil zwischen Bindestrichen, der das Projekt eindeutig trifft, z. B. `office`), angebunden, offene Aufgaben, Link (`https://github.com/<repo>`).

- angebunden `nein`: aufgesetzt, aber die Factory fragt das Repo noch nicht ab. Es fehlt: Repo im Token der Factory freigeben, dann auf dem Server `cd /opt/software-factory && ./scripts/add-repo.sh <repo>`.
- `nicht-lesbar`: hängt nicht an dieser Cloud-Session.

Steht dort statt Daten eine Fehlermeldung:
- `UNBEKANNT` oder `MEHRDEUTIG`: die genannten Projekte zeigen und fragen, welches gemeint ist.
- `NICHT-LESBAR`: Das Repo hängt nicht an dieser Cloud-Session. Mit dem Werkzeug `add_repo` anhängen (der Nutzer bestätigt das), dann das Skript selbst aufrufen.
- Eine Meldung zur Berechtigung oder gar keine Ausgabe: das Skript selbst aufrufen, genau so, ohne Pipe oder Umleitung.
- Zeile `QUELLE: factory.json`: Die Liste kommt aus der festen Liste im Plugin und kann unvollständig sein. In einem Halbsatz erwähnen.
Skript für den Notfall: `${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh`

Schließe mit einer Zeile, wie man ein Projekt anspricht: `/factory:status <projekt>`, `/factory:review <projekt>`, `/factory:bug <projekt> <was falsch ist>`, `/factory:to-factory <projekt> PROJ-X`.

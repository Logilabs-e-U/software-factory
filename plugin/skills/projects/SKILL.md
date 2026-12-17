---
name: projects
description: Zeigt alle Projekte, die an der Software Factory hängen, mit offenen Aufgaben. Nutze es, wenn der Nutzer wissen will, welche Factory-Projekte es gibt.
user-invocable: true
disable-model-invocation: true
---

# Factory-Projekte anzeigen

1. Lies `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md` (Einstellungen: `${CLAUDE_PLUGIN_ROOT}/factory.json`) und hole die Projektliste wie dort beschrieben.
2. Zähle je Projekt die offenen Factory-Aufgaben: `gh api "repos/<repo>/issues?labels=factory&state=open&per_page=100" --jq length`.
3. Zeige eine Tabelle: Projekt, Kurzname für die Befehle, angebunden (ja oder nein, siehe Referenz), offene Aufgaben, Link.
4. Konntest du ein Repo nicht lesen, nenne es mit Grund, statt es wegzulassen.

Schließe mit einer Zeile, wie man ein Projekt anspricht: `/factory:to-factory <projekt> PROJ-X`, `/factory:bug <projekt> <was falsch ist>`, `/factory:status <projekt>`.

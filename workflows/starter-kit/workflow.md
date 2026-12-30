# Workflow: Starter Kit

Basiert auf dem [AI Coding Starter Kit](https://github.com/AlexPEClub/ai-coding-starter-kit) von Alex Sprogis, angepasst für die Factory.

## Aufgabenteilung

- **Du (mit Claude Code):** Bei neuen Oberflächen oder Abläufen zuerst das Konzept mit `/factory:concept` (Varianten, klickbarer Entwurf, Diagramme, Entscheidungen unter `docs/concept/`). Dann Spec schreiben mit `/factory:write-spec` (Interview), prüfen, auf den Standard-Branch pushen, mit `/factory:to-factory` an die Factory übergeben. Die Spec ist die Basis für alles und wird von dir abgenommen.
- **Factory (auf dem Server):** Architektur, Umsetzung, QA, Pull Request.
- **Du:** Pull Request prüfen und mergen.

Die lokalen Skills liegen als Plugin unter `plugin/` im Factory-Repo. Installation: `docs/plugin.md`.

## Ablage

Pro Feature ein Ordner, Spec, Architektur und Testbericht getrennt:

```
features/
  INDEX.md                         Übersicht aller Features + Status + nächste freie ID
  PROJ-3-genre-sortierung/
    spec.md                        WAS: User Stories, Akzeptanzkriterien, Edge Cases (Vertrag, von dir)
    design.md                      WIE: Komponenten, Datenmodell, Tech-Entscheidungen (Factory)
    qa-report.md                   ERGEBNIS: Testlauf gegen die Akzeptanzkriterien (Factory)
```

## Zuordnung zu den Factory-Phasen

- **Prüfung** (eigener, kurzer Lauf, baut nichts)
  - Feature: Spec vorhanden? Jedes Akzeptanzkriterium testbar? Widerspruchsfrei, passend zum Stack, Voraussetzungen erfüllt?
  - Bug: Ist klar, was falsch ist und was stattdessen passieren soll?
  - Bei Freigabe: Testszenarien für die Abnahme schreiben (`/scenarios/scenarios.md`, außerhalb des Repos, der Entwickler-Agent sieht sie nie)
  - Ergebnis: **Freigegeben**, **Rückfrage** oder **Abgelehnt** (Feature ohne Spec wird immer abgelehnt)
- **Bau** (startet automatisch, sobald ein Platz frei ist)
  - Schritt **Architektur** → Skill `architecture` → `design.md` (Bug: reproduzieren, roter Test)
  - Schritt **Umsetzung** → Skill `build` (Bug: Fix)
  - Schritt **Tests** → Skill `qa` → `qa-report.md`
  - Ergebnis: Pull Request → **Abnahme**
- **Abnahme** (eigener Lauf, neuer Agent, entwickelt nichts)
  - Kennt nur Spec (mit den Entwürfen, auf die sie verweist), Testszenarien und den PR-Branch. Startet die App und testet jedes Szenario im Browser.
  - Bestanden → **Review**. Nicht bestanden → Befunde zurück in die Entwicklung (max. 2 Runden, danach Review mit „Bitte genau prüfen")

## Status auf dem Board

Neu → In Prüfung → (Rückfrage | Abgelehnt) → Freigegeben → In Arbeit (Schritt: Architektur · Umsetzung · Tests) → Abnahme → Review → Fertig. Technische Fehler: Fehlgeschlagen (ein Kommentar startet einen neuen Versuch).

## Status in `features/INDEX.md`

`Roadmap` → `Planned` (Spec fertig) → `Deployed`. Pflegt der Mensch mit den Befehlen des Plugins. In einem Lauf wird die Datei **nie** geändert: Laufen Features gleichzeitig, gäbe jede Statuszeile einen Konflikt. Den laufenden Stand zeigt das Label der Aufgabe.

## Einen anderen Workflow verwenden

Die Factory ist nicht an diesen Workflow gebunden. Ein Workflow ist ein Ordner unter `workflows/<name>/` mit
- `workflow.md`: welcher Skill in welcher Stage läuft und wo Ergebnisse abgelegt werden
- `skills/`: die Skills (werden im Job-Container als Nutzer-Skills installiert)

Das Playbook (`playbooks/factory.md`) bleibt gleich: Stages melden, bei Unklarheit fragen, Checks, PR. Auswahl über `workflow` in der Factory-Config.

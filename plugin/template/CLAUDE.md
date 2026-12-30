# Projekt-Karte

Dieses Projekt läuft über die **Software Factory**.

## Ablauf
1. `/factory:init`: einmal zu Beginn. Liest `docs/briefing.md`, legt Vision (`docs/PRD.md`), Stack (`docs/stack.md`), Design (`docs/design-system.md`) und Feature-Karte (`features/INDEX.md`) fest und richtet das Projekt-Grundgerüst ein.
2. `/factory:concept` (bei neuen Oberflächen oder Abläufen, `init` bietet es schon an): Varianten vergleichen, Entwurf durchklicken, Entscheidungen mit Bild festhalten → `docs/concept/`.
3. `/factory:write-spec PROJ-X`: Spec für ein Feature im Interview erarbeiten → `features/PROJ-X-name/spec.md`. Die Spec ist der Vertrag.
4. `/factory:to-factory PROJ-X`: an die Factory übergeben. Die Factory baut, testet und öffnet einen Pull Request.
5. Pull Request prüfen (inkl. Vorschau-Link) und mergen.

Die Befehle kommen aus dem Plugin `factory` der Software Factory (Installation: `docs/plugin.md` im Repo `Logilabs-e-U/software-factory`). Dazu gehören auch `/factory:bug` (Fehler melden) und `/factory:status` (Stand abfragen).

## Mit der Factory arbeiten
Die Factory läuft auf dem Server und wird über GitHub gesteuert. In einer Session reicht normale Sprache:
- „Was macht die Factory gerade?“ → offene Issues mit Label `factory` und ihr `factory:<stand>`-Label lesen, dazu die letzten Kommentare
- „Beantworte die Rückfrage in Issue 3 mit …“ → Kommentar am Issue schreiben. Die Factory arbeitet dann weiter.
- „Änderungswunsch zu Issue 3: …“ → Kommentar am Issue (Kommentare am Pull Request liest die Factory nicht)
- Gemergt wird nur vom Menschen.
- Fehler nimmt die Factory ohne Spec an (erwartetes und tatsächliches Verhalten beschreiben), neue Features nur mit Spec.

## Wo was liegt
- `docs/briefing.md`: Ausgangslage
- `docs/PRD.md`: Vision und Ziele
- `docs/stack.md`: Technik-Entscheidungen und Konventionen (verbindlich für die Factory)
- `docs/design-system.md`: Gestaltung
- `docs/concept/`: Konzept: Entscheidungen, Abläufe, Entwürfe mit Bildern (die Factory liest sie, ändert sie nie)
- `features/`: Feature-Karte und pro Feature `spec.md` (du), `design.md` + `qa-report.md` (Factory)
- `.factory/setup.json`: wie installiert, gestartet und geprüft wird
- `.factory/Dockerfile` (optional): zusätzliche Werkzeuge für die Factory, falls der Stack nicht auf Node läuft

## Regeln
- Testdaten, die eine Abnahme braucht, liegen im Repo, bevor die Spec übergeben wird, und sind in den Akzeptanzkriterien benannt.
- Jede Spec hat „Offene Fragen“. Sie geht erst hinaus, wenn dort nichts mehr offen ist oder dabeisteht, dass der Punkt die Übergabe nicht aufhält.
- Erst die Spec, dann die Umsetzung. Kein Feature ohne `spec.md`.
- Commits: `typ(PROJ-X): Beschreibung`

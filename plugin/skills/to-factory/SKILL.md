---
name: to-factory
description: Übergibt eine abgenommene Feature-Spec an die Software Factory, indem ein GitHub-Issue mit dem Label factory angelegt wird, das auf die Spec zeigt. Nach /factory:write-spec, sobald die Spec auf GitHub liegt.
argument-hint: "[projekt] PROJ-X"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/scripts/spec.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/aufgabe.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh:*)
user-invocable: true
disable-model-invocation: true
---

# An die Software Factory übergeben

Argumente: $ARGUMENTS

Übergibt eine fertige, vom Menschen abgenommene Spec an die Software Factory.

## Daten (beim Aufruf geholt)
Projekt, Spec vom Standard-Branch auf GitHub und offene Aufgaben. Ohne Projekt gilt das Projekt der Session.
```
!`${CLAUDE_PLUGIN_ROOT}/scripts/spec.sh $ARGUMENTS`
```

Steht dort statt Daten eine Meldung:
- `FEATURE-FEHLT`: fragen, welches Feature (`PROJ-<zahl>`) gemeint ist.
- `PROJEKT-FEHLT`, `UNBEKANNT` oder `MEHRDEUTIG`: die genannten Projekte zeigen und fragen, welches gemeint ist. Nie raten.
- `SPEC-FEHLT`: Die Factory liest die Spec vom Standard-Branch, nicht von einem Rechner. Steht die Session im Projekt und liegt die Spec lokal, sag das und frag, ob du committen und pushen sollst. Nicht ungefragt pushen. Gibt es sie nirgends: abbrechen mit „Für <PROJ-X> gibt es noch keine Spec. Erst `/factory:write-spec`.“
- `KONZEPT-FEHLT`: Die Spec verweist auf einen Entwurf, der nicht auf dem Standard-Branch liegt. Nicht übergeben: Die Datei nennen und fragen, ob du sie committen und pushen sollst (wenn sie lokal liegt) oder ob der Verweis falsch ist.
- `nicht prüfbar`: Die Dateiliste des Repos war nicht abrufbar. Das Skript noch einmal aufrufen. Bleibt es dabei, dem Nutzer sagen, dass du die Entwürfe nicht prüfen konntest, und fragen, ob trotzdem übergeben werden soll.
- `NICHT-LESBAR`: Das Repo hängt nicht an dieser Cloud-Session. Mit dem Werkzeug `add_repo` anhängen (der Nutzer bestätigt das), dann das Skript selbst aufrufen.
- Eine Meldung zur Berechtigung oder gar keine Ausgabe: das Skript selbst aufrufen, genau so, ohne Pipe oder Umleitung: `${CLAUDE_PLUGIN_ROOT}/scripts/spec.sh <projekt> <PROJ-X>`
- `angebunden: nein`: sagen was fehlt (Repo im Token der Factory freigeben, dann auf dem Server `cd /opt/software-factory && ./scripts/add-repo.sh <repo>`) und fragen, ob trotzdem übergeben werden soll.

## Schritte
1. **Doppelte Übergabe:** Beginnt unter `offene-factory-aufgaben` ein Titel mit `<PROJ-X>:`, die Aufgabe nennen und abbrechen.
2. **Offene Fragen:** Enthält die Spec offene Fragen, die den Bau aufhalten, zeig sie und frag, ob trotzdem übergeben werden soll. Die Factory stellt sonst dieselben Fragen an der Aufgabe.
3. **Text schreiben.** Mit dem Werkzeug zum Schreiben von Dateien (nicht über die Shell) in eine neue Datei im Scratchpad- oder Temp-Ordner der Session, nicht ins Projekt:
   ```
   Spec: <spec-pfad aus den Daten>
   Freigabe: <freigabe aus den Daten, alle 40 Zeichen>

   <ein Satz, worum es geht, aus den User Stories>

   **Akzeptanzkriterien (Kurzfassung):**
   - AK-1: …
   - AK-2: …

   _Die Spec ist der Vertrag. Die Factory baut danach und meldet sich hier bei Fragen._
   ```
4. **Anlegen.** Genau dieser eine Aufruf, ohne Pipe, Umleitung, Variable oder zweiten Befehl, sonst fragt Claude Code nach:
   `${CLAUDE_PLUGIN_ROOT}/scripts/aufgabe.sh <besitzer>/<repo> <datei> <PROJ-X>: <Feature-Name aus der Spec>`
   Der Titel steht in doppelten Anführungszeichen. Das Skript prüft selbst auf doppelte Übergabe und meldet `ANGELEGT: <link>` oder `FEHLER: …`. Einen Fehler wörtlich weitergeben, nicht mit `gh` umgehen.
   `features/INDEX.md` hier **nicht** ändern. Den Stand zeigt ab jetzt das Label der Aufgabe (`/factory:status`).
   Die Zeile `Freigabe:` hält fest, welche Fassung von Spec und Entwürfen der Nutzer übergibt. Ändert sich danach etwas daran, fragt die Factory an der Aufgabe nach, statt die neue Fassung still zu bauen.
5. **Rückmeldung:** Projekt, Link, die freigegebene Fassung (erste 7 Zeichen) und der Hinweis, dass die Factory die Aufgabe innerhalb einer Minute übernimmt. Stand später mit `/factory:status <projekt>`.

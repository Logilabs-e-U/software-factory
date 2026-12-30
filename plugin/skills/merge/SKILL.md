---
name: merge
description: Führt einen von der Software Factory abgenommenen Pull Request zusammen. Nur auf Aufruf durch den Nutzer.
argument-hint: "[projekt] <nummer des pull requests>"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/scripts/prs.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/merge.sh:*)
user-invocable: true
disable-model-invocation: true
---

# Pull Request zusammenführen

Argumente: $ARGUMENTS

Der Aufruf dieses Befehls mit einer Nummer ist der Auftrag zum Zusammenführen. Trotzdem gelten die Prüfungen unten: Schlägt eine fehl, nicht zusammenführen, sondern sagen warum.

## Daten (beim Aufruf geholt)
Ohne Projekt gilt das Projekt der Session, sonst alle Projekte.
```
!`${CLAUDE_PLUGIN_ROOT}/scripts/prs.sh $ARGUMENTS`
```

Steht dort statt Daten eine Fehlermeldung:
- `UNBEKANNT` oder `MEHRDEUTIG`: die genannten Projekte zeigen und fragen, welches gemeint ist.
- `NICHT-LESBAR`: Das Repo hängt nicht an dieser Cloud-Session. Mit dem Werkzeug `add_repo` anhängen (der Nutzer bestätigt das), dann das Skript selbst aufrufen.
- Eine Meldung zur Berechtigung oder gar keine Ausgabe: das Skript selbst aufrufen, genau so, ohne Pipe oder Umleitung.
- Zeile `QUELLE: factory.json`: Die Liste kommt aus der festen Liste im Plugin und kann unvollständig sein. In einem Halbsatz erwähnen.
Skript für den Notfall: `${CLAUDE_PLUGIN_ROOT}/scripts/prs.sh [projekt] [nummer]`

Zeigen die Daten mehr als ein Projekt und ist nicht klar, in welchem der Pull Request liegt: fragen.

## Schritte
1. **Welcher Pull Request?**
   - Nummer genannt: dieser. Gibt es ihn nicht unter den offenen, sag das und zeig die offenen.
   - Keine Nummer und genau einer wartet im Zustand `factory:review`: Nenn ihn (Nummer, Titel, ein Satz was er bringt, Ergebnis der Abnahme) und frag, ob er gemeint ist. Erst nach dem Ja weiter.
   - Keine Nummer und mehrere oder keiner: zeigen und fragen. Nie raten.
2. **Prüfen.** Alle müssen stimmen:
   - `herkunft` ist `dieses Repo`. Sonst nie zusammenführen.
   - Der Branch beginnt mit `factory/` (ein Feature) oder heißt `factory-teststand` (alle Features im Teststand zusammen).
   - Beim Teststand gibt es keine einzelne Aufgabe: Statt der nächsten beiden Punkte nenn die Features aus der Liste und frag, ob der Nutzer sie in der Vorschau ausprobiert hat. Erst nach dem Ja weiter.
   - Die zugehörige Aufgabe steht auf `factory:review`. Bei `factory:accepting` läuft die Abnahme noch, bei `factory:working` baut die Factory noch.
   - Die letzte Meldung der Factory nennt keine offenen Punkte aus der Abnahme. Gibt es welche, zeig sie wörtlich und frag, ob trotzdem zusammengeführt werden soll.
   - `zusammenfuehrbar` ist nicht `false`. Bei `false` gibt es einen Konflikt mit `main`: nicht zusammenführen, dem Nutzer `/factory:review` für einen Änderungswunsch an die Factory nennen. Beim Teststand stattdessen `/factory:bug` mit der Aufgabe „Konflikt zwischen Teststand und Hauptstand lösen“.
3. **Zusammenführen:** genau dieser eine Aufruf, ohne Pipe oder zweiten Befehl: `${CLAUDE_PLUGIN_ROOT}/scripts/merge.sh <besitzer>/<repo> <nummer> <stand>`. `<stand>` ist der Commit aus der Zeile `stand:` der Daten, die der Nutzer gesehen hat. Kam seitdem etwas dazu, lehnt das Skript ab: Daten neu holen, das Neue zeigen und noch einmal fragen. Das Skript prüft Branch, Entwurf, Zustand `factory:review` und Konflikte noch einmal selbst und führt nur den geprüften Stand zusammen. Es meldet `ZUSAMMENGEFUEHRT: …` oder `NICHT-ZUSAMMENGEFUEHRT: <grund>`. Den Grund wörtlich weitergeben, nicht mit `gh` umgehen.
4. **Rückmeldung:** was zusammengeführt wurde, Link, und dass die Factory die Aufgabe (beim Teststand alle enthaltenen) innerhalb einer Minute auf „done“ setzt und die Vorschau beendet.

Nur Pull Requests der Factory. Für alles andere auf GitHub verweisen.

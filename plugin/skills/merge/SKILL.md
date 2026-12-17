---
name: merge
description: Führt einen von der Software Factory abgenommenen Pull Request zusammen. Nur auf Aufruf durch den Nutzer.
argument-hint: "[projekt] <nummer des pull requests>"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/bin/prs.sh:*)
user-invocable: true
disable-model-invocation: true
---

# Pull Request zusammenführen

Argumente: $ARGUMENTS

Der Aufruf dieses Befehls mit einer Nummer ist der Auftrag zum Zusammenführen. Trotzdem gelten die Prüfungen unten: Schlägt eine fehl, nicht zusammenführen, sondern sagen warum.

## Schritte
1. **Projekt bestimmen:** Lies `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md` (Einstellungen: `${CLAUDE_PLUGIN_ROOT}/factory.json`, Projektliste: `${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh`) und folge ihm.
2. **Daten holen**, genau so, ohne Pipe oder Umleitung: `${CLAUDE_PLUGIN_ROOT}/bin/prs.sh <besitzer>/<repo>`
3. **Welcher Pull Request?**
   - Nummer genannt: dieser. Gibt es ihn nicht unter den offenen, sag das und zeig die offenen.
   - Keine Nummer und genau einer wartet im Zustand `factory:review`: Nenn ihn (Nummer, Titel, ein Satz was er bringt, Ergebnis der Abnahme) und frag, ob er gemeint ist. Erst nach dem Ja weiter.
   - Keine Nummer und mehrere oder keiner: zeigen und fragen. Nie raten.
4. **Prüfen.** Alle müssen stimmen:
   - Der Branch beginnt mit `factory/` (Pull Request der Factory).
   - Die zugehörige Aufgabe steht auf `factory:review`. Bei `factory:accepting` läuft die Abnahme noch, bei `factory:working` baut die Factory noch.
   - Die letzte Meldung der Factory nennt keine offenen Punkte aus der Abnahme. Gibt es welche, zeig sie wörtlich und frag, ob trotzdem zusammengeführt werden soll.
   - `zusammenfuehrbar` ist nicht `false`. Bei `false` gibt es einen Konflikt mit `main`: nicht zusammenführen, dem Nutzer `/factory:review` für einen Änderungswunsch an die Factory nennen.
5. **Zusammenführen:** `gh api -X PUT repos/<repo>/pulls/<nr>/merge -f merge_method=merge --jq .message`
6. **Rückmeldung:** was zusammengeführt wurde, Link, und dass die Factory die Aufgabe innerhalb einer Minute auf „done“ setzt und die Vorschau beendet.

Nur Pull Requests der Factory. Für alles andere auf GitHub verweisen.

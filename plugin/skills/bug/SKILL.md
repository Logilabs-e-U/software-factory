---
name: bug
description: Meldet einen Fehler an ein Projekt der Software Factory. Legt ein GitHub-Issue mit dem Label factory an, die Factory behebt ihn ohne Spec. Nutze es nur, wenn der Nutzer den Befehl aufruft.
argument-hint: "[projekt] <was falsch ist>"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/bin/stand.sh:*)
user-invocable: true
disable-model-invocation: true
---

# Fehler an die Software Factory melden

Argumente: $ARGUMENTS

Fehler nimmt die Factory ohne Spec an. Neues Verhalten ist kein Fehler: Dafür `/factory:write-spec` und `/factory:to-factory`.

## Schritte
1. **Projekt bestimmen:** Lies `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md` (Einstellungen: `${CLAUDE_PLUGIN_ROOT}/factory.json`, Projektliste: `${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh`) und folge ihm. Der Rest der Argumente ist die Beschreibung.
2. **Beschreibung vervollständigen.** Die Factory kann nicht nachsehen, was der Nutzer gesehen hat. Fehlt etwas davon, frag gezielt nach, höchstens eine Runde:
   - Wo (Seite, Adresse oder Funktion)
   - Schritte bis zum Fehler
   - Was passiert
   - Was stattdessen passieren soll
   Hast du eine Arbeitskopie, darfst du die Stelle im Code suchen und nennen. Den Fehler nicht selbst beheben.
3. **Angebunden?** Prüfen wie in der Referenz beschrieben. Wenn nicht: sagen, was fehlt, und fragen.
4. **Doppelte vermeiden:** `gh api "repos/<repo>/issues?labels=factory&state=open&per_page=100" --jq '.[] | select(.pull_request|not) | "\(.number) \(.title)"'`. Beschreibt eine offene Aufgabe denselben Fehler, zeig sie und frag, ob trotzdem eine neue angelegt werden soll.
5. **Entwurf zeigen** (Projekt, Titel, Text) und auf das Okay des Nutzers warten.
6. **Anlegen:**
   - Titel: kurzer Satz, der das falsche Verhalten nennt, ohne „Bug:“ davor
   - Text in eine Datei schreiben:
     ```
     **Wo:** …
     **Schritte:**
     1. …
     **Ist:** …
     **Soll:** …
     ```
   - `gh api repos/<repo>/issues -f title="…" -F body=@<datei> -f 'labels[]=factory'`
7. **Rückmeldung:** Link zum Issue und der Hinweis, dass die Factory es innerhalb einer Minute übernimmt. Stand später mit `/factory:status <projekt>`.

Keine Zugangsdaten, Kundendaten oder echten Belege in den Text schreiben. Das Issue liest ein Job-Container mit Internetzugang.

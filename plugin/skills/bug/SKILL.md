---
name: bug
description: Meldet einen Fehler an ein Projekt der Software Factory. Legt ein GitHub-Issue mit dem Label factory an, die Factory behebt ihn ohne Spec. Nutze es nur, wenn der Nutzer den Befehl aufruft.
argument-hint: "[projekt] <was falsch ist>"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/stand.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/aufgabe.sh:*), Read(/${CLAUDE_PLUGIN_ROOT}/**)
user-invocable: true
disable-model-invocation: true
---

# Fehler an die Software Factory melden

Argumente: $ARGUMENTS

Fehler nimmt die Factory ohne Spec an. Neues Verhalten ist kein Fehler: Dafür `/factory:write-spec` und `/factory:to-factory`.

## Projekt bestimmen
Projekte der Factory (beim Aufruf geholt; Spalten: Repo, angebunden, offene Aufgaben):
```
!`${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh`
```
Der erste Treffer gilt:
1. Das **erste Wort** der Argumente ist ein Projekt, wenn es (Groß- und Kleinschreibung egal) der volle Name `besitzer/repo`, der genaue Repo-Name oder ein ganzer Namensteil zwischen Bindestrichen ist, der nicht in jedem Projekt vorkommt (`office` für `logilabs-office`). `PROJ-<zahl>` ist nie ein Projekt. Passt es auf genau ein Projekt, gehört das Wort nicht zum restlichen Text. Passt es auf keines, bleibt es Teil des Textes. Passt es auf mehrere: fragen.
2. Steht oben `PROJEKT-DER-SESSION`, gilt dieses. Nennt das erste Wort ein **anderes** Projekt und folgt freier Text, vorher fragen, welches gemeint ist.
3. Sonst den Nutzer wählen lassen. Nie raten.

Sag in einem Satz, an welchem Projekt du arbeitest, bevor du etwas anlegst. Ist es nicht angebunden (`nein`), sag was fehlt (Repo im Token der Factory freigeben, dann auf dem Server `cd /opt/software-factory && ./scripts/add-repo.sh <repo>`) und frag, ob du trotzdem weitermachen sollst. Sonderfälle (Cloud-Session, `nicht-lesbar`, fehlende Liste): `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md`.

Der Rest der Argumente ist die Beschreibung.

## Schritte
1. **Beschreibung vervollständigen.** Die Factory kann nicht nachsehen, was der Nutzer gesehen hat. Fehlt etwas davon, frag gezielt nach, höchstens eine Runde:
   - Wo (Seite, Adresse oder Funktion)
   - Schritte bis zum Fehler
   - Was passiert
   - Was stattdessen passieren soll
   Hast du eine Arbeitskopie, darfst du die Stelle im Code suchen und nennen. Den Fehler nicht selbst beheben.
2. **Doppelte vermeiden:** offene Aufgaben holen mit `${CLAUDE_PLUGIN_ROOT}/scripts/stand.sh <projekt>` (genau so, ohne Pipe). Beschreibt eine offene Aufgabe denselben Fehler, zeig sie und frag, ob trotzdem eine neue angelegt werden soll.
3. **Entwurf zeigen** (Projekt, Titel, Text) und auf das Okay des Nutzers warten.
4. **Anlegen:**
   - Titel: kurzer Satz, der das falsche Verhalten nennt, ohne „Bug:“ davor
   - Text mit dem Werkzeug zum Schreiben von Dateien (nicht über die Shell) in eine neue Datei im Scratchpad- oder Temp-Ordner der Session schreiben:
     ```
     **Wo:** …
     **Schritte:**
     1. …
     **Ist:** …
     **Soll:** …
     ```
   - Genau dieser eine Aufruf, ohne Pipe, Umleitung, Variable oder zweiten Befehl, sonst fragt Claude Code nach: `${CLAUDE_PLUGIN_ROOT}/scripts/aufgabe.sh <besitzer>/<repo> <datei> <titel>`. Der Titel steht in einfachen Anführungszeichen und enthält selbst keine. Das Skript meldet `ANGELEGT: <link>` oder `FEHLER: …`. Einen Fehler wörtlich weitergeben, nicht mit `gh` umgehen.
5. **Rückmeldung:** Link zum Issue und der Hinweis, dass die Factory es innerhalb einer Minute übernimmt. Stand später mit `/factory:status <projekt>`.

Keine Zugangsdaten, Kundendaten oder echten Belege in den Text schreiben. Das Issue liest ein Job-Container mit Internetzugang.

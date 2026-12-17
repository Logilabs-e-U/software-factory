---
name: review
description: Zeigt die offenen Pull Requests eines Factory-Projekts so, dass der Nutzer entscheiden kann: was gebaut wurde, Ergebnis der Abnahme, Vorschau, Auffälligkeiten. Führt auf ausdrücklichen Wunsch zusammen oder schickt Änderungswünsche an die Factory. Nutze es bei Fragen wie "welche Pull Requests sind offen" oder "was muss ich prüfen".
argument-hint: "[projekt] [nummer]"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/bin/prs.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/bin/stand.sh:*)
user-invocable: true
---

# Pull Requests prüfen

Argumente: $ARGUMENTS

## Projekt
Lies `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md` (Einstellungen: `${CLAUDE_PLUGIN_ROOT}/factory.json`, Projektliste: `${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh`). Ist ein Projekt genannt oder steht die Session in einem, zeige nur dieses. Ohne beides: alle Projekte der Liste, ohne nachzufragen. Eine Zahl in den Argumenten ist die Nummer eines Pull Requests.

## Daten holen
Ruf je Projekt genau diesen Befehl auf, ohne Pipe oder Umleitung: `${CLAUDE_PLUGIN_ROOT}/bin/prs.sh <besitzer>/<repo>`

Er liefert je offenem Pull Request Titel, Link, Umfang, geänderte Dateien, die zugehörige Factory-Aufgabe mit Zustand und die letzte Meldung der Factory (darin stehen Ergebnis der Abnahme und der Link zur Vorschau).

## Ausgabe
Der Nutzer ist kein Entwickler. Je Pull Request, die wartenden zuerst:

- **Was es ist:** Titel, Projekt, Link.
- **Bereit zur Prüfung?** Nur beim Zustand `factory:review`. Bei `factory:accepting` läuft die Abnahme noch, bei `factory:working` baut die Factory noch: Dann sag, dass er warten soll, und stelle nichts zur Entscheidung.
- **Was gebaut wurde:** zwei bis vier Sätze in Alltagssprache, aus Titel, Dateien und Meldung der Factory. Keine Dateiliste.
- **Abnahme:** bestanden oder nicht, wie viele Szenarien, offene Punkte wörtlich.
- **Vorschau:** der Link aus der Meldung, falls einer da ist, mit dem Hinweis, dass der Nutzername `factory` ist und das Passwort auf dem Server liegt.
- **Auffälligkeiten:** nur was eine Entscheidung braucht. Zum Beispiel: Änderungen außerhalb des Features, neue Zugangsdaten-Variablen, gelöschte Tests, Dateien unter `.factory/` oder `.github/`, `zusammenfuehrbar: false`. Gibt es keine, sag das.

Hat der Nutzer eine Nummer genannt und will er mehr wissen, lies die Änderungen selbst: `gh api repos/<repo>/pulls/<nr> -H "Accept: application/vnd.github.diff"`. Beurteile dann, ob sie zur Spec passen (`Spec:`-Zeile im Text der Aufgabe).

Schließe mit den drei Möglichkeiten: zusammenführen (`/factory:merge <projekt> <nummer>` oder einfach sagen), Änderung verlangen, liegen lassen.

## Zusammenführen
Nur wenn der Nutzer es in dieser Unterhaltung für genau diesen Pull Request ausdrücklich sagt („führe 4 zusammen“). Ein „passt“ oder „sieht gut aus“ reicht nicht: Dann frag nach.

1. Zustand der Aufgabe muss `factory:review` sein. Sonst nicht zusammenführen, sondern sagen warum.
2. Zusammenführen: `gh api -X PUT repos/<repo>/pulls/<nr>/merge -f merge_method=merge`
3. Rückmeldung: erledigt, und dass die Factory die Aufgabe innerhalb einer Minute auf „done“ setzt.

Ist die Aufgabe nicht von der Factory (Branch beginnt nicht mit `factory/`), nicht zusammenführen. Nur anzeigen.

## Änderung verlangen
Die Factory arbeitet weiter, wenn der Nutzer an der **Aufgabe** antwortet (nicht am Pull Request). Den Wortlaut mit dem Nutzer abstimmen, den Entwurf zeigen, nach seinem Okay senden:

`gh api repos/<repo>/issues/<aufgabe>/comments -F body=@<datei>`

Der Text nennt konkret, was anders sein soll und woran man erkennt, dass es stimmt. Keine Zugangsdaten hineinschreiben.

Hinweis an den Nutzer: Der Kommentar erscheint unter seinem GitHub-Konto. Läuft die Factory unter demselben Konto, erkennt sie ihn trotzdem als Antwort eines Menschen, solange er keine Markierung `<!-- software-factory:` enthält.

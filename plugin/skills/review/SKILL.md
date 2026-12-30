---
name: review
description: Zeigt die offenen Pull Requests eines Factory-Projekts so, dass der Nutzer entscheiden kann, was gebaut wurde, Ergebnis der Abnahme, Vorschau, Auffälligkeiten. Schickt auf Wunsch Änderungswünsche an die Factory oder führt zusammen. Nutze es bei Fragen wie "welche Pull Requests sind offen" oder "was muss ich prüfen".
argument-hint: "[projekt] [nummer]"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/scripts/prs.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/stand.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/merge.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/kommentar.sh:*)
user-invocable: true
---

# Pull Requests prüfen

Argumente: $ARGUMENTS

## Daten (beim Aufruf geholt)
Ohne Projekt gilt das Projekt der Session, sonst alle Projekte. Eine Zahl in den Argumenten ist die Nummer eines Pull Requests.
```
!`${CLAUDE_PLUGIN_ROOT}/scripts/prs.sh $ARGUMENTS`
```
Je offenem Pull Request: Titel, Link, Umfang, geänderte Dateien, die zugehörige Factory-Aufgabe mit Zustand und die letzte Meldung der Factory (darin stehen Ergebnis der Abnahme und der Link zur Vorschau).

Sind die Daten da, ohne weiteren Werkzeugaufruf direkt antworten.

Steht dort statt Daten eine Fehlermeldung:
- `UNBEKANNT` oder `MEHRDEUTIG`: die genannten Projekte zeigen und fragen, welches gemeint ist.
- `NICHT-LESBAR`: Das Repo hängt nicht an dieser Cloud-Session. Mit dem Werkzeug `add_repo` anhängen (der Nutzer bestätigt das), dann das Skript selbst aufrufen.
- Eine Meldung zur Berechtigung oder gar keine Ausgabe: das Skript selbst aufrufen, genau so, ohne Pipe oder Umleitung.
- Zeile `QUELLE: factory.json`: Die Liste kommt aus der festen Liste im Plugin und kann unvollständig sein. In einem Halbsatz erwähnen.
Skript für den Notfall: `${CLAUDE_PLUGIN_ROOT}/scripts/prs.sh [projekt] [nummer]`

## Ausgabe
Der Nutzer ist kein Entwickler. Je Pull Request, die wartenden zuerst:

- **Was es ist:** Titel, Projekt, Link.
- **Bereit zur Prüfung?** Der Teststand immer. Sonst nur beim Zustand `factory:review`. Bei `factory:accepting` läuft die Abnahme noch, bei `factory:working` baut die Factory noch: Dann sag, dass er warten soll, und stelle nichts zur Entscheidung.
- **Was gebaut wurde:** zwei bis vier Sätze in Alltagssprache, aus Titel, Dateien und Meldung der Factory. Keine Dateiliste.
- **Abnahme:** bestanden oder nicht, wie viele Szenarien, offene Punkte wörtlich.
- **Entwurf und Ergebnis:** Steht in der Meldung ein Abschnitt mit diesem Namen, gib je Bild den Link und den Satz zur Abweichung weiter. Links ist der freigegebene Entwurf, rechts die gebaute Seite. Fehlt er, obwohl die Spec Entwürfe nennt, sag das.
- **Teststand:** Heißt der Branch `factory-teststand`, sind alle Features aus der Liste einzeln abgenommen und dort zusammengeführt. Nenn sie, gib den Link aus der Zeile `vorschau:` und sag, dass sie erst mit diesem Pull Request in den Hauptstand kommen.
- **Vorschau:** der Link aus der Zeile `vorschau:`, falls einer da ist, mit dem Hinweis, dass der Nutzername `factory` ist und das Passwort auf dem Server liegt.
- **Auffälligkeiten:** nur was eine Entscheidung braucht. Zum Beispiel: Änderungen außerhalb des Features, neue Zugangsdaten-Variablen, gelöschte Tests, Dateien unter `.factory/` oder `.github/`, `zusammenfuehrbar: false`. Gibt es keine, sag das.

Hat der Nutzer eine Nummer genannt und will er mehr wissen, lies die Änderungen selbst: `gh api repos/<repo>/pulls/<nr> -H "Accept: application/vnd.github.diff"`. Beurteile dann, ob sie zur Spec passen (`Spec:`-Zeile im Text der Aufgabe).

Schließe mit den drei Möglichkeiten: zusammenführen (`/factory:merge <projekt> <nummer>` oder einfach sagen), Änderung verlangen, liegen lassen.

## Zusammenführen
Nur wenn der Nutzer es in dieser Unterhaltung für genau diesen Pull Request ausdrücklich sagt („führe 4 zusammen“). Ein „passt“ oder „sieht gut aus“ reicht nicht: Dann frag nach.

1. Zustand der Aufgabe muss `factory:review` sein. Der Teststand hat keine einzelne Aufgabe: Nenn stattdessen die enthaltenen Features und frag, ob der Nutzer sie in der Vorschau ausprobiert hat. Sonst nicht zusammenführen, sondern sagen warum.
2. Zusammenführen mit genau diesem einen Aufruf, ohne Pipe oder zweiten Befehl: `${CLAUDE_PLUGIN_ROOT}/scripts/merge.sh <besitzer>/<repo> <nummer> <stand>`. `<stand>` ist der Commit aus der Zeile `stand:`, die der Nutzer gesehen hat. Meldet das Skript `NICHT-ZUSAMMENGEFUEHRT: <grund>`, den Grund wörtlich weitergeben, nicht mit `gh` umgehen.
3. Rückmeldung: erledigt, und dass die Factory die Aufgabe innerhalb einer Minute auf „done“ setzt.

Ist die Aufgabe nicht von der Factory (Branch beginnt nicht mit `factory/` und heißt nicht `factory-teststand`, oder `herkunft` ist ein fremdes Repo), nicht zusammenführen. Nur anzeigen.

## Änderung verlangen
Beim Teststand geht das nicht über einen Kommentar: Fehler und Wünsche kommen als neue Aufgabe mit `/factory:bug <projekt>`, die Factory baut sie auf dem Teststand.

Die Factory arbeitet weiter, wenn der Nutzer an der **Aufgabe** antwortet (nicht am Pull Request). Den Wortlaut mit dem Nutzer abstimmen, den Entwurf zeigen, nach seinem Okay senden:

Den Text mit dem Werkzeug zum Schreiben von Dateien (nicht über die Shell) in eine neue Datei im Scratchpad- oder Temp-Ordner der Session schreiben, dann genau dieser eine Aufruf: `${CLAUDE_PLUGIN_ROOT}/scripts/kommentar.sh <besitzer>/<repo> <nummer-der-aufgabe> <datei>`. Das Skript meldet `GESENDET: <link>` oder `FEHLER: …`.

Der Text nennt konkret, was anders sein soll und woran man erkennt, dass es stimmt. Keine Zugangsdaten hineinschreiben.

Hinweis an den Nutzer: Der Kommentar erscheint unter seinem GitHub-Konto. Läuft die Factory unter demselben Konto, erkennt sie ihn trotzdem als Antwort eines Menschen, solange er keine Markierung `<!-- software-factory:` enthält.

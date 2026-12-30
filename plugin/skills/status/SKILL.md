---
name: status
description: Zeigt, was die Software Factory gerade tut und wo sie auf den Nutzer wartet, für ein Projekt oder für alle. Nutze es bei Fragen wie "wie weit ist die Factory" oder "wartet etwas auf mich".
argument-hint: "[projekt]"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/scripts/stand.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh:*)
user-invocable: true
---

# Stand der Factory

Argumente: $ARGUMENTS

## Daten (beim Aufruf geholt)
Ohne Projekt gilt das Projekt der Session, sonst alle Projekte.
```
!`${CLAUDE_PLUGIN_ROOT}/scripts/stand.sh $ARGUMENTS`
```
Je offener Aufgabe: Nummer, Titel, Zustand (das Label `factory:<zustand>`), Link, Pull Request der Aufgabe, letzte Meldung der Factory. Steht beim Zustand `keines`, hat die Factory die Aufgabe noch nicht gesehen: unter einer Minute normal, länger heißt, das Projekt ist nicht angebunden oder der Runner steht.

Sind die Daten da, ohne weiteren Werkzeugaufruf direkt antworten.

Steht dort statt Daten eine Fehlermeldung:
- `UNBEKANNT` oder `MEHRDEUTIG`: die genannten Projekte zeigen und fragen, welches gemeint ist.
- `NICHT-LESBAR`: Das Repo hängt nicht an dieser Cloud-Session. Mit dem Werkzeug `add_repo` anhängen (der Nutzer bestätigt das), dann das Skript selbst aufrufen.
- Eine Meldung zur Berechtigung oder gar keine Ausgabe: das Skript selbst aufrufen, genau so, ohne Pipe oder Umleitung.
- Zeile `QUELLE: factory.json`: Die Liste kommt aus der festen Liste im Plugin und kann unvollständig sein. In einem Halbsatz erwähnen.
Skript für den Notfall: `${CLAUDE_PLUGIN_ROOT}/scripts/stand.sh [projekt]`

## Zustände
| Label | Bedeutung | Wer ist dran |
|---|---|---|
| keines | noch nicht gesehen (siehe oben) | Factory |
| `factory:new` | angenommen, wartet auf einen freien Platz | Factory |
| `factory:checking` | Factory prüft die Aufgabe | Factory |
| `factory:approved` | freigegeben, Bau startet | Factory |
| `factory:working` | Factory baut | Factory |
| `factory:accepting` | Abnahme gegen verdeckte Szenarien | Factory |
| `factory:question` | Factory hat eine Frage gestellt | **Nutzer** |
| `factory:review` | Pull Request liegt zur Prüfung bereit | **Nutzer** |
| `factory:rejected` | abgelehnt, Grund steht im Kommentar | **Nutzer** |
| `factory:failed` | Lauf gescheitert, Grund steht im Kommentar | **Nutzer** |
| `factory:staged` | bestanden, im Teststand, wartet auf den Pull Request „Teststand übernehmen“ | **Nutzer**, sobald die Kette fertig ist |
| `factory:done` | erledigt | niemand |

Steht bei einer Aufgabe `baut-auf: #<nummer>` und sie ist auf `keines` oder `factory:new`, wartet sie auf diese Vorgänger. Das ist normal. Steht ein Vorgänger auf Rückfrage, Fehlschlag, Ablehnung oder Review, sag, dass die Kette deshalb steht und was der Nutzer tun muss.

Bleibt eine andere Aufgabe auf `factory:new`, obwohl die Factory sonst nichts bearbeitet, wurde sie vermutlich unter dem Bot-Account der Factory angelegt. Solche Aufgaben startet die Factory nicht. Sag das dem Nutzer.

## Ausgabe
Zuerst, was auf den Nutzer wartet: Aufgabe, Projekt, in einem Satz was die Factory will (Frage wörtlich, oder Link zum PR), Link. Danach, was die Factory gerade selbst bearbeitet. Gibt es nichts, sag das in einem Satz. Wartet ein Pull Request, verweise auf `/factory:review <projekt>`.

Nur berichten. Nicht mergen, keine Frage der Factory beantworten und kein Label ändern, außer der Nutzer verlangt es in dieser Unterhaltung ausdrücklich.

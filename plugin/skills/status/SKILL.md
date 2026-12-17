---
name: status
description: Zeigt, was die Software Factory gerade tut und wo sie auf den Nutzer wartet, für ein Projekt oder für alle. Nutze es bei Fragen wie "wie weit ist die Factory" oder "wartet etwas auf mich".
argument-hint: "[projekt]"
user-invocable: true
---

# Stand der Factory

Argumente: $ARGUMENTS

## Projekt
Lies `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md` (Einstellungen: `${CLAUDE_PLUGIN_ROOT}/factory.json`). Ist ein Projekt genannt oder steht die Session in einem, zeige nur dieses. Ohne beides: alle Projekte der Liste, ohne nachzufragen.

## Daten holen (je Projekt)
- Offene Aufgaben: `gh api "repos/<repo>/issues?labels=factory&state=open&per_page=100"`. Einträge mit `pull_request` überspringen.
- Der Zustand ist das Label `factory:<zustand>`. Ohne solches Label hat die Factory die Aufgabe noch nicht gesehen: unter einer Minute normal, länger heißt, das Projekt ist nicht angebunden oder der Runner steht.
- Letzte Meldung der Factory: `gh api "repos/<repo>/issues/<nr>/comments?per_page=100"`, der letzte Kommentar mit der Markierung `<!-- software-factory:`. Bei mehr als 100 Kommentaren die letzte Seite lesen.
- Pull Request der Aufgabe: `gh api "repos/<repo>/pulls?state=open&per_page=100" --jq '.[] | select(.head.ref=="factory/<nr>") | .html_url'`. Die Factory arbeitet immer auf dem Branch `factory/<nr>`, nur dieser PR gehört zur Aufgabe. Erwähnungen von `#<nr>` zählen nicht.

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
| `factory:done` | erledigt | niemand |

Bleibt eine Aufgabe auf `factory:new`, obwohl die Factory sonst nichts bearbeitet, wurde sie vermutlich unter dem Bot-Account der Factory angelegt. Solche Aufgaben startet die Factory nicht. Sag das dem Nutzer.

## Ausgabe
Zuerst, was auf den Nutzer wartet: Aufgabe, Projekt, in einem Satz was die Factory will (Frage wörtlich, oder Link zum PR), Link. Danach, was die Factory gerade selbst bearbeitet. Gibt es nichts, sag das in einem Satz.

Nur berichten. Nicht mergen, keine Frage der Factory beantworten und kein Label ändern, außer der Nutzer verlangt es in dieser Unterhaltung ausdrücklich.

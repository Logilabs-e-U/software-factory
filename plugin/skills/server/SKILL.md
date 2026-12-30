---
name: server
description: Zeigt und ändert die Einstellungen der Software Factory auf dem Server (gleichzeitige Läufe, Modell, Denkstufe, Speicher je Lauf), startet den Runner neu oder aktualisiert die Factory. Nur auf Aufruf durch den Nutzer.
argument-hint: "[zeigen | parallel <1-4> | modell <name> | denkstufe <stufe> | teststand <projekt> an | speicher <z. B. 3g> | neustart | aktualisieren]"
user-invocable: true
disable-model-invocation: true
---

# Factory-Server einstellen

Argumente: $ARGUMENTS

Die Einstellungen liegen auf dem Server, nicht bei GitHub. Geändert werden sie nur über das Skript `scripts/einstellung.sh` im Factory-Ordner auf dem Server. Es prüft jeden Wert, rechnet den Speicher nach, sichert die vorherige Fassung und startet den Runner nur neu, wenn kein Lauf arbeitet. Zugangsdaten zeigt es nie.

Server und Ordner stehen in `${CLAUDE_PLUGIN_ROOT}/factory.json` unter `server` (SSH-Ziel) und `serverOrdner`.

## Was der Nutzer will
| Eingabe | Aufruf auf dem Server |
|---|---|
| nichts, `zeigen`, „wie ist es eingestellt“ | `einstellung.sh zeigen` |
| `parallel 3`, „drei gleichzeitig“ | `einstellung.sh setzen maxParallel 3` |
| `modell opus` (auch `sonnet`, `haiku`, `fable` oder eine volle Kennung wie `claude-opus-5-5`) | `einstellung.sh setzen model opus` |
| `denkstufe high` (`low`, `medium`, `high`, `xhigh`, `max`; `vorgabe` nimmt die Einstellung wieder heraus) | `einstellung.sh setzen effort high` |
| `speicher 2500m` (je Lauf) | `einstellung.sh setzen containerMemory 2500m` |
| „Zeitlimit 120 Minuten“ | `einstellung.sh setzen jobTimeoutMinutes 120` |
| „zwei Vorschauen“ | `einstellung.sh setzen preview.max 2` |
| `context7 aus` (oder `an`) | `einstellung.sh setzen context7 aus` |
| `teststand office an` (oder `aus`) | `einstellung.sh teststand <besitzer>/<repo> an` |
| `neustart` | `einstellung.sh neustart` |
| `aktualisieren`, „Factory auf den neuesten Stand“ | `einstellung.sh aktualisieren` |

Modell und Denkstufe gelten für alle Läufe (Prüfung, Entwicklung, Abnahme). Ein Kurzname wie `opus` meint immer das neueste Modell dieser Reihe, das Claude Code im Job-Image kennt; welches wirklich lief, zeigt `zeigen` unter `zuletzt-gelaufen`. Höhere Denkstufen brauchen mehr Zeit und mehr vom Kontingent des Claude-Abos: Bei `xhigh` oder `max` das einmal sagen, bevor du es setzt. Eine neue Denkstufe wirkt erst, wenn der Server die Factory-Fassung mit dieser Einstellung hat (`aktualisieren`).

**Teststand:** Ist er für ein Projekt an, führt die Factory bestandene Features selbst auf dem Branch `factory-teststand` zusammen und baut dort weiter. In den Hauptstand kommt alles nur über einen Pull Request, den der Nutzer zusammenführt. Sag das in einem Satz, bevor du ihn einschaltest.

Andere Einstellungen ändert dieser Befehl nicht (Projekte, Zugänge, Login der Factory). Dafür auf `docs/logilabs-vps-installation.md` im Factory-Repo verweisen.

## Ablauf
1. **Erreichbarkeit prüfen und Stand holen:**
   `ssh -o BatchMode=yes -o ConnectTimeout=8 <server> <serverOrdner>/scripts/einstellung.sh zeigen`
2. **Geht SSH nicht** (Cloud-Session, kein Schlüssel auf diesem Rechner, Zeitüberschreitung): nichts weiter versuchen, kein Passwort erfragen. Gib dem Nutzer den fertigen Befehl zum Einfügen auf dem Server, in einem eigenen Code-Block:
   `cd <serverOrdner> && ./scripts/einstellung.sh <aufruf>`
   Sag in einem Satz, dass Cloud-Sessions den Server nicht erreichen, und bitte um die Ausgabe. Meldet der Server, dass es das Skript nicht gibt, ist die Factory dort zu alt: zuerst `cd <serverOrdner> && git pull`.
3. **Nur anzeigen:** Ausgabe in Alltagssprache wiedergeben (gleichzeitige Läufe, Modell und Denkstufe, zuletzt gelaufenes Modell, Speicher je Lauf, freier Speicher, laufende Läufe, Stand der Factory). Fertig.
4. **Ändern:** Sag in einem Satz, was du von welchem Wert auf welchen änderst, und führe es aus:
   `ssh -o BatchMode=yes <server> <serverOrdner>/scripts/einstellung.sh setzen <name> <wert>`
   Der Aufruf des Befehls mit einem Wert ist der Auftrag. Bei `aktualisieren` und bei unklarer Eingabe vorher fragen.
5. **Ergebnis wiedergeben:**
   - `GEAENDERT` und `NEU-GESTARTET`: Die Einstellung gilt ab sofort.
   - `NICHT-NEU-GESTARTET`: Es arbeiten noch Läufe. Die Einstellung gilt nach dem nächsten Neustart; biete an, später `neustart` aufzurufen.
   - `FEHLER: Das übersteigt verfügbaren Speicher …`: Nichts wurde geändert. Zeig die Speicher-Rechnung und nenn die Auswege (weniger gleichzeitige Läufe, kleinerer Speicher je Lauf, größerer Server). `--trotzdem` nur anhängen, wenn der Nutzer das nach dieser Erklärung ausdrücklich verlangt.
   - `WARNUNG`: wörtlich weitergeben.

## Grenzen
- Keine anderen Befehle auf dem Server ausführen als `einstellung.sh` mit den Aufrufen oben. Keine Dateien dort lesen oder ändern, insbesondere nicht `/etc/software-factory/secrets.env`.
- Will der Nutzer etwas, das das Skript nicht kann, sag das und nenn den Weg von Hand.

# Das Factory-Plugin für Claude Code

Das Plugin bringt die Befehle, mit denen du aus Claude heraus mit der Factory arbeitest. Es liegt in diesem Repo unter `plugin/`, die Liste dazu in `.claude-plugin/marketplace.json`.

## Befehle

| Befehl | Was er tut |
|---|---|
| `/factory:projects` | zeigt alle Projekte der Factory mit offenen Aufgaben |
| `/factory:status [projekt]` | was die Factory gerade tut und wo sie auf dich wartet |
| `/factory:review [projekt] [nummer]` | offene Pull Requests: was gebaut wurde, Abnahme, Vorschau. Führt auf dein ausdrückliches Wort zusammen oder schickt Änderungswünsche an die Factory |
| `/factory:merge [projekt] <nummer>` | führt einen von der Factory abgenommenen Pull Request zusammen, ohne Umweg über GitHub |
| `/factory:concept [projekt] [PROJ-X oder Thema]` | erarbeitet das Konzept sichtbar: Varianten im Vergleich, klickbarer Entwurf, Ablaufdiagramme. Hält die Entscheidungen mit Bildern unter `docs/concept/` fest, die Factory baut und prüft danach. Auf der Vorschauseite kannst du direkt kommentieren, daraus werden Änderungen und Abnahmeregeln |
| `/factory:write-spec [projekt] <feature>` | erarbeitet im Interview die Spec eines Features |
| `/factory:plan [projekt] [Konzept]` | macht aus einem fertigen Konzept einen Bauplan: erkennt, was gebraucht wird, schneidet Pakete mit Reihenfolge, schreibt die Specs und übergibt sie nach einer Freigabe als Kette |
| `/factory:to-factory [projekt] PROJ-X` | übergibt eine fertige Spec an die Factory |
| `/factory:bug [projekt] <was falsch ist>` | meldet einen Fehler, ohne Spec |
| `/factory:server [zeigen \| parallel 2 \| modell … \| denkstufe … \| aktualisieren]` | Einstellungen der Factory auf dem Server zeigen und ändern. Braucht SSH-Zugang vom eigenen Rechner; in einer Cloud-Session liefert der Befehl die Zeile zum Einfügen auf dem Server |
| `/factory:init` | startet ein neues Projekt: legt bei Bedarf das Repo an, füllt es aus der Vorlage (`plugin/template/`) und richtet es ein (Produktbeschreibung, Stack, Design, Feature-Liste) |

## Projekt angeben

Das erste Wort ist das Projekt. Der Kurzname reicht: `office` für `Logilabs-e-U/logilabs-office`.

```
/factory:bug office Die Summe in der Monatsübersicht stimmt nicht
/factory:to-factory office PROJ-2
/factory:status
```

Lässt du es weg, gilt das Projekt, in dem die Session gerade steht. Steht sie in keinem, fragt Claude nach und zeigt die Auswahl. `/factory:status` ohne Projekt zeigt alle.

Welche Organisation durchsucht wird, steht in `plugin/factory.json`. In Cloud-Sessions darf Claude die Organisation nicht auflisten. Dort gilt die Liste `projekte` in derselben Datei: Trag ein neues Projekt dort ein und erhöhe die Version des Plugins.

## Was eine Übergabe festhält
`/factory:to-factory` schreibt in die Aufgabe, welche Fassung von Spec und Entwürfen du freigibst (`Freigabe: <commit>`). Ändert sich danach etwas daran, baut die Factory nicht still die neue Fassung, sondern fragt an der Aufgabe nach und verlinkt den Unterschied. Antworte darauf nur mit `ja`, dann gilt genau die gezeigte Fassung. Das gilt auch, wenn du die Spec nach einer Rückfrage selbst geändert hast: Die Factory zeigt dir den Unterschied einmal und wartet auf dein `ja`. Soll die alte Fassung gelten, stell sie im Projekt wieder her und schreib einen kurzen Kommentar. Änderungen an `decisions.md`, `flows.md` und an anderen Features lösen keine Frage aus. Aufgaben ohne diese Zeile (Fehlermeldungen, ältere Übergaben) laufen wie bisher.

## Mehrere Pakete nacheinander
`/factory:plan` legt je Paket eine Aufgabe an. Die Zeile `Nach: #12` darin heißt: erst beginnen, wenn #12 zusammengeführt ist. Eine Rückfrage oder ein Fehlschlag hält nur die Pakete an, die darauf aufbauen.

**Ohne Teststand** (Vorgabe) wartet jedes Paket, bis du das vorige zusammengeführt hast.

**Mit Teststand** (`/factory:server teststand office an`) führt die Factory bestandene Pakete selbst auf dem Branch `factory-teststand` zusammen und baut dort weiter. Ändern zwei Pakete dieselben Stellen, löst sie das und prüft neu. Der Hauptstand bleibt unberührt, bis du den Pull Request „Teststand übernehmen“ zusammenführst. Bitte normal zusammenführen, nicht mit „Squash“.

**Nachricht aufs Handy** (freiwillig): Steht `MELDUNG_URL` in `/etc/software-factory/secrets.env`, schickt die Factory eine kurze Nachricht, wenn sie auf dich wartet. Es geht eine Slack-Adresse (Incoming Webhook) oder ein eigener ntfy-Server. Die Nachricht enthält Projekt, Titel und Link. Öffentliche ntfy-Themen kann jeder mitlesen, der den Namen kennt.

## Aktuelle Dokumentation (context7)
Beim Bauen schlägt die Factory Bibliotheken in context7 nach, statt sich auf ihr Gedächtnis zu verlassen. Nach außen gehen laut Arbeitsanweisung nur der Name der Bibliothek, die Version und eine technische Frage, nie Code oder Inhalte deines Projekts. Fällt der Dienst aus, baut sie normal weiter. Abschalten: `/factory:server context7 aus`.

Es geht ohne Anmeldung, mit begrenztem Kontingent. Mit einem kostenlosen Schlüssel von context7.com gibt es mehr. Er kommt als `CONTEXT7_API_KEY` in `/etc/software-factory/secrets.env`, danach den Dienst neu starten.

## Rückfragen

Lesen läuft ohne Rückfrage: Projektliste, Stand und offene Pull Requests holen mitgelieferte Skripte (`plugin/scripts/`), die das Plugin vorab freigibt. Eine Ausnahme beim Schreiben: `/factory:init` kopiert die Dateien der Vorlage ohne weitere Rückfrage in den Projektordner (`plugin/scripts/vorlage.sh`, überschreibt nie eine vorhandene Datei), nachdem Claude im Chat gefragt hat. Auch Aufgabe anlegen, Änderungswunsch senden und Zusammenführen laufen über feste Skripte (`aufgabe.sh`, `kommentar.sh`, `merge.sh`) ohne Rückfrage von Claude Code. Die Sicherung liegt woanders: `/factory:to-factory`, `/factory:bug` und `/factory:merge` startet nur der Nutzer selbst, bei Fehlermeldung und Änderungswunsch zeigt Claude vorher den Entwurf, und die Skripte prüfen selbst (Factory-Projekt, keine doppelte Übergabe, Abnahme bestanden, kein Konflikt). Eine Rückfrage kann noch kommen, wenn Claude die Textdatei schreibt.

## Installieren

**Claude Code im Terminal oder in der Desktop-App (lokal):**

```bash
claude plugin marketplace add Logilabs-e-U/software-factory
```

```bash
claude plugin install factory@logilabs
```

Das Repo ist privat. Dein Rechner braucht dafür Zugriff über git, zum Beispiel nach `gh auth login` und `gh auth setup-git`. Liegt das Repo schon bei dir, geht auch `./scripts/install-local-skills.sh`.

**Cloud-Sessions (claude.ai, App):** Plugins vom eigenen Rechner gelten dort nicht. Füge die Liste unter `claude.ai/customize/plugins` hinzu („Marketplace hinzufügen“, `Logilabs-e-U/software-factory`) und schalte `factory` ein. Neue Sessions haben die Befehle dann schon im Startbildschirm.

**Alte Fassungen:** Liegen noch Kopien von `init`, `write-spec` oder `to-factory` unter `~/.claude/skills/` oder in einem Projekt unter `.claude/skills/`, lösch sie. Sonst gibt es die Befehle doppelt, und die Kopien veralten.

## Aktualisieren

```bash
claude plugin marketplace update logilabs
```

Wer eine Änderung an den Befehlen veröffentlicht, erhöht `version` in `plugin/.claude-plugin/plugin.json`. Sonst holen installierte Fassungen die Änderung nicht.

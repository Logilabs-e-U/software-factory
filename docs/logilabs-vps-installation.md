# Installation auf dem Logilabs-VPS

Diese Anleitung ergänzt [hostinger-vps-setup.md](hostinger-vps-setup.md). Die Originalanleitung geht von einem leeren Server aus. Auf dem Logilabs-VPS laufen schon andere Dienste, und die Factory arbeitet hier mit einem eingeschränkten Token statt mit einem vollen Login. Wo sich beide Anleitungen widersprechen, gilt diese.

Alle Befehle auf dem Server führt Daniel aus oder gibt sie einzeln frei.

## 1. Stand des Servers

Rein lesend über die Hostinger-API geprüft am 17.12.2026. Was die API nicht zeigt, steht in Schritt 3 als Befehl zum Nachsehen.

| Punkt | Befund |
|---|---|
| Server | `srv1611656.hstgr.cloud`, `76.13.33.64`, KVM 2, Ubuntu 24.04, 2 Kerne, 8 GB RAM, 100 GB Platte |
| Docker | vorhanden, sieben Compose-Projekte unter `/docker/` |
| Laufende Dienste | zwei n8n-Instanzen (`n8n-ebkd`, `n8n-yaub`), `traefik-0sxc`, `waha-cn9l`, `hermes-agent-wvu5`, `spielewelt` |
| Arbeitsspeicher | belegt 2,5 bis 2,7 GB in den letzten 7 Tagen, also rund 5,3 GB frei |
| CPU | unter 6 % Auslastung in den letzten 7 Tagen |
| Platte | 31 GB von 100 GB belegt |
| Hostinger-Firewall | keine angelegt, keine aktiv |
| Offene Container-Ports | 32768 bis 32773 sind auf allen Adressen veröffentlicht |

Was daraus folgt:

- **Arbeitsspeicher reicht für einen Lauf.** Ein Job-Container (höchstens 3 GB) plus eine Vorschau (höchstens 1,5 GB) lassen rund 0,8 GB Reserve. Zwei Läufe gleichzeitig passen nicht. Deshalb `maxParallel: 1`.
- **Die HTTPS-Vorschau aus der Originalanleitung (Schritt 6b) geht so nicht.** Sie startet einen eigenen Caddy, der die Ports 80 und 443 braucht. Die belegt sehr wahrscheinlich Traefik (Prüfung in Schritt 3). Start deshalb mit `http://76.13.33.64:4001`, HTTPS später über den vorhandenen Traefik.
- **`ufw enable` aus der Originalanleitung (Schritt 13) nicht einfach ausführen.** Ohne Freigabe für 80 und 443 wären n8n und die anderen Dienste von außen weg. Siehe Schritt 9.

## 2. Vorarbeit bei GitHub

Die Factory startet unter Daniels eigenem Account mit einem eng zugeschnittenen Token. Ein eigener Bot-Account kommt später dazu, siehe Abschnitt 13. Der Zugriff der Factory hängt am Token, nicht am Account: Was der Token nicht erreicht, erreicht kein Job-Container.

### Token erstellen

Mit dem eigenen Account bei GitHub (im Folgenden `DEIN-LOGIN`): **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**:

- Resource owner: `Logilabs-e-U`
- Repository access: **Only select repositories**, nur die Factory-Repos (zum Start `logilabs-office`)
- Repository permissions: **Contents** Read and write, **Issues** Read and write, **Pull requests** Read and write, **Metadata** Read-only
- Alles andere bleibt auf „No access“. Insbesondere **Workflows** und **Administration**: Die Factory soll weder die CI noch Repo-Einstellungen ändern können.
- Ablaufdatum setzen und im Kalender vormerken. Läuft der Token ab, schlagen alle Läufe fehl.

Nicht den klassischen Token nehmen („Tokens (classic)“): Der gilt für alle Repos, auf die der Account Zugriff hat.

### Was dieser Start nicht absichert

- **`main` ist nicht geschützt.** Die Organisation hat den Plan GitHub Free. Den Branch-Schutz gibt es bei privaten Repos erst ab GitHub Team. Die Factory könnte mit ihrem Token direkt auf `main` pushen und mergen. Dass sie es nicht tut, steht nur in der Anweisung des Agents.
- **Die Factory kann sich selbst antworten.** Ihr Token gehört demselben Account wie Daniels Kommentare. Ein Agent könnte eine Rückfrage selbst beantworten oder ein neues Issue anlegen. Das kostet Laufzeit.

Beides ist für den Start vertretbar, solange in den Repos und auf der Vorschau keine echten Zugangsdaten und keine echten Belege liegen. Abschnitt 13 schließt die zweite Lücke, Abschnitt 14 die erste.

## 3. Auf dem Server nachsehen

Diese Befehle lesen nur und ändern nichts:

```bash
ss -tlnp | grep -E ':(80|443|4001|2019|5001)\b'
```

```bash
ufw status verbose
```

```bash
free -h && df -h / && docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

Erwartet wird: 80 und 443 gehören Traefik, 4001, 2019 und 5001 sind frei, `ufw` meldet `Status: inactive`. Ist `ufw` aktiv, braucht die Vorschau später eine Freigabe (`ufw allow 4001/tcp`): Der Caddy der Factory läuft im Netz des Servers, nicht hinter einem veröffentlichten Docker-Port. Die Factory braucht 4001 (Vorschau von außen), 5001 (Vorschau intern) und 2019 (Verwaltung ihres Caddy, nur lokal). Ist einer davon belegt, hier anhalten.

## 4. Factory installieren

```bash
git clone https://github.com/Logilabs-e-U/software-factory.git /opt/software-factory
```

```bash
cd /opt/software-factory && ./setup.sh
```

Was `setup.sh` am Server verändert:

- installiert per `apt` die Pakete `ca-certificates curl gnupg jq unzip git` und die GitHub CLI, falls sie fehlen
- installiert Bun nach `/root/.bun`
- legt `/etc/software-factory/` (Konfiguration und Zugangsdaten) und `/var/lib/software-factory/` (Arbeitsdaten) an
- lädt das Image `caddy:2-alpine` und baut das Job-Image `software-factory-job:latest` (einige Minuten, mehrere GB Platte)
- richtet den Dienst `software-factory` ein und die Befehle `factory-stats`, `factory-improve` und `factory-rollout`

Docker ist schon da und wird nicht neu installiert. Bestehende Container und Compose-Projekte fasst das Skript nicht an.

Am Ende listet es auf, was noch fehlt. Der Dienst startet erst, wenn nichts mehr fehlt.

## 5. Zugangsdaten hinterlegen

Zuerst der Claude-Token. Auf dem eigenen Rechner `claude setup-token` ausführen, dann auf dem Server (Token einfügen, **Enter**, dann **Strg+D**):

```bash
stty -echo; printf "Claude-Token einfügen, dann Enter und Strg+D: "; T=$(cat | tr -d '[:space:]'); stty echo; echo; printf 'CLAUDE_CODE_OAUTH_TOKEN=%s\n' "$T" > /etc/software-factory/secrets.env && chmod 600 /etc/software-factory/secrets.env && unset T && echo gespeichert
```

Danach der GitHub-Token aus Abschnitt 2. Dieser Befehl hängt an und überschreibt den Claude-Token nicht:

```bash
stty -echo; printf "GitHub-Token einfügen, dann Enter und Strg+D: "; T=$(cat | tr -d '[:space:]'); stty echo; echo; printf 'GH_TOKEN=%s\n' "$T" >> /etc/software-factory/secrets.env && unset T && cut -d= -f1 /etc/software-factory/secrets.env
```

Die Ausgabe zeigt nur die Namen: `CLAUDE_CODE_OAUTH_TOKEN` und `GH_TOKEN`.

`gh auth login` aus der Originalanleitung entfällt. Der Runner und alle Job-Container arbeiten nur mit diesem Token. Ein Login mit vollen Rechten liegt nicht auf dem Server.

## 6. Konfiguration

```bash
jq '.maxParallel = 1 | .containerMemory = "3g" | .preview.memory = "1500m" | .preview.max = 1 | .botLogin = "" | .allowedUsers = [] | .formerLogins = [] | .taskSource = "github" | .factoryRepo = "" | del(.project)' /etc/software-factory/config.json > /tmp/c && mv /tmp/c /etc/software-factory/config.json && chmod 600 /etc/software-factory/config.json
```

| Feld | Wert | Wirkung |
|---|---|---|
| `maxParallel` | `1` | ein Lauf gleichzeitig |
| `botLogin` | leer | Die Factory läuft unter dem Login, dem der Token gehört. Abschnitt 13 trägt hier später den Bot ein. |
| `allowedUsers` | leer | Weitere Personen, deren Kommentare als Antwort oder Änderungswunsch zählen. Der Login der Factory selbst zählt ohne Bot-Account immer. |
| `formerLogins` | leer | Frühere Logins der Factory. Füllt Abschnitt 13 von selbst, zusammen mit `formerLoginsUntil`. |
| `taskSource` | `github` | Aufgaben kommen aus GitHub Issues. Bisher die einzige Quelle. |
| `factoryRepo` | leer | Der Verbesserungs-Lauf bleibt aus, bis der Token auch das Factory-Repo erreicht. |
| `project` | entfernt | Kein Board. Der Status steht als Label am Issue. |

## 7. Repo anbinden

```bash
cd /opt/software-factory && ./scripts/add-repo.sh Logilabs-e-U/logilabs-office --ohne-board
```

Das Skript arbeitet mit dem Token aus `secrets.env`. Es legt die Labels `factory` und `factory:…` im Repo an und trägt das Repo in die Konfiguration ein. Meldet es „kein Zugriff“, ist das Repo im Token nicht ausgewählt.

## 8. Starten und prüfen

```bash
systemctl restart software-factory && journalctl -u software-factory -f --since "1 min ago"
```

Erwartet wird eine Zeile `runner:started` mit `"login":"DEIN-LOGIN"`. Mit **Strg+C** endet die Anzeige, der Dienst läuft weiter.

| Meldung | Ursache |
|---|---|
| `config:error … erwartet wird der Bot-Account` | Nur mit `botLogin`: Der Token in `secrets.env` gehört nicht dem Bot |
| `config:error … allowedUsers` | Nur mit `botLogin`: In `allowedUsers` steht kein Mensch |
| `tick:error` oder Absturz mit `gh api user: …`, keine Zeile `runner:started` | `GH_TOKEN` fehlt in `secrets.env`, ist abgelaufen oder ungültig. Prüfen mit `cut -d= -f1 /etc/software-factory/secrets.env` |
| `config:warning … GH_TOKEN fehlt` | Nur mit einem zusätzlichen `gh auth login` auf dem Server: Die Jobs laufen dann mit allen Rechten dieses Logins statt mit dem eingeschränkten Token |
| `repo:error` | Der Token erreicht das Repo nicht |

Erster Test ohne Risiko: im Repo ein Issue „Tippfehler in der README“ mit dem Label `factory` anlegen und den Verlauf am Issue beobachten.

## 9. Firewall

Heute ist keine Hostinger-Firewall aktiv. Die Vorschau auf Port 4001 ist damit ohne weiteres Zutun erreichbar, genauso wie die Container-Ports 32768 bis 32773 der anderen Dienste.

Eine Firewall ist sinnvoll, aber ein eigener Schritt mit eigener Freigabe, weil sie alle Dienste auf dem Server betrifft. Die Hostinger-Firewall verwirft alles, was nicht ausdrücklich erlaubt ist. Mindestens nötig wären: 22 (SSH), 80 und 443 (Traefik mit n8n und den anderen Diensten) und 4001 (Vorschau). Ob jemand die Ports 32768 bis 32773 direkt nutzt, muss vorher geklärt sein.

`ufw` ist dafür die schlechtere Wahl: Von Docker veröffentlichte Ports umgehen `ufw`. Das betrifft Traefik und die Ports 32768 bis 32773. Die Vorschau auf 4001 umgeht `ufw` dagegen nicht.

## 10. Vorschau

Der Link im Pull Request lautet `http://76.13.33.64:4001`, Anmeldung mit Nutzer `factory`, das Passwort steht in `/etc/software-factory/config.json`.

Ohne HTTPS wird dieses Passwort unverschlüsselt übertragen. Für ein internes Werkzeug ohne echte Daten in der Vorschau ist das zum Start vertretbar. Vor echten Daten gehört die Vorschau hinter Traefik auf eine Subdomain mit Zertifikat. Das ist noch nicht umgesetzt.

In Job-Containern und Vorschauen liegen nie Produktiv-Zugangsdaten. Der Job-Container bekommt genau zwei: den GitHub-Token und den Claude-Token.

## 11. Auswertung

```bash
factory-stats
```

zeigt Läufe, Laufzeit und Kosten-Gegenwert, aufgeteilt nach Repo und nach Auslöser. `factory-stats --ausloeser DEIN-LOGIN` zeigt nur Läufe einer Person, `factory-stats --repo logilabs-office` nur ein Repo. Der Auslöser ist bei einem neuen Lauf, wer das Issue angelegt hat, bei einer Antwort oder einem Änderungswunsch, wer kommentiert hat, und sonst `factory`.

Die Kosten sind der Gegenwert zum API-Preis. Mit dem Abo fällt dieser Betrag nicht an, die Läufe zählen aber gegen die Limits des Abos.

## 12. Wieder entfernen

```bash
systemctl disable --now software-factory && rm /etc/systemd/system/software-factory.service && systemctl daemon-reload
```

```bash
for L in software-factory=1 sf.preview=1 sf.improve=1; do docker ps -aq --filter "label=$L" | xargs -r docker rm -f; done; docker rm -f sf-caddy 2>/dev/null; docker volume rm sf-caddy-data 2>/dev/null
```

```bash
rm -rf /opt/software-factory /etc/software-factory /var/lib/software-factory /usr/local/bin/factory-stats /usr/local/bin/factory-improve /usr/local/bin/factory-rollout
```

Die anderen Dienste auf dem Server bleiben davon unberührt. Danach bei GitHub den Token widerrufen.

## 13. Später: auf einen Bot-Account umstellen

Sinnvoll, sobald eine zweite Person mitarbeitet oder `main` geschützt werden soll. Es bleibt bei einem Account anlegen und einem Befehl.

Bei GitHub:

1. Neuen Account anlegen, z. B. `logilabs-factory`, mit eigener Mail-Adresse und Zwei-Faktor-Anmeldung.
2. In die Organisation `Logilabs-e-U` als **Mitglied** einladen. Ein Fine-grained Token für Repos der Organisation setzt die Mitgliedschaft voraus.
3. Unter **Settings → Member privileges → Base permissions** der Organisation „No permission“ wählen. Sonst kann der Bot alle Repos der Organisation lesen. Die Einstellung gilt für alle Mitglieder: Vorher unter **People** prüfen, ob jemand Repos nur über diese Basisberechtigung sieht.
4. Dem Bot auf jedem Factory-Repo die Rolle **Write** geben (Repo → Settings → Collaborators and teams). Nicht Maintain, nicht Admin.
5. Als Bot einen Fine-grained Token erstellen, mit denselben Angaben wie in Abschnitt 2.
6. Verlangt die Organisation eine Freigabe, den Token mit dem eigenen Account freigeben: **Organization settings → Personal access tokens → Pending requests**.

Auf dem Server, sobald kein Lauf mehr arbeitet (`docker ps --filter label=software-factory=1` ist leer):

```bash
cd /opt/software-factory && ./scripts/use-bot-account.sh logilabs-factory
```

Das Skript fragt den Token ab und prüft, ob er dem Bot gehört und in jedes angebundene Repo schreiben darf. Erst dann trägt es ihn ein, setzt `botLogin`, nimmt den bisherigen Login in `allowedUsers` und `formerLogins` auf, hält den Zeitpunkt in `formerLoginsUntil` fest und startet den Runner neu. Schlägt eine Prüfung fehl oder arbeitet noch ein Lauf, ändert es nichts.

Ist der alte Token schon abgelaufen, kann das Skript den bisherigen Login nicht selbst lesen. Dann steht er als zweites Argument dabei: `./scripts/use-bot-account.sh logilabs-factory DEIN-LOGIN`.

Was sich danach ändert:

- Kommentare des Bots zählen nicht mehr als Antwort, und Issues, die der Bot selbst anlegt, startet die Factory nicht.
- Daniels Kommentare zählen weiter, weil sein Login in `allowedUsers` steht.
- Offene Aufgaben laufen weiter. Die Factory erkennt ihre früheren Kommentare unter Daniels Login über `formerLogins`. Das gilt nur für Kommentare bis zum Zeitpunkt `formerLoginsUntil`: Was Daniel danach schreibt, ist immer ein Kommentar eines Menschen.
- Der alte Token wird nicht mehr gebraucht: nach dem ersten erfolgreichen Lauf bei GitHub widerrufen und die Sicherung `secrets.env.vor-bot` löschen.

Was `botLogin` nicht verhindert: Der Agent im Job-Container hat den Token des Bots und darf damit Labels setzen. Er könnte ein Issue aus „Rückfrage“ selbst auf „Freigegeben“ stellen und weiterarbeiten. Das kostet Laufzeit, mehr nicht, sobald `main` geschützt ist.

## 14. Später: `main` schützen

Braucht den Plan GitHub Team (bei privaten Repos) und den Bot-Account aus Abschnitt 13. Für jedes Factory-Repo, mit Daniels eigenem Login:

```bash
gh api -X PUT repos/Logilabs-e-U/logilabs-office/branches/main/protection --input - <<'JSON'
{
  "required_status_checks": null,
  "enforce_admins": false,
  "required_pull_request_reviews": {
    "required_approving_review_count": 1,
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": true,
    "require_last_push_approval": true
  },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
```

Dazu gehört im Repo die Datei `.github/CODEOWNERS` mit einer Zeile:

```
* @DEIN-LOGIN
```

Damit gilt: Auf `main` kommt nur noch etwas per Pull Request, und es zählt nur Daniels Freigabe. Der Bot kann weder seinen eigenen noch einen fremden Pull Request wirksam freigeben, also auch nicht mergen. Schiebt er nach Daniels Freigabe noch einen Commit nach, verfällt die Freigabe. Ohne die Datei `CODEOWNERS` wirkt `require_code_owner_reviews` nicht.

Ohne Bot-Account hilft der Branch-Schutz nicht: Pull Requests der Factory stammen dann von Daniels eigenem Account, und den eigenen Pull Request kann niemand freigeben.

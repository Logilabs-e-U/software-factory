# Installation auf dem Logilabs-VPS

Diese Anleitung ergänzt [hostinger-vps-setup.md](hostinger-vps-setup.md). Die Originalanleitung geht von einem leeren Server aus. Auf dem Logilabs-VPS laufen schon andere Dienste, und die Factory arbeitet hier mit einem eigenen Bot-Account. Wo sich beide Anleitungen widersprechen, gilt diese.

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

Macht Daniel im Browser, bevor auf dem Server etwas passiert.

### Bot-Account

1. Neuen GitHub-Account anlegen, z. B. `logilabs-factory`, mit eigener Mail-Adresse und Zwei-Faktor-Anmeldung.
2. In die Organisation `Logilabs-e-U` als **Mitglied** einladen. Ein Fine-grained Token für Repos der Organisation setzt die Mitgliedschaft voraus.
3. In der Organisation unter **Settings → Member privileges → Base permissions** „No permission“ wählen. Sonst kann der Bot alle Repos der Organisation lesen. Die Einstellung gilt für alle Mitglieder: Vorher unter **People** prüfen, ob jemand Repos nur über diese Basisberechtigung sieht, und diese Personen einzeln oder per Team eintragen.
4. Dem Bot auf jedem Factory-Repo die Rolle **Write** geben (Repo → Settings → Collaborators and teams). Nicht Maintain, nicht Admin.

### Token des Bots

Als Bot anmelden, dann **Settings → Developer settings → Fine-grained tokens → Generate new token**:

- Resource owner: `Logilabs-e-U`
- Repository access: **Only select repositories**, nur die Factory-Repos (zum Start `logilabs-office`)
- Repository permissions: **Contents** Read and write, **Issues** Read and write, **Pull requests** Read and write, **Metadata** Read-only
- Alles andere bleibt auf „No access“. Insbesondere **Workflows** und **Administration**: Der Bot soll weder die CI noch den Branch-Schutz ändern können.
- Ablaufdatum setzen und im Kalender vormerken. Läuft der Token ab, schlagen alle Läufe fehl.

Verlangt die Organisation eine Freigabe für Fine-grained Tokens, bestätigt Daniel sie unter **Organization settings → Personal access tokens → Pending requests**.

### Branch-Schutz auf `main`

Für jedes Factory-Repo, mit Daniels eigenem Login (braucht Admin-Rechte auf dem Repo):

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

Dazu gehört im Repo die Datei `.github/CODEOWNERS` mit einer Zeile (`DANIELS-LOGIN` ersetzen):

```
* @DANIELS-LOGIN
```

Damit gilt: Auf `main` kommt nur noch etwas per Pull Request, und es zählt nur Daniels Freigabe. Der Bot kann weder seinen eigenen noch einen fremden Pull Request wirksam freigeben, also auch nicht mergen. Schiebt er nach Daniels Freigabe noch einen Commit nach, verfällt die Freigabe. Ohne die Datei `CODEOWNERS` wirkt `require_code_owner_reviews` nicht. Dann könnte der Bot fremde Pull Requests freigeben, etwa von Dependabot.

Bei privaten Repos gibt es den Branch-Schutz erst ab dem Plan GitHub Team. Lehnt GitHub den Befehl mit einem Hinweis auf den Plan ab, ist das der Grund. Dann entweder die Organisation hochstufen oder das Repo öffentlich machen. Ohne Branch-Schutz steht „nie mergen“ nur in der Anweisung des Agents.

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

Danach der Token des Bots. Dieser Befehl hängt an und überschreibt den Claude-Token nicht:

```bash
stty -echo; printf "Bot-Token einfügen, dann Enter und Strg+D: "; T=$(cat | tr -d '[:space:]'); stty echo; echo; printf 'GH_TOKEN=%s\n' "$T" >> /etc/software-factory/secrets.env && unset T && cut -d= -f1 /etc/software-factory/secrets.env
```

Die Ausgabe zeigt nur die Namen: `CLAUDE_CODE_OAUTH_TOKEN` und `GH_TOKEN`.

`gh auth login` aus der Originalanleitung entfällt. Der Runner und alle Job-Container arbeiten mit dem Bot-Token. Daniels eigener GitHub-Zugang liegt nicht auf dem Server.

## 6. Konfiguration

`DANIELS-LOGIN` durch Daniels GitHub-Login ersetzen:

```bash
jq '.maxParallel = 1 | .containerMemory = "3g" | .preview.memory = "1500m" | .preview.max = 1 | .botLogin = "logilabs-factory" | .allowedUsers = ["DANIELS-LOGIN"] | .taskSource = "github" | .factoryRepo = "" | del(.project)' /etc/software-factory/config.json > /tmp/c && mv /tmp/c /etc/software-factory/config.json && chmod 600 /etc/software-factory/config.json
```

| Feld | Wert | Wirkung |
|---|---|---|
| `maxParallel` | `1` | ein Lauf gleichzeitig |
| `botLogin` | `logilabs-factory` | Der Runner arbeitet nur, wenn er bei GitHub unter diesem Login angemeldet ist. Kommentare des Bots zählen nicht als Antwort, und Issues, die der Bot selbst anlegt, startet die Factory nicht. |
| `allowedUsers` | Daniels Login | Nur Kommentare dieser Personen zählen als Antwort oder Änderungswunsch. Mit Bot-Account ist mindestens ein Eintrag Pflicht. |
| `taskSource` | `github` | Aufgaben kommen aus GitHub Issues. Bisher die einzige Quelle. |
| `factoryRepo` | leer | Der Verbesserungs-Lauf bleibt aus, bis der Bot-Token auch das Factory-Repo erreicht. |
| `project` | entfernt | Kein Board. Der Status steht als Label am Issue. |

Was `botLogin` nicht verhindert: Der Agent im Job-Container hat den Bot-Token und darf damit Labels setzen. Er könnte ein Issue aus „Rückfrage“ selbst auf „Freigegeben“ stellen und weiterarbeiten. Das kostet Laufzeit, mehr nicht: Auf `main` kommt er wegen des Branch-Schutzes nicht, und der Token reicht nur für die Factory-Repos. Die harten Grenzen sind also der Branch-Schutz und der Zuschnitt des Tokens, nicht die Labels.

## 7. Repo anbinden

```bash
cd /opt/software-factory && ./scripts/add-repo.sh Logilabs-e-U/logilabs-office --ohne-board
```

Das Skript arbeitet mit dem Bot-Token aus `secrets.env`. Es legt die Labels `factory` und `factory:…` im Repo an und trägt das Repo in die Konfiguration ein. Meldet es „kein Zugriff“, fehlt dem Token das Repo oder dem Bot die Rolle Write.

## 8. Starten und prüfen

```bash
systemctl restart software-factory && journalctl -u software-factory -f --since "1 min ago"
```

Erwartet wird eine Zeile `runner:started` mit `"login":"logilabs-factory"`. Mit **Strg+C** endet die Anzeige, der Dienst läuft weiter.

| Meldung | Ursache |
|---|---|
| `config:error … erwartet wird der Bot-Account` | Der Token in `secrets.env` gehört nicht dem Bot |
| `config:error … allowedUsers` | In `allowedUsers` steht kein Mensch |
| `tick:error` oder Absturz mit `gh api user: …`, keine Zeile `runner:started` | `GH_TOKEN` fehlt in `secrets.env`, ist abgelaufen oder ungültig. Prüfen mit `cut -d= -f1 /etc/software-factory/secrets.env` |
| `config:warning … GH_TOKEN fehlt` | Nur mit einem zusätzlichen `gh auth login` auf dem Server: Die Jobs laufen dann mit diesem persönlichen Login statt mit dem Bot-Token |
| `repo:error` | Der Token erreicht das Repo nicht |

Erster Test ohne Risiko: im Repo ein Issue „Tippfehler in der README“ mit dem Label `factory` anlegen und den Verlauf am Issue beobachten.

Den Account der Factory nur wechseln, wenn keine Issues in Bearbeitung sind. Die Factory erkennt ihre eigenen Kommentare am Login. Nach einem Wechsel hält sie die alten für Kommentare eines Menschen und startet offene Issues unter Umständen neu.

## 9. Firewall

Heute ist keine Hostinger-Firewall aktiv. Die Vorschau auf Port 4001 ist damit ohne weiteres Zutun erreichbar, genauso wie die Container-Ports 32768 bis 32773 der anderen Dienste.

Eine Firewall ist sinnvoll, aber ein eigener Schritt mit eigener Freigabe, weil sie alle Dienste auf dem Server betrifft. Die Hostinger-Firewall verwirft alles, was nicht ausdrücklich erlaubt ist. Mindestens nötig wären: 22 (SSH), 80 und 443 (Traefik mit n8n und den anderen Diensten) und 4001 (Vorschau). Ob jemand die Ports 32768 bis 32773 direkt nutzt, muss vorher geklärt sein.

`ufw` ist dafür die schlechtere Wahl: Von Docker veröffentlichte Ports umgehen `ufw`. Das betrifft Traefik und die Ports 32768 bis 32773. Die Vorschau auf 4001 umgeht `ufw` dagegen nicht.

## 10. Vorschau

Der Link im Pull Request lautet `http://76.13.33.64:4001`, Anmeldung mit Nutzer `factory`, das Passwort steht in `/etc/software-factory/config.json`.

Ohne HTTPS wird dieses Passwort unverschlüsselt übertragen. Für ein internes Werkzeug ohne echte Daten in der Vorschau ist das zum Start vertretbar. Vor echten Daten gehört die Vorschau hinter Traefik auf eine Subdomain mit Zertifikat. Das ist noch nicht umgesetzt.

In Job-Containern und Vorschauen liegen nie Produktiv-Zugangsdaten. Der Job-Container bekommt genau zwei: den Bot-Token und den Claude-Token.

## 11. Auswertung

```bash
factory-stats
```

zeigt Läufe, Laufzeit und Kosten-Gegenwert, aufgeteilt nach Repo und nach Auslöser. `factory-stats --ausloeser DANIELS-LOGIN` zeigt nur Läufe einer Person, `factory-stats --repo logilabs-office` nur ein Repo. Der Auslöser ist bei einem neuen Lauf, wer das Issue angelegt hat, bei einer Antwort oder einem Änderungswunsch, wer kommentiert hat, und sonst `factory`.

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

Die anderen Dienste auf dem Server bleiben davon unberührt. Danach bei GitHub den Token des Bots widerrufen.

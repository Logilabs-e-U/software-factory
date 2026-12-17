# Stack

> Wird mit `/factory:init` festgelegt. Die Software Factory liest diese Datei vor jeder Architektur-, Build- und QA-Phase und hält sich daran.

- **Sprache / Laufzeit:** _z. B. TypeScript / Node 24_
- **Framework:** _z. B. Next.js (App Router)_
- **Oberfläche:** _z. B. Tailwind CSS + shadcn/ui_
- **Datenhaltung:** _z. B. Supabase (Postgres) oder localStorage_
- **Login:** _z. B. Supabase Auth oder keins_
- **Tests:** _z. B. Vitest + Playwright_
- **Paketmanager:** _z. B. npm_
- **Hosting:** _z. B. Hostinger VPS_
- **Stack-Packs:** _Factory-Hinweise für diesen Stack, z. B. `nextjs`, `supabase` (siehe Factory-Repo `workflows/starter-kit/stacks/`)_

## Testmodus
> Nur nötig, wenn das Produkt fremde Dienste braucht (Datenbank-Server, Login-Anbieter, KI-API, Dateiablage, Mail, Bezahlung). Sonst diesen Abschnitt löschen.

Die Factory hat in ihren Läufen keinen Datenbank-Server, kein Docker und keine Zugänge deines Produkts. Der Job-Container enthält aber die Zugänge der Factory selbst (`GH_TOKEN`, dazu `CLAUDE_CODE_OAUTH_TOKEN` oder `ANTHROPIC_API_KEY`). Nutzt dein Produkt eine gleichnamige Variable, entfernt der `dev`-Befehl sie mit `env -u <NAME>`. Mit `APP_MODE=test` läuft die App deshalb vollständig ohne fremde Dienste. `dev` und `preview` in `.factory/setup.json` setzen diese Variable.

| Dienst | Produktivbetrieb | Testmodus |
|--------|------------------|-----------|
| _z. B. Datenbank_ | _Postgres über `DATABASE_URL`_ | _PGlite, Daten unter `.data/`_ |
| _z. B. Login_ | _Google_ | _Ersatz-Anmeldung mit E-Mail-Feld, dieselbe Regel entscheidet_ |

Regeln:
- Jeder fremde Dienst steckt hinter einer Schnittstelle mit einer echten und einer Test-Umsetzung. Automatische Tests rufen nie einen fremden Dienst auf.
- Im Testmodus zeigt jede Seite den Streifen „Testmodus“.
- Die Seite `/testmodus` gibt es nur im Testmodus (sonst 404). Sie bietet, was eine Abnahme im Browser sonst nicht erreicht: alle Daten zurücksetzen, Ausfälle einschalten, Ergebnisse der Ersatz-Dienste ansehen.
- Wartezeiten und Wiederholungen sind im Testmodus kurz (Sekunden).
- Der Testmodus darf im Produktivbetrieb nie aktiv sein: Ist `APP_MODE=test` zusammen mit einer Variable des Produktivbetriebs gesetzt, bricht die App beim Start ab. Ohne `APP_MODE=test` bricht sie ab, wenn ein nötiges Geheimnis fehlt. Der Build läuft ohne jede Umgebungsvariable durch.
- Die Vorschau der Factory läuft mit dem `preview`-Befehl hinter einem Proxy und bekommt keine Umgebungsvariablen außer `PORT`.

## Konventionen
_Ordnerstruktur, Namensregeln, Besonderheiten. Was die Factory wissen muss, um sich in den Code einzufügen._

## Befehle
_Stehen in `.factory/setup.json` (install, dev, preview, checks)._

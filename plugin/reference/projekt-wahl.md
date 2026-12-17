# Projekt bestimmen

Jeder Befehl dieses Plugins arbeitet an genau einem Factory-Projekt (ein GitHub-Repo mit `.factory/setup.json`). So findest du es. Gehe die Schritte in dieser Reihenfolge, der erste Treffer gilt.

## 1. Der Nutzer hat ein Projekt genannt
Nur das erste Wort der Argumente kann ein Projekt sein. Ein Wort der Form `PROJ-<zahl>` ist nie ein Projekt.

Das Wort ist ein Projekt, wenn es ohne Beachtung von Groß- und Kleinschreibung eines davon ist:
- ein voller Name `besitzer/repo` (nur Buchstaben, Ziffern, `.`, `_`, `-` um genau einen Schrägstrich), und das Repo ist ein Factory-Projekt (Abschnitt „Projektliste“)
- der genaue Repo-Name eines Projekts der Liste, z. B. `logilabs-office`
- ein ganzer, durch Bindestrich getrennter Teil eines Repo-Namens, z. B. `office` für `logilabs-office`. Teile, die in jedem Projekt vorkommen (`logilabs`), zählen nicht. Wortanfänge und andere Bruchstücke zählen nicht.

Dann gilt:
- Passt genau ein Projekt: nehmen. Das Wort gehört nicht zum restlichen Text.
- Passt keines: Das Wort ist kein Projekt und bleibt Teil des Textes. Weiter mit Schritt 2.
- Passen mehrere: Schritt 3, nur diese Treffer zur Wahl stellen.

Steht die Session selbst in einem Factory-Projekt (Schritt 2) und ist das erste Wort ein gewöhnliches Wort des Satzes, die Liste gar nicht erst holen und Schritt 2 nehmen. Trifft das Wort ein **anderes** Projekt als das der Session und folgt freier Text (Fehlerbeschreibung, Feature-Name), vorher nachfragen, welches Projekt gemeint ist.

## 2. Die Session steht in einem Factory-Projekt
Liegt im Arbeitsverzeichnis `.factory/setup.json`, ist das Projekt das Repo von `git remote get-url origin`. Sonst Schritt 3.

## 3. Nachfragen
Projektliste holen und den Nutzer wählen lassen, mit dem Fragewerkzeug (AskUserQuestion), wenn es eines gibt, sonst als nummerierte Liste. Nie raten.

Nenne dem Nutzer immer in einem Satz, an welchem Projekt du arbeitest, bevor du etwas anlegst oder änderst.

## Projektliste
Die Organisation steht in `factory.json` unter `organisation`. Die Datei liegt im Plugin-Ordner, einen Ordner über dieser Datei. Der Befehl, der dich hierher geschickt hat, nennt ihren vollen Pfad.

```bash
gh api "orgs/<organisation>/repos?per_page=100&sort=pushed" --jq '.[] | select(.archived|not) | .full_name'
```

Ein Repo ist ein Factory-Projekt, wenn dieser Aufruf gelingt:

```bash
gh api "repos/<besitzer>/<repo>/contents/.factory/setup.json" --jq .path
```

Die Vorlage selbst (`vorlage` in `factory.json`) und das Repo der Factory zählen nicht als Projekt.

**Angebunden** ist ein Projekt erst, wenn zusätzlich dieser Aufruf gelingt (das Label legt `scripts/add-repo.sh` auf dem Server an):

```bash
gh api "repos/<besitzer>/<repo>/labels/factory:new" --jq .name
```

Sonst ist es aufgesetzt, aber die Factory fragt es noch nicht ab. Dann dem Nutzer sagen, was fehlt (das Repo im Token der Factory freigeben, danach auf dem Server `cd /opt/software-factory && ./scripts/add-repo.sh <besitzer>/<repo>`), und vor dem Anlegen einer Aufgabe fragen, ob sie trotzdem angelegt werden soll. In dem Fall nicht behaupten, die Factory übernehme sie gleich.

**Cloud-Session von Claude Code:** Dort erreicht `gh api` nur Repos, die an der Session hängen, und die Liste der Organisation kann verweigert werden. Dann das Werkzeug `list_repos` nehmen (Filter: Name der Organisation). Hängt das gewählte Repo nicht an der Session, mit `add_repo` anhängen (der Nutzer bestätigt das) und erst danach weitermachen. `gh issue …`, `gh pr …` und `gh repo view` sind dort gesperrt, nur `gh api` geht.

## Dateien des Projekts lesen und schreiben
- **Nur lesen** (Spec prüfen, Stand abfragen): über `gh api repos/<repo>/contents/<pfad>?ref=<standard-branch>`. Kein Klon nötig.
- **Schreiben** (Spec anlegen, Projekt aufsetzen): Es braucht eine Arbeitskopie. Steht die Session nicht im Projekt, das Repo neben das Arbeitsverzeichnis klonen (`gh repo clone <repo>`, in der Cloud-Session nach `add_repo` den dort genannten Befehl) und dort arbeiten. Sag dem Nutzer, wo die Kopie liegt.

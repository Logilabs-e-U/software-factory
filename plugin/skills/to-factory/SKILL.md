---
name: to-factory
description: Übergibt eine abgenommene Feature-Spec an die Software Factory, indem ein GitHub-Issue mit dem Label factory angelegt wird, das auf die Spec zeigt. Nach /factory:write-spec, sobald die Spec auf GitHub liegt.
argument-hint: "[projekt] PROJ-X"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/bin/stand.sh:*)
user-invocable: true
disable-model-invocation: true
---

# An die Software Factory übergeben

Argumente: $ARGUMENTS

Übergibt eine fertige, vom Menschen abgenommene Spec an die Software Factory.

## Projekt bestimmen
Projekte der Factory (beim Aufruf geholt; Spalten: Repo, angebunden, offene Aufgaben):
```
!`${CLAUDE_PLUGIN_ROOT}/bin/projekte.sh`
```
Der erste Treffer gilt:
1. Das **erste Wort** der Argumente ist ein Projekt, wenn es (Groß- und Kleinschreibung egal) der volle Name `besitzer/repo`, der genaue Repo-Name oder ein ganzer Namensteil zwischen Bindestrichen ist, der nicht in jedem Projekt vorkommt (`office` für `logilabs-office`). `PROJ-<zahl>` ist nie ein Projekt. Passt es auf genau ein Projekt, gehört das Wort nicht zum restlichen Text. Passt es auf keines, bleibt es Teil des Textes. Passt es auf mehrere: fragen.
2. Steht oben `PROJEKT-DER-SESSION`, gilt dieses. Nennt das erste Wort ein **anderes** Projekt und folgt freier Text, vorher fragen, welches gemeint ist.
3. Sonst den Nutzer wählen lassen. Nie raten.

Sag in einem Satz, an welchem Projekt du arbeitest, bevor du etwas anlegst. Ist es nicht angebunden (`nein`), sag was fehlt (Repo im Token der Factory freigeben, dann auf dem Server `cd /opt/software-factory && ./scripts/add-repo.sh <repo>`) und frag, ob du trotzdem weitermachen sollst. Sonderfälle (Cloud-Session, `nicht-lesbar`, fehlende Liste): `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md`.

Das Wort der Form `PROJ-<zahl>` ist das Feature. Fehlt es, zeig `features/INDEX.md` des Projekts und frag, welches Feature gemeint ist.

## Schritte
1. **Spec auf GitHub finden.** Die Factory liest sie vom Standard-Branch, nicht von einem Rechner.
   - Standard-Branch: `gh api repos/<repo> --jq .default_branch`
   - Ordner: `gh api "repos/<repo>/contents/features?ref=<standard-branch>" --jq '.[] | select(.type=="dir") | .name'` → der Ordner, der mit `<PROJ-X>-` beginnt.
   - Spec: `gh api "repos/<repo>/contents/features/<ordner>/spec.md?ref=<standard-branch>" --jq .content | base64 -d`
   - Gibt es Ordner oder Datei dort nicht: Steht die Session im Projekt und liegt die Spec lokal, sag dem Nutzer, dass sie noch nicht auf dem Standard-Branch ist, und frag, ob du committen und pushen sollst. Nicht ungefragt pushen. Gibt es sie nirgends: abbrechen mit „Für <PROJ-X> gibt es noch keine Spec. Erst `/factory:write-spec`.“
   - Steht die Session im Projekt, zusätzlich prüfen, dass die lokale Fassung dieselbe ist: `git fetch origin && git diff --quiet origin/<standard-branch> -- features/<ordner>/spec.md`. Weicht sie ab, den Nutzer fragen, welche Fassung gilt.

2. **Offene Fragen prüfen.** Enthält die Spec einen Abschnitt mit offenen Fragen, die den Bau aufhalten, zeig sie und frag, ob trotzdem übergeben werden soll. Die Factory stellt sonst dieselben Fragen im Issue.

3. **Doppelte Übergabe vermeiden:** `gh api "repos/<repo>/issues?labels=factory&state=open&per_page=100" --jq '.[] | select(.pull_request|not) | "\(.number) \(.title)"'`. Beginnt ein Titel mit `<PROJ-X>:`, dessen Link zeigen und abbrechen.

4. **Issue anlegen:**
   - Titel: `<PROJ-X>: <Feature-Name aus der Spec>`
   - Text in eine Datei schreiben:
     ```
     Spec: features/<ordner>/spec.md

     <ein Satz, worum es geht, aus den User Stories>

     **Akzeptanzkriterien (Kurzfassung):**
     - AK-1: …
     - AK-2: …

     _Die Spec ist der Vertrag. Die Factory baut danach und meldet sich hier bei Fragen._
     ```
   - `gh api repos/<repo>/issues -f title="…" -F body=@<datei> -f 'labels[]=factory'`
   - `features/INDEX.md` hier **nicht** ändern. Den Status pflegt ab jetzt die Factory in ihrem Branch.

5. **Rückmeldung an den Nutzer:** Projekt, Issue-Link und der Hinweis, dass die Factory es innerhalb einer Minute übernimmt. Stand später mit `/factory:status <projekt>` oder auf dem Board.

---
name: concept
description: Erarbeitet das Konzept eines Projekts oder Features im Gespräch mit sichtbaren Vorschauen, Varianten im Vergleich, klickbarem Prototyp und Ablaufdiagrammen, und hält die Entscheidungen mit Bildern unter docs/concept fest. Vor /factory:write-spec.
argument-hint: "[projekt] [PROJ-X oder worum es geht]"
allowed-tools: Bash(${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh:*), Bash(${CLAUDE_PLUGIN_ROOT}/scripts/bild.sh:*), Read(/${CLAUDE_PLUGIN_ROOT}/**)
user-invocable: true
disable-model-invocation: true
---

# Konzept erarbeiten

Argumente: $ARGUMENTS

Ergebnis ist `docs/concept/` im Projekt: Entscheidungen, Diagramme, klickbare Entwürfe und Bilder. Die Specs verweisen darauf, die Factory baut danach. Hier entsteht kein Produktcode.

## Projekt bestimmen
Projekte der Factory (beim Aufruf geholt; Spalten: Repo, angebunden, offene Aufgaben):
```
!`${CLAUDE_PLUGIN_ROOT}/scripts/projekte.sh`
```
Der erste Treffer gilt:
1. Das **erste Wort** der Argumente ist ein Projekt, wenn es (Groß- und Kleinschreibung egal) der volle Name `besitzer/repo`, der genaue Repo-Name oder ein ganzer Namensteil zwischen Bindestrichen ist, der nicht in jedem Projekt vorkommt (`office` für `logilabs-office`). `PROJ-<zahl>` ist nie ein Projekt. Passt es auf genau ein Projekt, gehört das Wort nicht zum restlichen Text. Passt es auf keines, bleibt es Teil des Textes. Passt es auf mehrere: fragen.
2. Steht oben `PROJEKT-DER-SESSION`, gilt dieses. Nennt das erste Wort ein **anderes** Projekt und folgt freier Text, vorher fragen, welches gemeint ist.
3. Sonst den Nutzer wählen lassen. Nie raten.

Sag in einem Satz, an welchem Projekt du arbeitest, bevor du etwas anlegst. Ist es nicht angebunden (`nein`), sag was fehlt (Repo im Token der Factory freigeben, dann auf dem Server `cd /opt/software-factory && ./scripts/add-repo.sh <repo>`) und frag, ob du trotzdem weitermachen sollst. Sonderfälle (Cloud-Session, `nicht-lesbar`, fehlende Liste): `${CLAUDE_PLUGIN_ROOT}/reference/projekt-wahl.md`.

Der Rest der Argumente sagt, worum es geht:
- `PROJ-<zahl>` oder die Beschreibung eines Features: Konzept für dieses Feature.
- Nichts: Konzept für das ganze Projekt. Gibt es dort schon gebaute Features, frag, um welchen Bereich es geht.

Gibt es das Projekt noch nicht, ist `/factory:init` der richtige Befehl. Er legt es an und führt das Konzept als Teil davon durch.

Du brauchst eine Arbeitskopie des Projekts (siehe Referenz oben). Hol vorher den neuesten Stand des Standard-Branches.

## Vorgehen
Lies `${CLAUDE_PLUGIN_ROOT}/reference/konzept.md` vollständig und arbeite danach. Das BILD-SKRIPT ist:
`${CLAUDE_PLUGIN_ROOT}/scripts/bild.sh <entwurf.html[#zustand]> <ziel.png> [breite]`

Bei einem Projekt mit gebauten Features gilt zuerst, was es gibt: Sieh dir die vorhandenen Seiten im Code an und bau neue Entwürfe in deren Gestaltung. Eine neue Gestaltung für das ganze Projekt nur, wenn der Nutzer sie ausdrücklich will.

## Übergabe
Nenn am Ende die Entscheidungen, die Bilder und den nächsten Schritt:
- Feature steht in `features/INDEX.md` und hat keine Spec: `/factory:write-spec <projekt> PROJ-X`. Die Spec übernimmt die Entscheidungen, es wird nicht noch einmal gefragt.
- Feature hat schon eine Spec: dieselbe Zeile, zum Überarbeiten.

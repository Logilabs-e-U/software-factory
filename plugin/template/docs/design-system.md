# Design-System

Startwert von Logilabs für interne Werkzeuge. `/factory:init` übernimmt ihn, wenn nichts anderes gewünscht ist. Stil: ruhig, sachlich, dicht genug für Listen mit vielen Zeilen.

## Farben
| Rolle | Hex |
|-------|-----|
| Primär (Aktionen, Links) | `#1D4ED8` |
| Hintergrund | `#FFFFFF` |
| Fläche (Karten, Tabellenkopf) | `#F4F4F5` |
| Rahmen | `#E4E4E7` |
| Text | `#18181B` |
| Text gedämpft | `#52525B` |
| Erfolg | `#15803D` |
| Warnung | `#B45309` |
| Fehler | `#B91C1C` |

Nur ein helles Design, kein Dunkelmodus in V1.

## Typografie
- Schrift: Geist Sans, Zahlen in Tabellen mit `tabular-nums`.
- Größen: Fließtext 14 px, Tabellen 14 px, Seitentitel 24 px halbfett, Abschnittstitel 16 px halbfett.

## Komponenten
- UI-Bibliothek: shadcn/ui, Standardradius, keine Schatten außer bei Dialogen.
- Abstände im 4-px-Raster, Seitenrand 24 px, maximale Inhaltsbreite 1200 px.
- Status immer als Badge mit Text, nie nur als Farbe.
- Beträge rechtsbündig, Format `1.234,56` mit Währung dahinter.
- Datum als `TT.MM.JJJJ`.
- Fehlermeldungen sagen, was passiert ist und was der Nutzer tun kann.
- Gibt es einen Testmodus (siehe `docs/stack.md`), zeigt jede Seite dort oben einen deutlichen Streifen „Testmodus“.

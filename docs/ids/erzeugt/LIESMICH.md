# IDS aus der Ontologie

`ivhb-pruefung-erzeugt.ids`: **11 Spezifikationen, 19 Anforderungen** (IDS 1.0), was ein IFC-Modell für die Prüfung enthalten muss.

## Inhalt
| Nr. | Spezifikation |
|---|---|
| 01 | Georeferenz (Kartenumrechnung) |
| 02 | Koordinatensystem LV95 |
| 03 | Gebäude |
| 04 | Geschosse |
| 05 | Räume im Geschoss |
| 06 | Nutzungsangabe je HNF-Raum |
| 07 | Aussenwände gekennzeichnet |
| 08 | Vorhangfassade als Aussenwand gekennzeichnet |
| 09 | Dachkonstruktion tragend gekennzeichnet |
| 10 | Fenster: Wand, Breite, Höhe |
| 11 | Bauteile im Geschoss |

Die alten Kennungen IVHB-01 bis IVHB-19 früherer Stände sind in `../ids-nummern.md` den neuen zugeordnet.

## Quelle und Erzeugen
- Quelle: `ontologie/werkzeug/erkennung.ttl`. Je Spezifikation gibt es ein `ivhba:IdsSpezifikation` als Sicht auf eine Erkennungsregel (`ivhba:regel`). Jede Anforderung zeigt auf eine `ivhba:Abbildung`, die auch der Prüfkern ausführt. Die Namen der Psets und Merkmale stehen in `ontologie/werkzeug/merkmale.ttl`, die erlaubten Nutzungen in `ontologie/zuerich.ttl`.
- Klassen: `ifc43:` aus der lokalen bSDD-Kopie (`ontologie/extern/bsdd-ifc43.ttl`). `ifc43:IfcSlabROOF` wird Entität `IFCSLAB` mit PredefinedType `ROOF`.
- Erzeuger: `pakete/baurecht/src/ids/ids.ts`. Kommandozeile aus `pakete/baurecht`:
  `node cli/ids.mjs --aus ../../docs/ids/erzeugt/ivhb-pruefung-erzeugt.ids [--datum JJJJ-MM-TT]`
- `test/ids` prüft bei jedem Lauf, dass die Datei gleich dem ist, was die Ontologie heute ergibt (bis auf das Datum). Gelesen und angewendet mit ifctester 0.8.4 (IfcOpenShell), Spezifikation 06 an einem Prüfmodell (10.12.2026).

## Hinweise
- Spezifikation 06 verlangt die Nutzung (Wohnen oder Gewerbe) an jedem Raum mit Flächenart HNF. Das Muster (`xs:pattern`) nimmt keine Rücksicht auf Gross- und Kleinschreibung, wie der Prüfkern.
- Die Form folgt ids-editor.com (Einrückung je Element), damit die Datei dort weiterbearbeitet werden kann.
- Lizenz: CC BY 4.0, Liane Keller, David Müller (Masterarbeit MSc VDC, FHNW, HS 2026). Ein `ids:author` fehlt: IDS 1.0 verlangt dafür eine E-Mail-Adresse, und die Arbeit nennt keine.

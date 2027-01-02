# IVHB-Check: Baurechtliche Vorprüfung von IFC-Modellen

IVHB-Check ist ein Prototyp für die automatische Vorprüfung von Gebäudemodellen nach dem Baurecht des Kantons Zürich. Er misst ein IFC-Modell, vergleicht die Masse mit den geltenden Grenzwerten und nennt zu jedem Urteil die Gesetzesstelle. Die Regeln stehen nicht im Programm, sondern in einer [offenen Ontologie](https://github.com/BIMAEC/ivhb).

**Webanwendung:** <https://ivhb-check.ch> (ohne Installation, mit zwei Demomodellen)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ivhb-check-ergebnis-dunkel.png">
  <img src="docs/assets/ivhb-check-ergebnis.png" alt="IVHB-Check nach der Prüfung eines Wohnhauses, rot der verletzte Grenzabstand">
</picture>

*Prüfergebnis eines Wohnhauses in Elgg. Gelände und Nachbargebäude: © swisstopo.*

> **Nicht amtlich.** Die Vorprüfung ersetzt weder die Baubewilligung noch die Beurteilung durch eine Fachperson. Massgebend ist immer der Rechtstext.

## Einstieg

| Anwendung | Voraussetzung | Dokumentation |
|---|---|---|
| **Prüfung im Browser** | aktueller Browser mit WebGPU | [Anleitung](docs/anleitung.md) |
| **Plug-in für Revit und Archicad** | Revit 2027 oder Archicad 29 | [Revit](https://github.com/BIMAEC/ivhb-check/releases/tag/revit-plugin-v1.0.0), [Archicad (Beta)](https://github.com/BIMAEC/ivhb-check/releases/tag/archicad-plugin-v0.9.6-beta) |
| **Kommandozeile** | Node.js ab Version 22 | [Prüfen mit der CLI](docs/anleitung.md#auf-der-kommandozeile-prüfen-cli) |
| **KI-Assistent** | Programm mit MCP, zum Beispiel Claude | [MCP-Server](docs/anleitung.md#mit-einem-ki-assistenten-prüfen-mcp) |
| **Weitere Gemeinden** | Bau- und Zonenordnung (BZO) | [Neue Zone](docs/neue-zone.md) |
| **Funktionsweise** | keine | [Technik](docs/technik.md) |
| **Weiterentwicklung** | git, Node.js, pnpm | [Entwickeln](docs/entwickeln.md) |
| **Entstehung** | keine | [Iterationen des Prototyps](iterationen/README.md) |

## Prüfumfang

| Bereich | Masse |
|---|---|
| Höhen und Geschosse | Gesamthöhe, Fassadenhöhe, Zahl der Geschosse, Dachaufbauten |
| Ausnützung | Ausnützungsziffer, Baumassenziffer, Gewerbeanteil |
| Abstände und Längen | Grenz-, Gebäude- und Strassenabstand, Baulinien, Gebäudelänge und -breite |
| Räume | lichte Höhe |

**Geltungsbereich:** nur Kanton Zürich, nur Gemeinden mit einer harmonisierten BZO nach IVHB.

**Durchgesehene Zonen:** Bassersdorf W2L 1.5, Dürnten W 2.9, Elgg W2A, Embrach W3, Neftenbach WG2/45, Richterswil W2/30. In anderen Zonen schlägt der Baurechtsassistent Atlas die Werte vor. Sie sind dann nicht durchgesehen.

Was die Prüfung nicht abdeckt, steht unter [Grenzen](docs/grenzen.md).

## Evaluation

Die Prüfung wurde an 44 gezielt anspruchsvollen Testfällen untersucht, zum Beispiel an einem Haus am Hang oder mit auskragendem Balkon. Das richtige Ergebnis wurde je Fall aus Modell und Vorschrift hergeleitet.

| Kriterium | Ergebnis |
|---|---|
| Urteil richtig | 42 von 44, davon 3 teilweise |
| Messwert richtig (Abweichung höchstens 0.10 m oder 0.01) | 37 von 44 |
| Verstösse erkannt | 21 von 21 |

Alle falschen Ergebnisse fallen auf die strengere Seite.

<details>
<summary><b>Testfälle nach Element, Ergebnis und Verbreitung</b></summary>

<table>
<tr><th>Element</th><th>Geprüfte Situation</th><th>Urteil</th><th>Messwert</th><th>Gemeinden (von 63)</th></tr>
<tr><td rowspan="6">Gebäudelänge</td><td>kreisförmiger Grundriss</td><td>richtig</td><td>richtig</td><td rowspan="3">53</td></tr>
<tr><td>L-Form</td><td>richtig</td><td>richtig</td></tr>
<tr><td>Haus mit Garage und Kleinbauten</td><td>richtig</td><td>richtig</td></tr>
<tr><td>drei Häuser, zwei davon zusammengebaut</td><td>richtig</td><td>richtig</td><td>32</td></tr>
<tr><td>grösseres Untergeschoss</td><td>richtig</td><td><b>falsch</b></td><td rowspan="2">53</td></tr>
<tr><td>zu langes Gebäude</td><td>richtig</td><td>richtig</td></tr>
<tr><td rowspan="9">Fassadenhöhe</td><td>Satteldach</td><td>richtig</td><td>richtig</td><td rowspan="9">54</td></tr>
<tr><td>gültige Attika</td><td>richtig</td><td>richtig</td></tr>
<tr><td>zu wenig zurückversetzte Attika</td><td>richtig</td><td>richtig</td></tr>
<tr><td>verschieden hohe Flügel</td><td>richtig</td><td>richtig</td></tr>
<tr><td>Haus am Hang</td><td>richtig</td><td><b>falsch</b></td></tr>
<tr><td>Pultdach</td><td>richtig</td><td>richtig</td></tr>
<tr><td>Walmdach</td><td>richtig</td><td><b>falsch</b></td></tr>
<tr><td>Zeltdach</td><td>richtig</td><td><b>falsch</b></td></tr>
<tr><td>Tonnendach</td><td><b>falsch</b></td><td>richtig</td></tr>
<tr><td rowspan="7">Grenzabstand</td><td>Hauptwohnseite und Baulinie vor einer Seite</td><td>richtig</td><td>richtig</td><td rowspan="2">49</td></tr>
<tr><td>Hauptwohnseite bei fast gleich langen Seiten</td><td><b>teilweise</b></td><td>richtig</td></tr>
<tr><td>zulässiger Erker</td><td>richtig</td><td>richtig</td><td rowspan="3">63</td></tr>
<tr><td>zu tiefer Balkon</td><td>richtig</td><td>richtig</td></tr>
<tr><td>zu breiter Vorsprung</td><td>richtig</td><td><b>falsch</b></td></tr>
<tr><td>Mehrlängenzuschlag bei einem Haus von 30 m</td><td>richtig</td><td>richtig</td><td>29</td></tr>
<tr><td>Haus über der Grenze</td><td><b>teilweise</b></td><td>richtig</td><td>63</td></tr>
<tr><td rowspan="5">Geschosse</td><td>Untergeschoss unter dem Terrain</td><td>richtig</td><td>richtig</td><td rowspan="5">40</td></tr>
<tr><td>herausragendes Untergeschoss</td><td>richtig</td><td>richtig</td></tr>
<tr><td>Untergeschoss am Hang</td><td>richtig</td><td>richtig</td></tr>
<tr><td>zu hoher Kniestock</td><td>richtig</td><td>richtig</td></tr>
<tr><td>gültige und ungültige Attika</td><td>richtig</td><td>richtig</td></tr>
<tr><td rowspan="3">Ausnützungsziffer</td><td>Normalfall</td><td>richtig</td><td>richtig</td><td rowspan="3">29</td></tr>
<tr><td>angerechnetes Untergeschoss</td><td>richtig</td><td>richtig</td></tr>
<tr><td>nicht angerechnetes Untergeschoss</td><td>richtig</td><td>richtig</td></tr>
<tr><td rowspan="2">Baumassenziffer</td><td>Höchst- und Mindestmass</td><td>richtig</td><td>richtig</td><td rowspan="2">20</td></tr>
<tr><td>Erker und offener Balkon</td><td>richtig</td><td>richtig</td></tr>
<tr><td rowspan="5">Abstände zu Linien</td><td>Verkehrsbaulinie eingehalten</td><td><b>teilweise</b></td><td>richtig</td><td rowspan="5">63<sup>1</sup></td></tr>
<tr><td>Verkehrsbaulinie überschritten</td><td>richtig</td><td>richtig</td></tr>
<tr><td>Waldabstandslinie eingehalten</td><td>richtig</td><td>richtig</td></tr>
<tr><td>Waldabstandslinie überschritten</td><td>richtig</td><td>richtig</td></tr>
<tr><td>Gewässerabstandslinie überschritten</td><td>richtig</td><td>richtig</td></tr>
<tr><td rowspan="5">Gebäudeabstand</td><td>Abstand zum Nachbargebäude</td><td>richtig</td><td>richtig</td><td rowspan="5">63</td></tr>
<tr><td>knapp am Mindestmass</td><td>richtig</td><td>richtig</td></tr>
<tr><td>Haus mit Tiefgarage</td><td><b>falsch</b></td><td><b>falsch</b></td></tr>
<tr><td>Kleinbaute</td><td>richtig</td><td><b>falsch</b></td></tr>
<tr><td>Ersatzbau</td><td>richtig</td><td>richtig</td></tr>
<tr><td rowspan="2">Lichte Höhe</td><td>zu tiefe Decke</td><td>richtig</td><td>richtig</td><td rowspan="2">63</td></tr>
<tr><td>Dachraum unter der Schräge</td><td>richtig</td><td>richtig</td></tr>
</table>

Die letzte Spalte zeigt, in wie vielen der 63 Zürcher Gemeinden mit einer harmonisierten BZO die geprüfte Regel vorkommt.

<sup>1</sup> sofern an der Parzelle eine solche Linie festgelegt ist

</details>

## Über das Projekt

IVHB-Check entstand in der Master-Thesis von Liane Keller und David Müller an der Fachhochschule Nordwestschweiz (FHNW), MSc Virtual Design and Construction, Herbstsemester 2026. Praxispartner ist Squaretech.

Der Viewer beruht auf [ifc-lite](https://github.com/LTplus-AG/ifc-lite). Der Code steht unter der Lizenz [MPL-2.0](LICENSE), die Ontologie unter CC BY 4.0 ([Lizenzen](docs/entwickeln.md#lizenzen)). Fragen und Fehler bitte als [Issue](https://github.com/BIMAEC/ivhb-check/issues) melden.

## Zitieren

> Keller, L., Müller, D., 2027. Skalierbare Vorprüfung digitaler Bauwerksmodelle – KI-gestützte Modellierungsunterstützung und
> Wissensgraphen im Schweizer Baubewilligungsverfahren. Master-Thesis, MSc Virtual Design and Construction, Fachhochschule
> Nordwestschweiz FHNW, Muttenz.

Wer nur die Ontologie verwendet, zitiert sie nach den Angaben in [BIMAEC/ivhb](https://github.com/BIMAEC/ivhb#zitierweise).

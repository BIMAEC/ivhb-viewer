/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.1 (David 11.12.2026): the names the viewer shows for the Prüfgrössen, in plain words instead of the ontology's local names.
 * Display only: verdicts, Prüfpaket and exports keyed by mass keep the local name. An unknown mass is shown as it is.
 */
const MASS_NAMEN: Record<string, string> = {
  anrechenbareGebaeudeflaeche: 'Anrechenbare Gebäudefläche (m²)',
  anrechenbareGruenflaeche: 'Anrechenbare Grünfläche (m²)',
  anrechenbareGrundstuecksflaeche: 'Anrechenbare Grundstücksfläche (m²)',
  attikaFassadenbuendig: 'Attika fassadenbündig (ja/nein)',
  attikageschossZahl: 'Attikageschosse (Anzahl)',
  ausnuetzungsziffer: 'Ausnützungsziffer',
  azGeschossflaeche: 'Anrechenbare Geschossfläche (AZ, m²)',
  azimut: 'Himmelsrichtung der Fassade (Grad)',
  baulinienAbstand: 'Abstand zur Verkehrsbaulinie (m)',
  baulinienUeberschreitung: 'Überschreitung Verkehrsbaulinie (m)',
  baulinieVorSeite: 'Baulinie vor Fassade (ja/nein)',
  gewaesserraumUeberschneidung: 'Fläche im Gewässerraum (m²)',
  baumassenziffer: 'Baumassenziffer',
  bauvolumenUeberTerrain: 'Bauvolumen über Terrain (m³)',
  dachaufbautenAnteil: 'Dachaufbauten Schrägdach (Anteil Fassadenlänge)',
  dachgeschossZahl: 'Dachgeschosse (Anzahl)',
  dachNeigung: 'Dachneigung (Grad)',
  dachUndAttikageschossZahl: 'Dach- und Attikageschosse (Anzahl)',
  fassadenHoehe: 'Fassadenhöhe (m)',
  fassadenLaenge: 'Fassadenlänge (m)',
  flachdachAufbautenAnteil: 'Dachaufbauten Flachdach (Anteil Fassadenlänge)',
  gebaeudeAbstand: 'Gebäudeabstand (m)',
  gebaeudeAbstandGebaeude: 'Gebäudeabstand zu Gebäuden (m)',
  gebaeudeAbstandKleinbaute: 'Gebäudeabstand zu Kleinbauten (m)',
  gebaeudeBreite: 'Gebäudebreite (m)',
  gebaeudeLaenge: 'Gebäudelänge (m)',
  gesamtHoehe: 'Gesamthöhe (m)',
  gesamtLaenge: 'Gesamtlänge zusammengebauter Gebäude (m)',
  geschossflaeche: 'Geschossfläche (m²)',
  geschossflaechenziffer: 'Geschossflächenziffer',
  gewaesserAbstand: 'Gewässerabstand (m)',
  gewaesserabstandslinienAbstand: 'Abstand zur Gewässerabstandslinie (m)',
  gewaesserabstandslinienUeberschreitung: 'Überschreitung Gewässerabstandslinie (m)',
  gewerbeanteil: 'Gewerbeanteil (Anteil)',
  gewerbeanteilGeschossflaeche: 'Gewerbeanteil Geschossfläche (Anteil)',
  gewerbeanteilZulaessig: 'Gewerbe an zulässiger Fläche (Anteil)',
  giebelseite: 'Giebelseite (ja/nein)',
  grenzAbstand: 'Grenzabstand (m)',
  grenzeAnStrasse: 'Fassade an Strasse (ja/nein)',
  gruenflaechenziffer: 'Grünflächenziffer',
  grundflaeche: 'Grundfläche Baukörper (m²)',
  istAussenwand: 'Aussenwand (ja/nein)',
  kniestockHoehe: 'Kniestockhöhe (m)',
  lichteHoehe: 'Lichte Raumhöhe (m)',
  lichteHoeheHalbeFlaeche: 'Lichte Höhe, halbe Bodenfläche (m)',
  raumName: 'Raumname',
  schraegdach: 'Schrägdach (ja/nein)',
  strassenAbstand: 'Strassenabstand (m)',
  terrainUeberragen: 'Höhe über Terrain, maximal (m)',
  ueberbauungsziffer: 'Überbauungsziffer',
  untergeschossZahl: 'Anrechenbare Untergeschosse (Anzahl)',
  vollgeschossZahl: 'Vollgeschosse (Anzahl)',
  waldAbstand: 'Waldabstand (m)',
  waldabstandslinienAbstand: 'Abstand zur Waldabstandslinie (m)',
  waldabstandslinienUeberschreitung: 'Überschreitung Waldabstandslinie (m)',
  wandGrundflaeche: 'Wandfläche im Grundriss (m²)',
  wohnanteil: 'Wohnanteil (Anteil)',
  azAnrechenbar: 'Zählt zur AZ (ja/nein)',
  bodenUeberTerrain: 'Boden über Terrain (m)',
  fensterBegrenztRaum: 'Fenster des Raums',
  flaecheInnerhalbAussenwaende: 'Fläche innerhalb Aussenwände (m²)',
  geschossart: 'Geschossart',
  grenzAbstandLotrecht: 'Grenzabstand rechtwinklig zur Fassade (m)',
  hinweis: 'Hinweis',
  nutzungsangabe: 'Raumnutzung laut Modell',
  raumflaeche: 'Raumfläche (m²)',
  raumtypSia416: 'Raumtyp nach SIA 416',
  tuerBegrenztRaum: 'Tür des Raums',
  vorsprung: 'Tiefe der Vorsprünge (m)',
  vorsprungBreite: 'Breite der Vorsprünge (m)',
  wandBegrenztRaum: 'Wand des Raums',
};

export const massName = (mass: string): string => MASS_NAMEN[mass] ?? mass;

/** KOR.4 (David 11.12.): Anzeigename eines Raums: «LongName (Name)», z. B. «Zimmer (OG03)»; ohne LongName nur der Name, ohne beides
 *  undefined (dann «Raum ohne Namen n»). Eine IFC-Kennung (22 Zeichen) zählt nicht als Name. */
export function raumAnzeigeName(longName?: string, name?: string): string | undefined {
  const echt = (s?: string) => { const t = s?.trim() ?? ''; return t && !/^[0-9A-Za-z_$]{22}$/.test(t) ? t : undefined; };
  const l = echt(longName), n = echt(name);
  return l && n && l !== n ? `${l} (${n})` : l ?? n;
}

/** Name und LongName der Räume aus der räumlichen Struktur des Modells, nach expressId. */
export function raumNamenAusStruktur(projekt: { expressId: number; name: string; longName?: string; children: unknown[] } | undefined): Map<number, { name: string; longName?: string }> {
  const m = new Map<number, { name: string; longName?: string }>();
  const stapel = projekt ? [projekt] : [];
  while (stapel.length) {
    const k = stapel.pop()!;
    m.set(k.expressId, { name: k.name, ...(k.longName ? { longName: k.longName } : {}) });
    stapel.push(...(k.children as typeof stapel));
  }
  return m;
}

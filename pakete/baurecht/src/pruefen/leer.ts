/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Lieferte ein Geodienst nichts (Bodenbedeckung leer, nicht erreichbar, kein Umriss für die
 * Nachbarsuche), fehlen die Urteile, die davon abhängen, nicht still: je Gebäude und betroffenes Mass ein R3 mit dem Grund.
 * Ein Gebäude ist betroffen, wenn ein Grenzwert für das Mass gilt und keine seiner Seiten ein Urteil dieses Masses hat; beim
 * Strassenabstand nur, wenn eine Seite keine Verkehrsbaulinie hat (sonst gilt die Baulinie). Keine neue Bedeutung.
 */

import type { GeodienstSchluessel } from '../index.ts';
import type { Fabrik, Hinweis, MusterStore, R3, Urteil } from './za.ts';

const IVHB = 'https://w3id.org/ivhb#', RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type',
  RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';

/** Masse, deren Eingang aus dem Geodienst kommt. Die Bodenflächen (Grünflächenziffer) tragen heute kein Urteil
 *  (0 in vergleich-30 und den 6 M0), darum nicht hier. */
export const MASSE_AUS_GEODIENST: ReadonlyArray<[GeodienstSchluessel, string]> = [
  ['avGebaeude', 'gebaeudeAbstandGebaeude'], ['strassengebiet', 'strassenAbstand'],
];

/** Masse, deren Wert vom Terrain abhängt, direkt oder weil der Messgraph die Seite nur mit Fassadenhöhe führt (Abfrage
 *  SEITEN) oder die Geschosse nach dem Terrain einstuft (Untergeschoss, Vollgeschoss). Geprüft gegen die Ontologie in
 *  test/kontext/terrain-deckung.test.mjs. */
export const MASSE_AUS_TERRAIN: readonly string[] = [
  'fassadenHoehe', 'gesamtHoehe', 'baumassenziffer', 'vollgeschossZahl', 'untergeschossZahl', 'dachaufbautenAnteil',
  'flachdachAufbautenAnteil',   // Seite (Abfrage SEITEN)
  'grenzAbstand', 'grenzAbstandEcke', 'gebaeudeAbstandGebaeude', 'gebaeudeAbstandKleinbaute', 'strassenAbstand', 'baulinienUeberschreitung',
];
/** dazu die Masse zu einer Linie, nur gemeldet, wenn der Kontext eine solche Linie trägt (sonst gäbe es ohnehin kein Urteil) */
export const MASSE_AUS_TERRAIN_LINIE: ReadonlyArray<[GeodienstSchluessel, string]> = [
  ['waldgrenzen', 'waldAbstand'], ['waldabstandslinien', 'waldabstandslinienUeberschreitung'],
  ['gewaesserabstandslinien', 'gewaesserabstandslinienUeberschreitung'],
];
export const GRUND_TERRAIN = 'Terrain deckt das Gebäude nicht';

/** Kurzform wie lesePaket (za.ts): ohne urn:baukoerper: und urn:ifc:. */
const kurz = (v: string) => v.replace(/^urn:(baukoerper|ifc):/, '');

/** R3 für die Urteile, deren Geodienst leer blieb; `leer`: Grund je Geodienst. `g`: der Graph nach den Regeln. */
export function r3OhneGeodienst(df: Fabrik, g: MusterStore, urteile: readonly Urteil[], leer: Partial<Record<GeodienstSchluessel, string>>): R3[] {
  const nn = (v: string) => df.namedNode(v);
  const gebaeude = [...new Set(g.getQuads(null, nn(IVHB + 'hatSeite'), null, null).map((q) => q.subject.value))].sort();
  const aus: R3[] = [];
  for (const [schl, mass] of MASSE_AUS_GEODIENST) {
    const grund = leer[schl];
    if (!grund) continue;
    if (!g.getSubjects(nn(IVHB + 'fuerMass'), nn(IVHB + mass), null).some((w) => g.has(df.quad(w, nn(RDF_TYPE), nn(IVHB + 'Grenzwert'))))) continue;
    for (const b of gebaeude) {
      const seiten = g.getObjects(nn(b), nn(IVHB + 'hatSeite'), null);
      const fokusse = new Set(seiten.map((s) => kurz(s.value)));
      if (urteile.some((u) => u.mass === mass && fokusse.has(u.fokus))) continue;   // je Gebäude, nicht für alle zusammen
      if (mass === 'strassenAbstand' && seiten.every((s) => g.getObjects(s, nn(IVHB + 'baulinienAbstand'), null).length)) continue;
      aus.push({ fokus: kurz(b), grund, mass });
    }
  }
  return aus;
}

/** API.1: Masse, die von einer Linie oder Fläche aus dem Geodienst abhängen. Fehlt die Quelle (nicht erreichbar), ist jedes Urteil dazu
 *  unsicher: ohne Baulinien oder Strassengebiet wird eine Strassenseite zur Grenzseite (Grenz- und Gebäudeabstand), ohne Abstandslinie
 *  fehlt die Überschreitung ohne Grund. */
const SEITEN_STRASSE = ['strassenAbstand', 'grenzAbstand', 'grenzAbstandEcke', 'gebaeudeAbstandGebaeude'];
export const MASSE_AUS_LINIE: ReadonlyArray<[GeodienstSchluessel, readonly string[]]> = [
  ['verkehrsbaulinien', ['baulinienUeberschreitung', ...SEITEN_STRASSE]], ['strassengebiet', SEITEN_STRASSE],
  ['waldabstandslinien', ['waldabstandslinienUeberschreitung']],
  ['gewaesserabstandslinien', ['gewaesserabstandslinienUeberschreitung']], ['waldgrenzen', ['waldAbstand']],
  ['gewaesserraum', ['gewaesserraumUeberschneidung']],
];

/** API.1: Ist eine Quelle aus MASSE_AUS_LINIE ausgefallen (`leer` mit Grund «nicht prüfbar (Quelle …)»), fallen die Urteile ihrer Masse weg
 *  und je Gebäude und Mass steht ein R3 mit dem Grund. Nur bei einem Ausfall; ohne `leer` und mit den Gründen von vor API.1 (Bodenbedeckung
 *  leer) bleibt alles gleich. */
export function r3OhneQuelle(df: Fabrik, g: MusterStore, urteile: readonly Urteil[], r3: readonly R3[],
  leer: Partial<Record<GeodienstSchluessel, string>>): { urteile: Urteil[]; r3: R3[] } {
  const grundJe = new Map<string, string>();
  for (const [schl, masse] of MASSE_AUS_LINIE) if (leer[schl]?.startsWith('nicht prüfbar')) for (const m of masse) if (!grundJe.has(m)) grundJe.set(m, leer[schl]!);
  if (!grundJe.size) return { urteile: [...urteile], r3: [...r3] };
  const gebaeude = [...new Set(g.getQuads(null, df.namedNode(IVHB + 'hatSeite'), null, null).map((q) => kurz(q.subject.value)))].sort();
  const alt = r3.filter((x) => !(x.mass && grundJe.has(x.mass)));
  const neu = [...grundJe].flatMap(([mass, grund]) => gebaeude.map((fokus) => ({ fokus, grund, mass })));
  return { urteile: urteile.filter((u) => !grundJe.has(u.mass)), r3: [...alt, ...neu] };
}

/** An den Gebäuden `ohne` (IRI), die das Terrain nicht deckt, kein Urteil eines Masses aus dem Terrain (auch kein falsches, z. B.
 *  zählt ohne Terrain das Untergeschoss als Vollgeschoss), sondern je Gebäude und geregeltem Mass ein R3. «Istwert fehlt» der Regeln (R3)
 *  zu diesen Massen entfällt, der Grund ist bekannt. Die Baumassenziffer steht an der Parzelle, sie fällt für alle Gebäude. */
export function r3OhneTerrain(df: Fabrik, g: MusterStore, urteile: readonly Urteil[], r3: readonly R3[], ohne: readonly string[],
  geodienste: Partial<Record<GeodienstSchluessel, unknown[]>> = {}, grund: string = GRUND_TERRAIN): { urteile: Urteil[]; r3: R3[] } {
  const nn = (v: string) => df.namedNode(v);
  const masse = [...MASSE_AUS_TERRAIN, ...MASSE_AUS_TERRAIN_LINIE.filter(([schl]) => geodienste[schl]?.length).map(([, m]) => m)];
  const fokusse = new Set(ohne.flatMap((b) => [kurz(b), ...g.getObjects(nn(b), nn(IVHB + 'hatSeite'), null).map((s) => kurz(s.value))]));
  const weg = (mass: string, fokus: string) => masse.includes(mass) && (mass === 'baumassenziffer' || fokusse.has(fokus));
  const fehlt = new Map(masse.flatMap((m) => g.getObjects(nn(IVHB + m), nn(RDFS_LABEL), null).map((l): [string, string] => [`${l.value}: Istwert fehlt`, m])));
  const geregelt = masse.filter((m) => g.getSubjects(nn(IVHB + 'fuerMass'), nn(IVHB + m), null)
    .some((w) => g.has(df.quad(w, nn(RDF_TYPE), nn(IVHB + 'Grenzwert')))));
  return {
    urteile: urteile.filter((u) => !weg(u.mass, u.fokus)),
    r3: [...r3.filter((x) => !(fehlt.has(x.grund) && weg(fehlt.get(x.grund)!, x.fokus))),
      ...ohne.flatMap((b) => geregelt.map((mass) => ({ fokus: kurz(b), grund, mass })))],   // API.1: bei Ausfall «nicht prüfbar (Quelle Terrain …)»
  };
}

/** Lage der Parzelle in den Zonen (Kontext live: Anteile der Parzelle je Zone, grösste zuerst) und wonach geprüft wird. */
export interface ZonenLage {
  zonen: ReadonlyArray<{ gemeinde: string; code: string; anteil: number }>;
  /** die Zonendatei der grössten Zone wurde gefunden */
  zonendatei: boolean;
  /** statt der Zone am Ort eine angegebene Zonendatei (Name) */
  angegeben?: string;
}

/** Ab diesem Anteil der Parzelle zählt eine Zone als eigene Zone der Parzelle. Darunter liegt nur eine Abweichung der Umrisse von
 *  Kataster und Zonenplan (Dürnten 13371: 0,03 %). Ein passender Messparameter fehlt; Wert hier, bis er einer wird. */
export const ZONE_ANTEIL_MIN = 0.01;

/** KOR.10 (David 15.12., «meldungen einbauen»): nur Meldungen, keine Messlogik. Liegt die Parzelle in mehr als einer Zone, ein Hinweis: geprüft
 *  wird nur nach einer Zone. Gibt es für die Zone am Ort keine Zonendatei (und keine angegebene), ein R3. */
export function meldungenZonenLage(l: ZonenLage, modell: string): { r3: R3[]; hinweise: Hinweis[] } {
  const fokus = `urn:za:${modell}:parzelle`;
  const zonen = [...l.zonen].filter((z) => z.anteil >= ZONE_ANTEIL_MIN).sort((a, b) => b.anteil - a.anteil);
  const name = (z: { code: string }) => z.code;
  const liste = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}`);
  const r3: R3[] = [], hinweise: Hinweis[] = [];
  const gross = zonen[0] ?? l.zonen[0];
  if (gross && !l.zonendatei && !l.angegeben) {
    r3.push({ fokus, grund: `Für Zone ${gross.code} (${gross.gemeinde}) gibt es keine Zonendatei: nicht prüfbar. Mit «Neue Zone erkunden» im Viewer erstellen.` });
  }
  if (zonen.length > 1) {
    const nach = l.angegeben ? ` Geprüft nur nach der Zonendatei ${l.angegeben}.` : l.zonendatei ? ` Geprüft nur nach ${name(zonen[0])}.` : '';
    hinweise.push({ fokus, text: `Parzelle liegt in ${liste(zonen.map((z) => `${name(z)} (${Math.round(z.anteil * 100)} %)`))}.${nach} `
      + `Teile in ${zonen.length > 2 ? 'den anderen Zonen' : 'der anderen Zone'} und die anrechenbare Grundstücksfläche je Zone (§ 259 Abs. 1 PBG) sind nicht geprüft; `
      + 'bitte genauer prüfen.' });
  }
  return { r3, hinweise };
}

/** KOR.9 (David 15.12., «a als gegencheck», «mit dem vorsichtigeren»): Geschossfläche nach Geschosszuordnung gegen den Schnitt auf halber
 *  Geschosshöhe (messen/messe.ts). Das Urteil rechnet mit dem grösseren Wert (ivhba:azGeschossflaeche_Regel); weichen beide ab, ein Hinweis mit
 *  beiden Werten und der AZ nur nach Zuordnung. Ist der Umriss der Aussenwände eines Geschosses offen (KOR.11: kein geschlossener Ring, also kein Deckel; Räume oder
 *  Innenwände zählen ohne Begrenzung), ein Hinweis. */
export function hinweiseAzGegencheck(urteile: readonly Urteil[],
  liste: ReadonlyArray<{ geschoss: string; name: string; zuordnung: number; geometrisch: number; geprueft: number; deckel: number | null; roh: number; ringOffen?: boolean }>): Hinweis[] {
  const zahl = (x: number, n: number) => (Math.round(x * 10 ** n) / 10 ** n).toFixed(n).replace(/\.?0+$/, '').replace('.', ',');
  const anders = liste.filter((x) => Math.abs(x.zuordnung - x.geometrisch) > 0.001);
  const offen = liste.filter((x) => x.ringOffen && x.roh > 0);   // KOR.11: Aussenwände ohne geschlossenen Ring, kein Deckel
  if (!anders.length && !offen.length) return [];
  const az = [...new Set(urteile.filter((u) => u.mass === 'ausnuetzungsziffer').map((u) => Number(u.ist)))];
  const sz = liste.reduce((a, x) => a + x.zuordnung, 0), sp = liste.reduce((a, x) => a + x.geprueft, 0);
  const azZ = az.length === 1 && sp > 0 ? ` (AZ nur nach Geschosszuordnung ${zahl(az[0] * sz / sp, 3)})` : '';
  const aus: Hinweis[] = anders.map((x) => ({ fokus: kurz(x.geschoss), text: `Geschossfläche ${x.name}: nach Geschosszuordnung ${zahl(x.zuordnung, 2)} m², geometrisch `
    + `${zahl(x.geometrisch, 2)} m² (Aussenwände auf halber Geschosshöhe geschnitten). Wände über mehrere Geschosse? Geprüft wird mit dem grösseren Wert, ${zahl(x.geprueft, 2)} m²${azZ}.`, zu: ['ausnuetzungsziffer'] }));   // HZU.1: Zuordnung zur Prüfgrösse
  for (const x of offen) if (!anders.includes(x)) aus.push({ fokus: kurz(x.geschoss), text: `Geschossfläche ${x.name}: Die Aussenwände des Geschosses bilden keinen `
    + `geschlossenen Umriss; gezählt werden Räume und Innenwände (${zahl(x.roh, 2)} m²), ohne Begrenzung durch die Aussenwände. Umriss im Modell prüfen.`, zu: ['ausnuetzungsziffer'] });
  return aus;
}

/** KOR.9 (David 15.12.): Baukörper, deren Kanten alle kürzer sind als ivhba:MP_Seite_Mindestlaenge (z. B. ein Kreis aus kurzen Kanten),
 *  haben keine Seite; messen/messe.ts misst sie vom ganzen Umriss. Je Baukörper ein Hinweis, dass die Fassadenhöhe nicht je Seite bestimmt ist. */
export function hinweiseOhneSeiten(ohne: { schluessel: readonly string[]; mindestlaenge: number }): Hinweis[] {
  const m = ohne.mindestlaenge.toFixed(1).replace('.', ',');
  return ohne.schluessel.map((k) => ({ fokus: kurz(k), text: `Fassade besteht aus zu kurzen Kanten (< ${m} m): Fassadenhöhe nicht je Seite bestimmt, `
    + 'sondern vom ganzen Umriss (höchste Stelle); Grenz- und Gebäudeabstand vom ganzen Umriss (Fassadenabschnitt «umriss»).', zu: ['fassadenHoehe', 'gebaeudeAbstandGebaeude', 'grenzAbstand'] }));
}

/** An Gebäuden ohne geschlossenen Umriss aus Aussenwänden (Wände ohne IsExternal, messen/messe.ts) gibt es keinen Baukörper, also
 *  keine Urteile der Seiten- und Gebäudemasse. Statt «Istwert fehlt» der Regeln ein R3 «Daten fehlen» mit den Wänden, und je Gebäude eines
 *  für die Masse ohne eigenes R3 (Grenz- und Gebäudeabstände, Fassadenhöhe, Gebäudelänge). */
export function r3OhneIsExternal(r3: readonly R3[], ohne: ReadonlyArray<readonly [string, readonly string[]]>): R3[] {
  const grund = (w: readonly string[]) => `Daten fehlen: Umriss aus Aussenwänden nicht geschlossen, IsExternal fehlt an ${w.length} ${w.length === 1 ? 'Wand' : 'Wänden'}: `
    + `${w.slice(0, 6).join(', ')}${w.length > 6 ? ', …' : ''} (Pset_WallCommon.IsExternal)`;
  const je = new Map(ohne.map(([b, w]) => [kurz(b), grund(w)]));
  const aus = r3.map((x) => (je.has(x.fokus) && x.grund.endsWith(': Istwert fehlt') ? { ...x, grund: `${x.grund.slice(0, -': Istwert fehlt'.length)}: ${je.get(x.fokus)!}` } : x));
  for (const [f, g] of je) aus.push({ fokus: f, grund: `Grenz- und Gebäudeabstände, Fassadenhöhe, Gebäudelänge: ${g}` });
  return aus;
}

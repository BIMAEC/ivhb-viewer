/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V10: what the feedback (Rückmeldung, `components/viewer/IvhbRueckmeldung.tsx`) shows of the Ausnützungsziffer, read
 * from the rule graph of the kern run (`pruefe(…, { mitGraph: true })`), so that the display computes nothing itself: per
 * storey the Geschossart, `ivhb:azGeschossflaeche` and the counted part `ivhb:azGeschossflaecheAngerechnet` (R1n1), per room
 * the area and whether it counts, and the anrechenbare Grundstücksfläche. Only values; the graph itself stays in the worker.
 * TS.V10b: per Seite of a Baukörper (`urn:baukoerper:N:seite:K`) whether the kern takes it as Giebelseite and as
 * Hauptwohnseite.
 * Messlinien (LIN.1; format of the Grenzabstand: Liane 01.12., INTERFACES.md section 4): per Urteil the line the kern measured
 * it on, LV95 (E, N) or with the height (E, N, LN02). Which property carries the line of a Mass says the ontology
 * (`ivhba:linieVon`); where the Grenzwert checks another value (`ivhb:istAus`, Hauptwohnseite), its line. Only read, never
 * measured here; without it the feedback draws no line and says why.
 * DAR.1: the value of an Urteil may stand elsewhere than at its fokus: the line is looked for at the fokus, its Seiten, its
 * storeys and the statements per Ziel (Gebäudeabstand). Besides the lines: areas (`ivhba:flaecheVon`) and überdeckte Teile of
 * the Ziffern, elements (`ivhba:elementVon`), the Geschossklassen a Mass counts (`ivhb:zaehlt`), and the Seiten (geo:asWKT) of
 * the Urteile that have none of these.
 * DAR.8 (David 04.12.): the same for the Zustände «nicht geregelt» (`<fokus> ivhb:nichtGeregelt <Mass>`), with the Istwert the
 * kern wrote at the fokus (`<fokus> <Mass> "…"`); every item of them carries `zustand: 'nichtGeregelt'`. No Grenzwert, no Urteil.
 */

import { entscheideZeilen } from './atlasEntscheide';
import { baulinienAusWkt, type KernGrenzLinie } from './grenzLinien';
import { raumAnzeigeName } from '../ivhb/massNamen';

const IVHB = 'https://w3id.org/ivhb#';
const ABL = 'https://w3id.org/ivhb/ableitung#';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
const HAS_SPACE = 'https://w3id.org/bot#hasSpace';
const BOT_ADJACENT = 'https://w3id.org/bot#adjacentElement';
const AS_WKT = 'http://www.opengis.net/ont/geosparql#asWKT';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const SEITE = /^urn:baukoerper:(\d+:seite:\d+)$/;
const GESCHOSSARTEN = new Set(['Vollgeschoss', 'Untergeschoss', 'Dachgeschoss', 'Attikageschoss']);

export interface KernGeschoss {
  /** § 275 Abs. 3 PBG: mittlere Ausragung des Untergeschosses, m (ivhb:ugAusragungMittel) */
  ugMittelM?: number;
  guid: string;
  name?: string;
  /** UGV.1: der Satz des Kerns, warum das Geschoss Untergeschoss ist oder als Vollgeschoss zählt (abl:geschossAnzeige). */
  anzeige?: string;
  /** Geschossart of the kern (rdf:type), e.g. «Vollgeschoss». */
  art?: string;
  /** abl:einstufungGrund: warum die Einstufung so ausfällt (nur Anzeige) */
  grund?: string;
  /** TXT1 (Z2): der Satz des Kerns zur Normalgeschossfläche (§ 255 Abs. 3 PBG, Hinweis am Geschoss), ohne «Geschoss «…»: » */
  normalgeschoss?: string;
  /** ivhb:azGeschossflaeche, m² */
  flaecheM2?: number;
  /** ivhb:azGeschossflaecheAngerechnet (R1n1), m² */
  angerechnetM2?: number;
}

export interface KernRaum {
  guid: string;
  /** ivhb-ableitung:raumflaeche, m² */
  flaecheM2?: number;
  /** ivhb-ableitung:azAnrechenbar */
  anrechenbar?: boolean;
  /** GUID of the storey (bot:hasSpace) */
  geschoss?: string;
  /** rdfs:label, else ivhb:raumName */
  name?: string;
  /** ivhb-ableitung:teilGewerbeanteil, 0 to 1 (DAR.1) */
  gewerbeanteil?: number;
}

/** A Seite of a Baukörper as the kern has it; `fokus` as in the Urteile of the Prüfpaket, e.g. «1:seite:3». */
export interface KernSeite {
  fokus: string;
  /** ivhb:giebelseite */
  giebelseite?: boolean;
  /** ivhb:istHauptwohnseite */
  hauptwohnseite?: boolean;
  /** ivhb:bruestungInFassadenflucht: an Absturzsicherung decides the Fassadenhöhe, so the kern gives no line for it. */
  bruestung?: boolean;
  /** DAR.7: the line of the Seite (geo:asWKT, projizierte Fassadenlinie), for the Zustände at the Seite (only the place). */
  von?: LinienPunkt;
  nach?: LinienPunkt;
  /** DAR.8: the building of the Seite (ivhb:seiteVon), for the R3 at the building (Hauptwohnseite, Kleinbaute). */
  gebaeude?: string;
  /** ATL.6: ivhb:azimut (°), ivhb:fassadenLaenge (m), ivhb:hausseiteMit (Seiten der gleichen Hausseite) und ivhb:fensterflaeche (m²)
   *  je Fenster der Hauptwohnräume an der Seite; nur weitergereicht, für «Atlas fragen» */
  azimut?: number;
  laenge?: number;
  hausseiteMit?: string[];
  fensterHauptwohnraum?: number[];
  /** David 17.12.: die GUIDs dieser Fenster, damit der Hinweis zur Hauptwohnseite sie im 3D zeigt */
  fensterHauptwohnraumGuids?: string[];
}

/** A point of a line of the kern: LV95 (E, N), with the height (LN02) for a vertical line. */
export type LinienPunkt = [number, number] | [number, number, number];

/** The line the kern measured the Urteil of `mass` at `fokus` on (as in the Urteile of the Prüfpaket). */
export interface KernMesslinie {
  mass: string; fokus: string; von: LinienPunkt; nach: LinienPunkt;
  /** Gebäudeabstand zu Kleinbauten: das Gebäude, zu dem die Linie misst (ivhb:gebaeudeAbstandZu der Aussage). */
  ziel?: string;
  /** DAR.8: of a Zustand «nicht geregelt», not of an Urteil. */
  zustand?: 'nichtGeregelt';
  /** DAR.1: an Überschreitung of 0 has no line; this is the one of the Abstand (m) of the nearest Seite, shown as such. */
  abstand?: number;
  /** Wert des Kerns zur Linie (nur gebaeudeBreite: für das Etikett des Rechtecks). */
  ist?: number;
  /** KOR.4/UI.26 (David 13.12.): Grenzabstand: die lotrechte Messung der Seite (abl:grenzAbstandLotrechtMesslinie); sie wird gezeichnet, wo die Linie des Urteils mit der einer anderen Seite zusammenfällt (Ecke). */
  lotrecht?: { von: LinienPunkt; nach: LinienPunkt; laenge: number };
}

/** DAR.1: an area of the kern (LV95 rings; the holes too) with its value, for the Urteil of `mass` at `fokus`. */
export interface KernFlaeche {
  mass: string; fokus: string; ringe: LinienPunkt[][]; wert?: number; einheit: 'm²' | 'm³';
  /** DAR.4: the Grundfläche of a Teil of the Bauvolumen (abl:teilFlaeche, m²) next to its Volumen (`wert`, m³), as the kern wrote it. */
  flaeche?: number;
  /** DAR.8: of a Zustand «nicht geregelt». */
  zustand?: 'nichtGeregelt';
  /**
   * DAR.9: the body of the Bauvolumen of a building (abl:volumenUmrissKoerper): `ringe` are its Deckfläche and Terrainschnitt
   * with heights; `wert` the Bauvolumen the kern counted (ivhb:bauvolumenUeberTerrain).
   */
  koerper?: true;
  /** DAR.9: of a body, the first so many `ringe` are its Deckfläche, the rest its Terrainschnitt. */
  deckRinge?: number;
}

/** DAR.1: the elements (GUID) the Urteil of `mass` at `fokus` was measured on. */
export interface KernBauteile { mass: string; fokus: string; guids: string[]; zustand?: 'nichtGeregelt' }

/** DAR.1: a Seite (projizierte Fassadenlinie) that an Urteil without line and area is about: only the place, not the measurement. */
export interface KernOrt { mass: string; fokus: string; seite: string; von: LinienPunkt; nach: LinienPunkt; zustand?: string }

/** A line of the kern that is not drawn, because its length is not the Istwert of the Urteil (more than 2 mm apart). */
export interface VerworfeneLinie { mass: string; fokus: string; laenge: number; ist: number; zustand?: 'nichtGeregelt' }

/** DAR.8: a Zustand «nicht geregelt» of `mass` at `fokus` with the Istwert the kern wrote there (rule graph of the run). */
export interface KernNichtGeregelt { mass: string; fokus: string; ist: number }

export interface KernDarstellung {
  /** KOR.4: der Operator je Mass (ivhb:operator am Mass): «max» für Höchstmasse, «min» für Mindestmasse */
  operator?: Record<string, 'max' | 'min'>;
  /** KOR.4 (David 12.12.): der Kniestock am Geschoss (ivhb:kniestockHoehe) mit seiner Messlinie (abl:kniestockHoeheMesslinie), auch ohne Urteil */
  kniestock?: { fokus: string; ist: number; von: LinienPunkt; nach: LinienPunkt };
  /** KOR.4: je Seite mit Dachaufbauten die Wände der Aufbauten (abl:dachaufbauWand, GUIDs) und ihre Breite (abl:dachaufbautenBreite, m) */
  dachaufbau?: Record<string, { waende: string[]; breite?: number; fassadenLaenge?: number }>;
  /** KOR.4: je Seite die Elemente der Vorsprünge (abl:vorsprungElement, GUIDs), nur zur Anzeige */
  vorsprung?: Record<string, string[]>;
  /** KOR.4: je Seite das Nachbargebäude des Gebäudeabstands (ivhb:gebaeudeAbstandZu, z. B. «EGID 106826») */
  abstandZu?: Record<string, string>;
  /** KOR.4 (David 11.12.): Zusammensetzung einer Grenze aus Grundwert (ivhb:basis) und Zuschlägen (ivhb:zuschlagSumme), Schlüssel «Mass Fokus» */
  zusammensetzung?: Record<string, { basis: number; zuschlag: number }>;
  /** ivhb:anrechenbareGrundstuecksflaeche of the parcel, m² */
  grundstueckM2?: number;
  /** DAR.9b: ivhb:bauvolumenUeberTerrainGrundstueck of the parcel (the Baumasse R1n4 divides), m³ */
  baumasseM3?: number;
  /** DAR.9b: ivhb:anrechenbareGeschossflaeche of the parcel (the Geschossfläche R1n2 divides), m² */
  azFlaecheM2?: number;
  /** UI.4: je Geschoss (GUID) die Werte der Attika-Einstufung aus dem Regelgraph: ivhb:ruecksprungTraufseiten, ivhb:geschossHoeheBisDach (m), ivhb:flachdachDarunter; `anteil`: ivhb:massWert des Rückversetzungsmasses (ZH_Attikageschoss_Rueckversetzung), nur wenn im Graph */
  attika?: Record<string, { ruecksprung?: number; verlangt?: number; hoeheBisDach?: number; flachdach?: boolean; linie?: { von: LinienPunkt; nach: LinienPunkt } }>;
  attikaAnteil?: number;
  /** KRZ.1: kürzeste Linie je Grenzteilstück, an der Seite (ivhba:grenzLinie). */
  grenzLinien?: KernGrenzLinie[];
  /** TF.1: je Fassade gegenüber dem Strassenabschnitt eine lotrechte Linie, nur Anzeige (ivhba:strassenLinie). */
  strassenLinien?: KernGrenzLinie[];
  /** UGV.1: je Geschoss (GUID) die Messlinien der Ausragung (abl:ugAusragungMesslinie): Terrain bis Boden des Geschosses darüber */
  ugAusragung?: Record<string, Array<{ von: LinienPunkt; nach: LinienPunkt }>>;
  geschosse: KernGeschoss[];
  raeume: KernRaum[];
  seiten: KernSeite[];
  /** ATL.6: ivhb:hwsMerkmal der Gebäude und die Fundstellen der Messparameter der Zone zur Hauptwohnseite */
  hws?: { merkmale: string[]; fundstellen: string[] };
  /** ATL.6: Einstufungen, Gründe, Zonenwerte und Messweisen als Zeilen für «Atlas fragen» (atlasEntscheide.ts) */
  entscheide?: string[];
  messlinien: KernMesslinie[];
  linienVerworfen?: VerworfeneLinie[];
  flaechen?: KernFlaeche[];
  /** Nur Anzeige: Teil ausserhalb der Parzelle, nicht bebaubare Flächen hinter Abstandslinien und diese Linien (LV95) */
  anzeige?: { flaechen: Array<{ art: AnzeigeArt; ringe: KernFlaeche['ringe'] }>; linien: Array<{ art: AnzeigeArt; punkte: KernFlaeche['ringe'][number] }> };
  /** abl:grenzUeberschreitung je Seite, m */
  grenzUeberschreitung?: Record<string, number>;
  /** UI.5: ivhb:azimut je Seite (Grad, 0 = Nord, im Uhrzeigersinn), nur für den Namen der Fassade */
  azimut?: Record<string, number>;
  /** abl:vorsprungBegruendung, je Satz einmal */
  vorsprungBegruendung?: string[];
  /** LEN.2: das Rechteck des Kerns um Gebäude bzw. zusammengebaute Gebäude, neben den Messlinien (LV95) */
  rechtecke?: Array<{ mass: string; fokus: string; ring: KernFlaeche['ringe'][number] }>;
  bauteile?: KernBauteile[];
  orte?: KernOrt[];
  /** Mass → Geschossklassen it counts (ivhb:zaehlt), e.g. dachUndAttikageschossZahl → Dachgeschoss, Attikageschoss. */
  zaehlt?: Record<string, string[]>;
  /** Mass with ivhb:zaehltNurMit → the storeys (GUID) with a room that carries the property as true; only these count. */
  zaehltNurMit?: Record<string, string[]>;
  /** DAR.8: the Zustände «nicht geregelt» that have an Istwert. */
  nichtGeregelt?: KernNichtGeregelt[];
}

interface Q { subject: { value: string }; predicate: { value: string }; object: { value: string } }

const guidVon = (iri: string) => (iri.startsWith('urn:ifc:') ? iri.slice('urn:ifc:'.length) : undefined);
/**
 * Start and end point of a WKT LINESTRING (an optional CRS IRI in front, as GeoSPARQL writes it), or undefined. Only parses
 * the literal; the points are the kern's.
 */
export function linieAusWkt(wkt: string): { von: LinienPunkt; nach: LinienPunkt } | undefined {
  const m = /LINESTRING\s*Z?\s*\(([^)]*)\)/i.exec(wkt);
  if (!m) return undefined;
  const punkte = m[1].split(',').map((t) => t.trim().split(/\s+/).map(Number));
  if (punkte.length < 2 || punkte.some((x) => x.length < 2 || !x.every(Number.isFinite))) return undefined;
  const p = (x: number[]): LinienPunkt => (x.length > 2 ? [x[0], x[1], x[2]] : [x[0], x[1]]);
  return { von: p(punkte[0]), nach: p(punkte[punkte.length - 1]) };
}

/** Every part of a WKT LINESTRING or MULTILINESTRING as its two ends (UGV.1: the lotrechte Linien of a storey). */
export function linienAusWkt(wkt: string): Array<{ von: LinienPunkt; nach: LinienPunkt }> {
  if (!/LINESTRING/i.test(wkt)) return [];
  return [...wkt.replace(/^<[^>]*>/, '').matchAll(/\(([^()]+)\)/g)]
    .map((m) => linieAusWkt(`LINESTRING(${m[1]})`))
    .filter((l): l is { von: LinienPunkt; nach: LinienPunkt } => l !== undefined);
}

/** The rings of a WKT POLYGON or MULTIPOLYGON (E, N), as the kern wrote them. */
export function ringeAusFlaeche(wkt: string): LinienPunkt[][] {
  if (!/POLYGON/i.test(wkt)) return [];
  return [...wkt.replace(/^<[^>]*>/, '').matchAll(/\(([^()]+)\)/g)]
    .map((m) => m[1].split(',').map((t) => t.trim().split(/\s+/).map(Number)))
    .filter((r) => r.length > 2 && r.every((x) => x.length > 1 && x.every(Number.isFinite)))
    .map((r) => r.map((x): LinienPunkt => [x[0], x[1]]));
}

const ohneUrn = (iri: string) => iri.replace(/^urn:(baukoerper|ifc):/, '');

/** UI.5: ein Teil als Körper: Deck- und Bodenring über seinem Grundriss; der Boden auf der Höhe des nächsten Punkts im Terrainschnitt des Hauses, das Deck `hoehe` darüber. */
export function teilKoerper(ring: LinienPunkt[], boden: readonly LinienPunkt[], hoehe: number): LinienPunkt[][] | undefined {
  const mx = ring.reduce((a, q) => a + q[0], 0) / ring.length, my = ring.reduce((a, q) => a + q[1], 0) / ring.length;
  const naechster = boden.reduce<LinienPunkt | undefined>((b, q) => (q[2] !== undefined && (!b || (q[0] - mx) ** 2 + (q[1] - my) ** 2 < (b[0] - mx) ** 2 + (b[1] - my) ** 2) ? q : b), undefined);
  const z0 = naechster?.[2];
  if (z0 === undefined || !(hoehe > 0)) return undefined;
  return [ring.map((q): LinienPunkt => [q[0], q[1], z0 + hoehe]), ring.map((q): LinienPunkt => [q[0], q[1], z0])];
}

/**
 * DAR.9: the rings of a body as the kern wrote it (GEOMETRYCOLLECTION Z of MULTIPOLYGON Z: Deckfläche, Terrainschnitt), each point
 * with its height; only the outer rings (the kern writes no holes there). Only parses.
 */
export function ringeAusKoerper(wkt: string): { deck: LinienPunkt[][]; boden: LinienPunkt[][] } {
  const ringe = (teil: string) => [...teil.matchAll(/\(\(([^()]+)\)\)/g)]
    .map((m) => m[1].split(',').map((t) => t.trim().split(/\s+/).map(Number)))
    .filter((r) => r.length > 2 && r.every((x) => x.length > 2 && x.every(Number.isFinite)))
    .map((r) => r.map((x): LinienPunkt => [x[0], x[1], x[2]]));
  const [, deck = '', boden = ''] = wkt.split(/MULTIPOLYGON Z/i);
  return { deck: ringe(deck), boden: ringe(boden) };
}

/**
 * What is drawn for the Urteile (`ivhb:Pruefung`) of the rule graph: the line, else the area, else the elements, else the Seite;
 * a line whose length is not the Istwert goes to linienVerworfen.
 */
function bilder(quads: readonly Q[]): Pick<KernDarstellung, 'messlinien' | 'linienVerworfen' | 'flaechen' | 'rechtecke' | 'bauteile' | 'orte' | 'zaehlt' | 'zaehltNurMit' | 'nichtGeregelt'> {
  const von = { linie: new Map<string, string>(), flaeche: new Map<string, string>(), element: new Map<string, string>() }; // Mass → property
  const zaehler = new Map<string, string>();
  const zaehlt: Record<string, string[]> = {};
  const operator: Record<string, 'max' | 'min'> = {};
  const dachaufbau: Record<string, { waende: string[]; breite?: number }> = {};
  const vorsprung: Record<string, string[]> = {};
  const knie = new Map<string, { ist?: number; wkt?: string }>();
  const abstandZu: Record<string, string> = {};
  const pruefKnoten = new Map<string, { mass?: string; fokus?: string; basis?: number; zuschlag?: number }>();
  const pk = (x: string) => pruefKnoten.get(x) ?? (pruefKnoten.set(x, {}), pruefKnoten.get(x)!);
  const breiteKnoten = new Map<string, { breite?: number }>(), rdfWert = new Map<string, string>();   // Breite als Wertknoten (rdf:value)
  const nurMit = new Map<string, string>();
  const ueberschreitung = new Map<string, string>(); // Mass with ivhb:ueberschreitungVon → the Abstand it overshoots
  const ng: Array<{ s: string; m: string }> = []; // DAR.8: <fokus> ivhb:nichtGeregelt <Mass>
  for (const q of quads) {
    const p = q.predicate.value, o = q.object.value;
    if (p === IVHB + 'nichtGeregelt' && o.startsWith(IVHB)) ng.push({ s: q.subject.value, m: o });
    else if (p === ABL + 'linieVon') von.linie.set(o, q.subject.value);
    else if (p === ABL + 'flaecheVon') von.flaeche.set(o, q.subject.value);
    else if (p === ABL + 'elementVon') von.element.set(o, q.subject.value);
    else if (p === IVHB + 'ueberschreitungVon') ueberschreitung.set(q.subject.value, o);
    else if (p === IVHB + 'zaehler') zaehler.set(q.subject.value, o);
    else if (p === IVHB + 'zaehltNurMit') nurMit.set(q.subject.value.slice(IVHB.length), o);
    else if (p === IVHB + 'zaehlt') (zaehlt[q.subject.value.slice(IVHB.length)] ??= []).push(o.slice(IVHB.length));
    else if (p === IVHB + 'kniestockHoehe') { const k = knie.get(q.subject.value) ?? {}; k.ist = Number(o); knie.set(q.subject.value, k); }
    else if (p === ABL + 'kniestockHoeheMesslinie') { const k = knie.get(q.subject.value) ?? {}; k.wkt = o; knie.set(q.subject.value, k); }
    else if (p === ABL + 'dachaufbauWand' && o.startsWith('urn:ifc:')) (dachaufbau[ohneUrn(q.subject.value)] ??= { waende: [] }).waende.push(o.slice('urn:ifc:'.length));
    else if (p === ABL + 'vorsprungElement' && o.startsWith('urn:ifc:')) (vorsprung[ohneUrn(q.subject.value)] ??= []).push(o.slice('urn:ifc:'.length));
    else if (p === ABL + 'dachaufbautenBreite') { const x = (dachaufbau[ohneUrn(q.subject.value)] ??= { waende: [] }); const v = Number(o); if (Number.isFinite(v)) x.breite = v; else breiteKnoten.set(o, x); }
    else if (p === RDF + 'value') rdfWert.set(q.subject.value, o);
    else if (p === IVHB + 'basis') pk(q.subject.value).basis = Number(o);
    else if (p === IVHB + 'zuschlagSumme') pk(q.subject.value).zuschlag = Number(o);
    else if (p === IVHB + 'fuerMass' && q.subject.value.includes('__')) pk(q.subject.value).mass = o.slice(IVHB.length);
    else if (p === IVHB + 'fokus' && q.subject.value.includes('__')) pk(q.subject.value).fokus = ohneUrn(o);
    else if (p === IVHB + 'gebaeudeAbstandZu') abstandZu[ohneUrn(q.subject.value)] = o.replace(/^urn:egid:/, 'EGID ').replace(/^urn:(baukoerper|ifc):/, '');
    else if (p === IVHB + 'operator' && q.subject.value.startsWith(IVHB) && (o === IVHB + 'Hoechstens' || o === IVHB + 'Mindestens')) operator[q.subject.value.slice(IVHB.length)] = o === IVHB + 'Hoechstens' ? 'max' : 'min';
  }
  const WERTE = [ABL + 'grenzAbstandLotrecht', IVHB + 'baulinienAbstand', IVHB + 'waldabstandslinienAbstand', IVHB + 'gewaesserabstandslinienAbstand', IVHB + 'fassadenLaenge'];
  const gelesen = new Set([...WERTE, ...von.linie.values(), ...von.linie.keys(), ...von.flaeche.values(), ...von.flaeche.keys(), ...von.element.values(),
    AS_WKT, ABL + 'ugAusragungMesslinie', ABL + 'volumenUmrissKoerper', IVHB + 'bauvolumenUeberTerrain', RDF + 'value', RDF + 'object', IVHB + 'istAus', IVHB + 'istKleinbaute', ABL + 'teilVolumen', ABL + 'teilAngerechnet', ABL + 'teilFlaeche', ABL + 'grenzAbstandLotrechtMesslinie', HAS_SPACE, ...nurMit.values(), ...ng.map((x) => x.m)]);
  /** property → subject → values, only the properties read here */
  const wert = new Map<string, Map<string, string[]>>();
  /** what stands at what: fokus → Seiten, storeys, statements, buildings of the parcel, Teile */
  const bei = { seite: new Map<string, string[]>(), geschoss: new Map<string, string[]>(), aussage: new Map<string, string[]>(), gebaeude: new Map<string, string[]>(), teil: new Map<string, string[]>() };
  const dazu = (m: Map<string, string[]>, k: string, v: string) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  const VERWEIS: Record<string, Map<string, string[]>> = {
    [IVHB + 'seiteVon']: bei.seite, [IVHB + 'geschossVon']: bei.geschoss, [IVHB + 'stehtAuf']: bei.gebaeude, [ABL + 'teilVon']: bei.teil, [RDF + 'subject']: bei.aussage,
  };
  const pruefung = new Map<string, Record<string, string>>();
  for (const q of quads) {
    const s = q.subject.value, p = q.predicate.value, o = q.object.value;
    if (VERWEIS[p]) dazu(VERWEIS[p], o, s);
    if (gelesen.has(p)) {
      if (!wert.has(p)) wert.set(p, new Map());
      dazu(wert.get(p)!, s, o);
    }
    if (p === RDF_TYPE && o === IVHB + 'Pruefung') pruefung.set(s, pruefung.get(s) ?? {});
    else if (p === IVHB + 'fokus' || p === IVHB + 'fuerMass' || p === IVHB + 'grundwert' || p === IVHB + 'ist') {
      const x = pruefung.get(s) ?? {};
      x[p.slice(IVHB.length)] = o;
      pruefung.set(s, x);
    }
  }
  const lies = (s: string, p: string | undefined) => (p ? wert.get(p)?.get(s)?.[0] : undefined);
  const laengeVon = (l: { von: LinienPunkt; nach: LinienPunkt }) => Math.hypot(...l.von.map((v, i) => l.nach[i]! - v));
  const gleich = (a: number, b: number) => Math.abs(a - b) <= 0.002;
  const messlinien: KernMesslinie[] = [], verworfen: VerworfeneLinie[] = [], flaechen: KernFlaeche[] = [], bauteile: KernBauteile[] = [], orte: KernOrt[] = [], rechtecke: NonNullable<KernDarstellung['rechtecke']> = [];
  const fertig = new Set<string>();
  // DAR.8: the Zustände «nicht geregelt» with their Istwert, looked for like an Urteil (no Grenzwert, so no istAus)
  const nichtGeregelt = ng.flatMap(({ s, m }) => { const ist = lies(s, m); return ist !== undefined && zahl(ist) !== undefined ? [{ fokus: s, fuerMass: m, ist, zustand: true }] : []; });
  for (const { fokus, fuerMass, grundwert, ist: istText, zustand } of [...pruefung.values(), ...nichtGeregelt] as Array<Record<string, string | undefined> & { zustand?: boolean }>) {
    if (!fokus || !fuerMass || istText === undefined) continue;
    const ist = Number(istText);
    const u = { mass: fuerMass.slice(IVHB.length), fokus: ohneUrn(fokus), ...(zustand ? { zustand: 'nichtGeregelt' as const } : {}) };
    if (/(gebaeudeLaenge|gebaeudeBreite|gesamtLaenge)$/.test(fuerMass)) {
      const ring = ringeAusFlaeche(lies(fokus, von.flaeche.get(fuerMass)) ?? '')[0];
      if (ring) rechtecke.push({ mass: u.mass, fokus: u.fokus, ring });
    }
    const aus = lies(grundwert ?? '', IVHB + 'istAus');
    const eigenschaft = von.linie.get(aus !== undefined && lies(fokus, aus) !== undefined ? aus : fuerMass);
    // Gebäudeabstand: the statement of this kind of Ziel (R0k)
    const klein = fuerMass === IVHB + 'gebaeudeAbstandKleinbaute';
    const aussagen = (bei.aussage.get(fokus) ?? []).filter((a) => (lies(lies(a, RDF + 'object') ?? '', IVHB + 'istKleinbaute') === 'true') === klein);
    const eigene = [fokus, ...(bei.geschoss.get(fokus) ?? []), ...aussagen];
    const linienAn = (wo: readonly string[], e = eigenschaft) => wo.flatMap((s) => { const l = linieAusWkt(lies(s, e) ?? ''); return l ? [{ s, l }] : []; });
    // Überschreitung 0 (David 15.12.: nie eine Linie der Länge 0): die Seite mit dem kleinsten Abstand des Kerns, ihre Linie und ihr Wert
    const abstandsMass = ist === 0 ? ueberschreitung.get(fuerMass) : undefined;
    if (abstandsMass) {
      const linienEigenschaft = von.linie.get(abstandsMass) ?? eigenschaft;
      const seiten = [fokus, ...(bei.seite.get(fokus) ?? [])].flatMap((s) => {
        const wertHier = zahl(lies(s, abstandsMass) ?? ''), l = linieAusWkt(lies(s, linienEigenschaft) ?? '');
        return wertHier !== undefined && l && laengeVon(l) > 0.002 ? [{ l, abstand: Math.abs(wertHier) }] : [];
      }).sort((x, y) => x.abstand - y.abstand);
      if (seiten[0]) messlinien.push({ ...u, ...seiten[0].l, abstand: seiten[0].abstand });
      continue;   // ohne Wert im Paket: keine Linie, keine Zahl
    }
    if (eigenschaft) {
      // David 17.12.: eine Überschreitung (Wald, Gewässer) misst der Kern an einer Seite: dort ihre Linie suchen
      const ab = ueberschreitung.get(fuerMass);   // die Linie steht unter dem Abstand, nicht unter der Anzeige-Linie
      const treffer = [...linienAn(eigene), ...(ab ? linienAn([fokus, ...(bei.seite.get(fokus) ?? [])], von.linie.get(ab)) : [])].find((x) => gleich(laengeVon(x.l), ist));
      if (treffer) {
        // KOR.4: beim Grenzabstand dazu die lotrechte Linie, wenn das Urteil über die Ecke misst (sonst fehlt die Linie vor der Seite)
        const lot = fuerMass === IVHB + 'grenzAbstand' ? linieAusWkt(lies(fokus, ABL + 'grenzAbstandLotrechtMesslinie') ?? '') : undefined;
        const lotWert = zahl(lies(fokus, ABL + 'grenzAbstandLotrecht') ?? '');
        const lotrecht = lot && lotWert !== undefined ? { lotrecht: { ...lot, laenge: lotWert } } : {};
        // S4: das Ziel des Gebäudeabstands aus der Aussage dieser Art, nicht aus der Seite (dort stehen Gebäude und Kleinbauten gemischt)
        const aussage = klein || fuerMass === IVHB + 'gebaeudeAbstandGebaeude' ? linienAn(aussagen).find((x) => gleich(laengeVon(x.l), ist))?.s : undefined;
        const ziel = aussage ? lies(aussage, RDF + 'object')?.replace(/^urn:egid:/, 'EGID ').replace(/^urn:(baukoerper|ifc):/, '') : undefined;
        messlinien.push({ ...u, ...treffer.l, ...lotrecht, ...(u.mass === 'gebaeudeBreite' ? { ist } : {}), ...(ziel ? { ziel } : {}) }); continue;
      }
      const falsch = linienAn(eigene)[0];
      if (falsch) verworfen.push({ ...u, laenge: laengeVon(falsch.l), ist });
    }
    if (fertig.has(`${fuerMass}|${fokus}`)) continue; // several Grenzwerte of one Mass
    fertig.add(`${fuerMass}|${fokus}`);
    const z = zaehler.get(fuerMass);
    const haeuser = [fokus, ...(bei.gebaeude.get(fokus) ?? [])];
    const f = von.flaeche.get(z ?? '') ? haeuser.map((s) => ({ s, w: lies(s, von.flaeche.get(z!)), v: lies(s, z), einheit: 'm²' as const }))
      : von.flaeche.get(fuerMass) ? [{ s: fokus, w: lies(fokus, von.flaeche.get(fuerMass)), v: undefined, einheit: 'm²' as const }] // at the fokus itself (Dachaufbauten)
      // DAR.9 (David 04.12.): the body of the Bauvolumen that counts, where the kern gives it; else the Teile as before
      : z === IVHB + 'bauvolumenUeberTerrain' && haeuser.some((h) => lies(h, ABL + 'volumenUmrissKoerper'))
        ? haeuser.flatMap((h) => { const w = lies(h, ABL + 'volumenUmrissKoerper'); return w ? [{ s: h, w, v: lies(h, z), einheit: 'm³' as const, koerper: true as const }] : []; })
      : z === IVHB + 'bauvolumenUeberTerrain' ? haeuser.flatMap((h) => bei.teil.get(h) ?? []).map((s) => ({ s, w: lies(s, AS_WKT), v: lies(s, ABL + 'teilVolumen'), fl: lies(s, ABL + 'teilFlaeche'), einheit: 'm³' as const })) : [];
    const gezeigt = f.map((x) => {
      const fl = 'fl' in x ? zahl(x.fl ?? '') : undefined;
      const koerper = 'koerper' in x && x.koerper;
      const k = koerper ? ringeAusKoerper(x.w ?? '') : undefined;
      return { ringe: k ? [...k.deck, ...k.boden] : ringeAusFlaeche(x.w ?? ''), wert: zahl(x.v ?? ''), einheit: x.einheit, ...(fl !== undefined ? { flaeche: fl } : {}), ...(k ? { koerper: true as const, deckRinge: k.deck.length } : {}) };
    }).filter((x) => x.ringe.length > 0);
    // Teile ausserhalb des Umrisses, die zum Volumen zählen: beim Körper mit einfärben (ohne eigenes Schild)
    // UI.5 (David 16.12.): als Körper wie das Haus: vom Terrainschnitt des Hauses (nächster Punkt) so hoch, wie der Kern zählt (teilVolumen ÷ teilFlaeche)
    if (z === IVHB + 'bauvolumenUeberTerrain' && gezeigt.some((x) => 'koerper' in x)) {
      const boden = gezeigt.flatMap((x) => (x.koerper ? x.ringe.slice(x.deckRinge) : [])).flat();
      for (const s of haeuser.flatMap((h) => bei.teil.get(h) ?? []).filter((s) => lies(s, ABL + 'teilAngerechnet') === 'true')) {
        const ringe = ringeAusFlaeche(lies(s, AS_WKT) ?? '');
        const v = zahl(lies(s, ABL + 'teilVolumen') ?? ''), fl = zahl(lies(s, ABL + 'teilFlaeche') ?? '');
        const k = ringe[0] && boden.length && v !== undefined && fl !== undefined && fl > 0 ? teilKoerper(ringe[0], boden, v / fl) : undefined;
        if (k) gezeigt.push({ ringe: k, wert: undefined, einheit: 'm³' as const, koerper: true as const, deckRinge: 1 });
        else if (ringe.length) gezeigt.push({ ringe, wert: undefined, einheit: 'm³' as const });
      }
    }
    if (gezeigt.length > 0) { flaechen.push(...gezeigt.map((x) => ({ ...u, ...x }))); continue; }
    const guids = (wert.get(von.element.get(fuerMass) ?? '')?.get(fokus) ?? []).flatMap((e) => guidVon(e) ?? []);
    if (guids.length > 0) { bauteile.push({ ...u, guids }); continue; }
    for (const s of SEITE.test(fokus) ? [fokus] : haeuser.flatMap((h) => bei.seite.get(h) ?? [])) {
      const l = linieAusWkt(lies(s, AS_WKT) ?? '');
      if (l) orte.push({ ...u, seite: ohneUrn(s), ...l });
    }
  }
  return {
    messlinien,
    ...(verworfen.length > 0 ? { linienVerworfen: verworfen } : {}),
    ...(flaechen.length > 0 ? { flaechen } : {}),
    ...(rechtecke.length > 0 ? { rechtecke } : {}),
    ...(bauteile.length > 0 ? { bauteile } : {}),
    ...(orte.length > 0 ? { orte } : {}),
    ...(nichtGeregelt.length > 0 ? { nichtGeregelt: nichtGeregelt.map((x) => ({ mass: x.fuerMass.slice(IVHB.length), fokus: ohneUrn(x.fokus), ist: Number(x.ist) })) } : {}),
    ...(Object.keys(zaehlt).length > 0 ? { zaehlt } : {}),
    ...(Object.keys(operator).length > 0 ? { operator } : {}),
    ...(Object.keys(abstandZu).length > 0 ? { abstandZu } : {}),
    ...(() => {
      const z: Record<string, { basis: number; zuschlag: number }> = {};
      for (const k of pruefKnoten.values()) if (k.mass && k.fokus && Number.isFinite(k.basis) && Number.isFinite(k.zuschlag) && k.zuschlag! > 0) z[`${k.mass} ${k.fokus}`] = { basis: k.basis!, zuschlag: k.zuschlag! };
      return Object.keys(z).length ? { zusammensetzung: z } : {};
    })(),
    ...((() => { for (const [s, k] of knie) { const l = k.wkt ? linieAusWkt(k.wkt) : undefined; if (l && k.ist !== undefined && Number.isFinite(k.ist)) return { kniestock: { fokus: ohneUrn(s), ist: k.ist, ...l } }; } return {}; })()),
    ...(Object.keys(dachaufbau).length > 0 ? { dachaufbau: (() => { for (const [k, x] of breiteKnoten) { const v = Number(rdfWert.get(k)); if (Number.isFinite(v)) x.breite = v; } for (const [k, x] of Object.entries(dachaufbau)) { const l = [...(wert.get(IVHB + 'fassadenLaenge') ?? [])].find(([s]) => s.endsWith(k)); const v = l ? Number(l[1][0]) : NaN; if (Number.isFinite(v)) (x as { fassadenLaenge?: number }).fassadenLaenge = v; } return dachaufbau; })() } : {}),
    ...(Object.keys(vorsprung).length > 0 ? { vorsprung } : {}),
    ...(nurMit.size > 0 ? { zaehltNurMit: Object.fromEntries([...nurMit].map(([m, p]) => [m, [...(wert.get(HAS_SPACE) ?? [])]
      .filter(([, raeume]) => raeume.some((r) => wert.get(p)?.get(r)?.includes('true'))).map(([st]) => ohneUrn(st))])) } : {}),
  };
}

const zahl = (v: string) => {
  const n = Number(v);
  return v !== '' && Number.isFinite(n) ? n : undefined;
};

/**
 * The values for the display from the quads of the rule graph; storeys
 * only where the kern has an azGeschossflaeche or a Geschossart (D60: the Vollgeschosse view needs no area), Seiten only where the rule graph has them.
 */
type AnzeigeArt = 'grenze' | 'wald' | 'gewaesser';

export function darstellungAusQuads(iter: Iterable<Q>): KernDarstellung {
  const alleQuads = [...iter];
  const d = darstellungAus(alleQuads);
  const entscheide = entscheideZeilen(alleQuads, d);
  return entscheide.length ? { ...d, entscheide } : d;
}

function darstellungAus(iter: Iterable<Q>): KernDarstellung {
  const quads = [...iter];
  const geschosse = new Map<string, KernGeschoss>();
  const raeume = new Map<string, KernRaum>();
  const arten = new Map<string, string>();
  const namen = new Map<string, string>();
  const raumNamen = new Map<string, string>();
  const raumZu = new Map<string, string>();
  const gewerbe = new Map<string, number | undefined>(); // rooms and inner walls (R0ga, R0gw); only the rooms are shown
  const seiten = new Map<string, KernSeite>();
  const sei = (fokus: string) => seiten.get(fokus) ?? (seiten.set(fokus, { fokus }), seiten.get(fokus)!);
  // ATL.6: Fenster je Seite (ivhb:anSeite) und ihre Räume; MP = Messparameter der Zone zur Hauptwohnseite
  const merkmale = new Set<string>(), fenster = new Map<string, number>(), anSeite: Array<[string, string]> = [], nebenRaum: Array<[string, string]> = [];
  const hauptraum = new Set<string>(), mpHws = new Set<string>(), mpZone = new Set<string>(), mpFundstelle = new Map<string, string>();
  let grundstueckM2: number | undefined, baumasseM3: number | undefined, azFlaecheM2: number | undefined, attikaAnteil: number | undefined;
  const attika: NonNullable<KernDarstellung['attika']> = {};
  const ugAusragung: NonNullable<KernDarstellung['ugAusragung']> = {};
  const att = (guid: string) => (attika[guid] ??= {});
  const g = (guid: string) => geschosse.get(guid) ?? (geschosse.set(guid, { guid }), geschosse.get(guid)!);
  const r = (guid: string) => raeume.get(guid) ?? (raeume.set(guid, { guid }), raeume.get(guid)!);
  const grenzLinien: KernGrenzLinie[] = [];
  const strassenLinien: KernGrenzLinie[] = [];
  const anzeigeFlaechen = new Map<string, { art: AnzeigeArt; ringe: KernFlaeche['ringe'] }>(), anzeigeLinien = new Map<string, { art: AnzeigeArt; punkte: KernFlaeche['ringe'][number] }>();
  const ueber: Record<string, number> = {}, azimut: Record<string, number> = {}, vorsprungText = new Set<string>();
  for (const q of quads) {
    const s = q.subject.value, p = q.predicate.value, o = q.object.value;
    const flaechenArt = p === ABL + 'grenzUeberschreitungFlaeche' ? 'grenze' : p === ABL + 'waldabstandslinieSperrflaeche' ? 'wald' : p === ABL + 'gewaesserabstandslinieSperrflaeche' ? 'gewaesser' : undefined;
    if (flaechenArt) { anzeigeFlaechen.set(`${flaechenArt} ${o}`, { art: flaechenArt, ringe: ringeAusFlaeche(o) }); continue; }
    const linienArt = p === ABL + 'waldabstandslinieAnzeige' ? 'wald' : p === ABL + 'gewaesserabstandslinieAnzeige' ? 'gewaesser' : undefined;
    if (linienArt) { for (const punkte of baulinienAusWkt([o]).map((l) => l.map((x): LinienPunkt => [x[0], x[1]]))) anzeigeLinien.set(`${linienArt} ${o}`, { art: linienArt, punkte }); continue; }
    if (p === ABL + 'grenzUeberschreitung') { ueber[ohneUrn(s)] = Number(o); continue; }
    if (p === IVHB + 'azimut' && SEITE.test(s)) { azimut[ohneUrn(s)] = Number(o); continue; }
    if (p === ABL + 'vorsprungBegruendung') { vorsprungText.add(o); continue; }
    if (p === ABL + 'grenzLinie' || p === ABL + 'strassenLinie') {
      for (const l of baulinienAusWkt([o])) (p === ABL + 'grenzLinie' ? grenzLinien : strassenLinien).push({ fokus: s.replace(/^urn:(baukoerper|ifc):/, ''), von: l[0]!, nach: l[l.length - 1]! });
      continue;
    }
    if (p === IVHB + 'anrechenbareGrundstuecksflaeche' && s.startsWith('urn:za:')) { grundstueckM2 = zahl(o); continue; }
    if (p === IVHB + 'bauvolumenUeberTerrainGrundstueck' && s.startsWith('urn:za:')) { baumasseM3 = zahl(o); continue; } // DAR.9
    if (p === IVHB + 'anrechenbareGeschossflaeche' && s.startsWith('urn:za:')) { azFlaecheM2 = zahl(o); continue; } // DAR.9
    if (s === IVHB + 'ZH_Attikageschoss_Rueckversetzung' && p === IVHB + 'massWert') { attikaAnteil = zahl(o); continue; }
    if (p === IVHB + 'hwsMerkmal') { merkmale.add(o.replace(IVHB, '')); continue; }
    if (p === IVHB + 'fensterflaeche') { fenster.set(s, Number(o)); continue; }
    if (p === IVHB + 'anSeite') { const x = SEITE.exec(o)?.[1]; if (x) anSeite.push([s, x]); }
    if (p === BOT_ADJACENT) nebenRaum.push([s, o]);
    if (p === IVHB + 'istHauptwohnraum' && o === 'true') hauptraum.add(s);
    if (p === IVHB + 'fuerMessweise' && o === IVHB + 'ZH_Hauptwohnseite_Messweise') mpHws.add(s);
    if (p === IVHB + 'inZone') mpZone.add(s);
    if (p === IVHB + 'fundstelle') mpFundstelle.set(s, o);
    const seite = SEITE.exec(s)?.[1];
    if (seite) {
      if (p === IVHB + 'giebelseite') sei(seite).giebelseite = o === 'true';
      else if (p === IVHB + 'istHauptwohnseite') sei(seite).hauptwohnseite = o === 'true';
      else if (p === IVHB + 'bruestungInFassadenflucht') sei(seite).bruestung = o === 'true';
      else if (p === RDF_TYPE && (o === IVHB + 'Fassadenabschnitt' || o === IVHB + 'Gebaeudeseite')) sei(seite); // MAP.3 d: Fassadenabschnitt, vorher Gebaeudeseite
      else if (p === AS_WKT) { const l = linieAusWkt(o); if (l) Object.assign(sei(seite), l); } // DAR.7
      else if (p === IVHB + 'seiteVon') sei(seite).gebaeude = ohneUrn(o); // DAR.8
      else if (p === IVHB + 'azimut') sei(seite).azimut = zahl(o);
      else if (p === IVHB + 'fassadenLaenge') sei(seite).laenge = zahl(o);
      else if (p === IVHB + 'hausseiteMit') { const x = SEITE.exec(o)?.[1]; if (x && x !== seite) (sei(seite).hausseiteMit ??= []).push(x); }
      continue;
    }
    const guid = guidVon(s);
    if (!guid) continue;
    if (p === ABL + 'ugAusragungMesslinie') { const l = linienAusWkt(o); if (l.length) (ugAusragung[guid] ??= []).push(...l); }
    else if (p === ABL + 'ruecksprungMesslinie') { const l = linieAusWkt(o); if (l) att(guid).linie = l; }
    else if (p === IVHB + 'ruecksprungTraufseiten') att(guid).ruecksprung = zahl(o);
    else if (p === ABL + 'ruecksprungVerlangt') att(guid).verlangt = zahl(o);
    else if (p === IVHB + 'ugAusragungMittel') g(guid).ugMittelM = zahl(o);
    else if (p === IVHB + 'geschossHoeheBisDach') att(guid).hoeheBisDach = zahl(o);
    else if (p === IVHB + 'flachdachDarunter') att(guid).flachdach = o === 'true';
    else if (p === ABL + 'geschossAnzeige') g(guid).anzeige = o;
    else if (p === ABL + 'hinweis' && /: Normalgeschossfläche /.test(o)) g(guid).normalgeschoss = o.replace(/^Geschoss(?: «[^»]*»)?: /, '');
    else if (p === ABL + 'einstufungGrund') g(guid).grund = o;
    else if (p === IVHB + 'azGeschossflaeche') g(guid).flaecheM2 = zahl(o);
    else if (p === IVHB + 'azGeschossflaecheAngerechnet') g(guid).angerechnetM2 = zahl(o);
    else if (p === RDF_TYPE && o.startsWith(IVHB) && GESCHOSSARTEN.has(o.slice(IVHB.length))) arten.set(guid, o.slice(IVHB.length));
    else if (p === LABEL) namen.set(guid, o);
    else if (p === IVHB + 'raumName') raumNamen.set(guid, o);
    else if (p === HAS_SPACE) { const raum = guidVon(o); if (raum) raumZu.set(raum, guid); }
    else if (p === ABL + 'raumflaeche') r(guid).flaecheM2 = zahl(o);
    else if (p === ABL + 'azAnrechenbar') r(guid).anrechenbar = o === 'true';
    else if (p === ABL + 'teilGewerbeanteil') gewerbe.set(guid, zahl(o));
  }
  const fensterHaupt = new Set(nebenRaum.filter(([raum]) => hauptraum.has(raum)).map(([, e]) => e));
  for (const [e, x] of anSeite) {
    const a = fenster.get(e);
    if (a === undefined || !fensterHaupt.has(e)) continue;
    (sei(x).fensterHauptwohnraum ??= []).push(a);
    const guid = guidVon(e);
    if (guid) (sei(x).fensterHauptwohnraumGuids ??= []).push(guid);
  }
  const fundstellen = [...new Set([...mpHws].filter((m) => mpZone.has(m)).flatMap((m) => mpFundstelle.get(m) ?? []))];
  for (const guid of arten.keys()) g(guid);
  for (const x of geschosse.values()) {
    if (arten.has(x.guid)) x.art = arten.get(x.guid);
    if (namen.has(x.guid)) x.name = namen.get(x.guid);
  }
  for (const x of raeume.values()) {
    if (raumZu.has(x.guid)) x.geschoss = raumZu.get(x.guid);
    if (gewerbe.get(x.guid) !== undefined) x.gewerbeanteil = gewerbe.get(x.guid);
    // KOR.4: «LongName (Name)»; ivhb:raumName ist der LongName, rdfs:label der Name
    const name = raumAnzeigeName(raumNamen.get(x.guid), namen.get(x.guid)) ?? namen.get(x.guid);
    if (name !== undefined) x.name = name;
  }
  return {
    ...(merkmale.size + fundstellen.length ? { hws: { merkmale: [...merkmale], fundstellen } } : {}),
    ...(grundstueckM2 !== undefined ? { grundstueckM2 } : {}),
    ...(baumasseM3 !== undefined ? { baumasseM3 } : {}),
    ...(azFlaecheM2 !== undefined ? { azFlaecheM2 } : {}),
    ...(Object.keys(attika).length ? { attika } : {}),
    ...(Object.keys(ugAusragung).length ? { ugAusragung } : {}),
    ...(attikaAnteil !== undefined ? { attikaAnteil } : {}),
    ...(grenzLinien.length ? { grenzLinien } : {}), ...(strassenLinien.length ? { strassenLinien: [...new Map(strassenLinien.map((l) => [JSON.stringify(l), l])).values()] } : {}),
    ...(anzeigeFlaechen.size + anzeigeLinien.size ? { anzeige: { flaechen: [...anzeigeFlaechen.values()], linien: [...anzeigeLinien.values()] } } : {}),
    ...(Object.keys(ueber).length ? { grenzUeberschreitung: ueber } : {}),
    ...(Object.keys(azimut).length ? { azimut } : {}),
    ...(vorsprungText.size ? { vorsprungBegruendung: [...vorsprungText] } : {}),
    geschosse: [...geschosse.values()],
    raeume: [...raeume.values()],
    seiten: [...seiten.values()],
    ...bilder(quads),
  };
}

/** UI.5: der Name einer Fassade nach ihrer Ausrichtung (ivhb:azimut, 8 Richtungen), z. B. «Südwestfassade». */
export function fassadenName(azimut: number): string {
  const n = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
  return `${n[((Math.round(azimut / 45) % 8) + 8) % 8]}fassade`;
}

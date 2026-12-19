/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.MG: Messgraph aus dem Faktengraphen (mit Geometrie, Kontext und Ontologie), wie messwerte_sparql.schreibe_modell nach
 * materialisiere: Regeln der Ontologie (src/rezepte), dazwischen das massgebende Terrain (Rückruf terrain(umrisse), wie
 * geo3d.terrain_alti05), dann die Abfragen (src/messen/abfragen.ts) und daraus die Messwerte mit ms:Messung, Gebäudeseiten,
 * Fenster, Räume usw. Was Python aus ifcopenshell liest (Gebäude, Geschosse, Container, Elevation, Namen), liest es hier aus dem
 * Faktengraphen (bot:hasStorey, bot:containsElement, ivhba:hoeheWelt, rdfs:label); nur die Reihenfolge der IfcBuilding in der Datei
 * kommt als Eingabe (gebaeude). Ohne DOM, Netz und fs; Comunica, Store und Funktionen werden übergeben.
 */
import { TERRAIN_DECKT_NICHT } from '../raster.ts';
import { extensionFunctions, laufe, regelnAusOntologie, type Engine, type Fabrik, type Quad, type RegelErgebnis, type Store, type Term } from '../rezepte/laeufer.ts';
import { jenseitsBaulinie, type Wert } from '../geo3d.ts';

/** geo3d-Funktion; darf ein Promise geben (z. B. Brücke zu Python im Test) */
export type MessFunktion = (...a: any[]) => Wert | Promise<Wert>;
import { ABFRAGEN, DARSTELLUNG_ABFRAGEN, MASSE, MASSE_TS, ONTO_ABFRAGEN, ONTO_ABFRAGEN_TS, PFX } from './abfragen.ts';
import { hangAusTin, imBebaubarenBereich, linieImRing } from './hangneigung.ts';
import { MESSPARAMETER } from '../messparameter-vorgabe.ts';

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#', RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const XSD = 'http://www.w3.org/2001/XMLSchema#', GEO = 'http://www.opengis.net/ont/geosparql#', SHN = 'http://www.w3.org/ns/shacl#';
const IVHB = 'https://w3id.org/ivhb#', IVHBA = 'https://w3id.org/ivhb/ableitung#', MS = 'https://w3id.org/ivhb/messdienst#';
const UNIT = 'http://qudt.org/vocab/unit/', PROV = 'http://www.w3.org/ns/prov#', BOT = 'https://w3id.org/bot#';
const BSDDP_LB = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/LoadBearing';
const IFC43 = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/', IFCP = 'https://w3id.org/ivhb/ifcp/', G3 = 'https://w3id.org/ivhb/geo3d#';

/** Comunica mit SELECT (queryBindings) und CONSTRUCT (queryQuads) */
export interface MessEngine extends Engine {
  queryBindings(q: string, ctx: Record<string, unknown>): Promise<{ toArray(): Promise<Array<{ get(v: string): Term | undefined }>> }>;
}
export interface MessFabrik extends Fabrik { blankNode(v?: string): Term }

export interface MessEingabe {
  engine: MessEngine;
  /** Faktengraph mit Geometrie (geo:asWKT), Kontext (Parzelle, Nachbarn, Linien, Bodenflächen) und Ontologie (wie ein.nt);
   *  die Regeln schreiben hinein */
  store: Store;
  df: MessFabrik;
  /** Ontologie für Regeln und Abfragen: ivhb.ttl + geo3d.ttl, mit ihren Präfixen */
  onto: Store;
  praefixe: Record<string, string>;
  /** geo3d-Funktionen je Name (src/geo3d.ts, fehlende von «TS: Messfunktionen»), für SPARQL */
  funktionen: Record<string, MessFunktion>;
  /** Funktionen, die Python direkt ruft (mitte2D, maxZ, enthaelt2D für den Kniestock, buendigLaenge für die Attika); sonst funktionen */
  direkt?: Record<string, MessFunktion>;
  /** massgebendes Terrain (TIN Z mit CRS) um die Umrisse der Baukörper; ohne: das Terrain im Store bleibt */
  /** Mit hoehenbezug (EPSG-IRI der Höhen) als ivhb:hoehenbezug am Terrainknoten */
  terrain?: (umrisse: string[]) => Promise<string | { tin: string; hoehenbezug?: string[] }>;
  /** Nachbargebäude als Quads (ivhba:AVGebaeude) zu den Umrissen der Baukörper, nach dem Terrain in den Store (K1b) */
  nachbarn?: (umrisse: string[]) => Promise<Quad[]>;
  /** IRIs der IfcBuilding in der Reihenfolge der IFC-Datei (Python: f.by_type); ohne: nach IRI sortiert */
  gebaeude?: string[];
  /** Stamm des Modells (ms:lauf_sparql_<modell>) */
  modell: string;
  /** weitere Angaben zum Lauf (ms:<k> "v"), z. B. commit, ifc, terrainQuelle */
  lauf?: Record<string, string>;
  /** Die Zone misst die Hangneigung über den bebaubaren Bereich (Messparameter «bebaubarer_bereich»); grundabstand ist der
   *  kleine Grundabstand der Zone (m). Ohne: über die ganze Parzelle */
  bebaubarerBereich?: { grundabstand: number; linie: string };
}

export type Zeile = Record<string, number | string | null>;
export interface Messgraph {
  quads: Quad[];
  /** Zählung wie messwerte_sparql (z) */
  zaehler: Record<string, number | number[] | string[]>;
  regeln: RegelErgebnis[];
  abfragen: Record<string, Zeile[]>;
  /** Funktionen, die fehlten (Name -> Anzahl); die Werte dazu fehlen im Messgraphen */
  fehlt: Record<string, number>;
  /** Gebäude (IRI), die das Terrain nicht deckt; ihre terrainabhängigen Masse sind nicht prüfbar (pruefen/leer.ts) */
  ohneTerrain: string[];
  /** Gebäude (IRI) ohne geschlossenen Umriss aus Aussenwänden, je Gebäude die Wände ohne IsExternal (Name) */
  ohneIsExternal: Array<[string, string[]]>;
  /** KOR.9 (David 15.12.): je Geschoss die Geschossfläche nach Geschosszuordnung und geometrisch (Gegencheck, ivhba:flaecheInnerhalbAussenwaendeGeometrisch) */
  azGegencheck?: Array<{ geschoss: string; name: string; zuordnung: number; geometrisch: number; geprueft: number; deckel: number | null; roh: number; ringOffen?: boolean }>;
  /** KOR.9: Baukörper (Schlüssel, IRI) ohne Seite, nur mit dem Ersatzabschnitt für den ganzen Umriss; dazu die Mindestlänge (m) */
  ohneSeiten?: { schluessel: string[]; mindestlaenge: number };   // Hinweis: Fassadenhöhe vom ganzen Umriss
  ms: { regeln: number; abfragen: number; schreiben: number };
}

/** Python round(x, n): Hälfte zur geraden Ziffer, auf dem exakten Binärwert */
export function pyRound(x: number, n: number): number {
  if (!Number.isFinite(x)) return x;
  const exakt = Math.abs(x).toFixed(Math.min(100, n + 60));
  const [g, f = ''] = exakt.split('.');
  const rest = f.slice(n);
  if (/^50*$/.test(rest)) {  // genau die Hälfte: zur geraden letzten Ziffer
    const k = BigInt(g + f.slice(0, n));
    const r = k % 2n === 0n ? k : k + 1n;
    const s = r.toString().padStart(n + 1, '0');
    return Math.sign(x) * Number(n ? s.slice(0, -n) + '.' + s.slice(-n) : s);
  }
  return Number(x.toFixed(n));
}

/** messdienst.ausgabe._dec: auf 1 mm, Hälfte nach oben (wie früher alsIstWert im Viewer), drei Stellen */
export function dec(x: number): string {
  return (Math.floor(x / 0.001 + 0.5) / 1000).toFixed(3);
}

/** Zahl aus einem Literal wie Python float() (INF, -INF, NaN, 1.5E0) */
const zahl = (s: string): number => (s === 'INF' || s === '+INF' ? Infinity : s === '-INF' ? -Infinity : s === 'NaN' ? NaN : Number(s));

const DCT = 'http://purl.org/dc/terms/';   // dct:identifier der Parzelle (EGRID)

export async function messe(e: MessEingabe): Promise<Messgraph> {
  const { df, store } = e;
  const N = (v: string) => df.namedNode(v);
  const L = (v: string, dt?: string) => (dt ? df.literal(v, N(dt)) : df.literal(v));
  const fehlt: Record<string, number> = {};
  const praefixe = { ...e.praefixe, ...PFX };
  const PF = Object.entries(praefixe).map(([p, n]) => `PREFIX ${p}: <${n}>\n`).join('');
  // Melden, wenn eine Funktion ausserhalb des Terrains misst (Fehler = kein Wert); die Höhenlinie lässt solche Punkte weg
  let nichtGedeckt = false;
  const funktionen = Object.fromEntries(Object.entries(e.funktionen).map(([k, f]) => [k, (...a: never[]) => {
    try { return f(...a); } catch (x) { if ((x as Error).message === TERRAIN_DECKT_NICHT) nichtGedeckt = true; throw x; }
  }])) as typeof e.funktionen;
  const ext = extensionFunctions(df, funktionen);
  const objekte = (s: string | Term, p: string) => [...store.match(typeof s === 'string' ? N(s) : s, N(p), null)].map((q) => q.object);
  const subjekte = (p: string, o: Term) => [...store.match(null, N(p), o)].map((q) => q.subject);
  const eins = (s: string | Term, p: string) => objekte(s, p)[0];
  const einsOnto = (s: string, p: string) => [...e.onto.match(N(s), N(p), null)][0]?.object;

  // 1. Regeln, dazwischen das Terrain (geo3d.terrain_alti05)
  const t0 = performance.now();
  const regeln = regelnAusOntologie(e.onto, e.praefixe, [...MASSE, ...MASSE_TS]);
  const haken = async (st: Store) => {
    if (!e.terrain && !e.nachbarn) return;
    // § 2c ABV: der endgültige Umriss braucht das Terrain; geholt wird es über den vorläufigen Umriss (alle Aussenwände)
    const vorl = [...st.match(null, N(G3 + 'umrissVorlaeufig'), null)].map((q) => q.object.value);
    const umr = vorl.length ? vorl : [...st.match(null, N(G3 + 'umriss'), null)].filter((q) => [...st.match(q.subject, N(RDF + 'type'), N(G3 + 'Baukoerper'))].length)
      .map((q) => q.object.value);
    // auch ohne Umriss gefragt: der Rückruf meldet dann «leer» mit Grund (r3), statt dass die Nachbarn still fehlen
    if (e.nachbarn) for (const q of await e.nachbarn(umr)) st.addQuad(q as never);
    if (!e.terrain) return;
    if (!umr.length) throw new Error('kein Terrain: kein Baukörper');
    const tr = await e.terrain(umr);
    const tin = typeof tr === 'string' ? tr : tr.tin;
    for (const t of subjekte(RDF + 'type', N(IVHBA + 'Terrainquelle'))) {
      for (const g of objekte(t, GEO + 'hasGeometry')) for (const q of [...st.match(g, N(GEO + 'asWKT'), null)]) st.removeQuad(q);
    }
    const t = N('urn:terrain:proben'), gt = N('urn:terrain:proben:geometrie');
    st.addQuad(df.quad(t, N(RDF + 'type'), N(IVHBA + 'Terrainquelle')));
    st.addQuad(df.quad(t, N(GEO + 'hasGeometry'), gt));
    st.addQuad(df.quad(gt, N(GEO + 'asWKT'), L(tin, GEO + 'wktLiteral')));
    // Das WKT bleibt EPSG 2056 (wkt.ts schreibt abgeleitete Geometrien mit 2056; ein zusammengesetztes CRS ginge
    // dort verloren), der Höhenbezug steht als ivhb:hoehenbezug am Terrain, wenn bekannt (live: aus den Kacheln)
    if (typeof tr !== 'string') for (const h of tr.hoehenbezug ?? []) st.addQuad(df.quad(t, N(IVHB + 'hoehenbezug'), N(h)));
  };
  const erg = await laufe({ engine: e.engine, store, df, regeln, funktionen: ext, haken });
  const t1 = performance.now();

  // 2. Abfragen (Zeilen wie geo3d._oxigraph_lauf: Zahlen als float, sonst der Wert, ungebunden None); die SELECTs der Masse aus der
  //    Ontologie wie geo3d.onto_abfrage (ivhb:<mass> ivhba:geo3d/ivhba:regel/sh:select)
  const texte: Record<string, string> = Object.fromEntries(Object.entries(ABFRAGEN).map(([k, v]) => [k.toLowerCase(), v]));
  for (const [k, mass] of Object.entries({ ...ONTO_ABFRAGEN, ...ONTO_ABFRAGEN_TS })) {
    const m = einsOnto(IVHB + mass, IVHBA + 'geo3d');
    const r = m && [...e.onto.match(m, N(IVHBA + 'regel'), null)][0]?.object;
    const q = r && [...e.onto.match(r, N(SHN + 'select'), null)][0]?.object;
    if (!q) throw new Error(`Ontologie ohne geo3d-Abfrage für ivhb:${mass}`);
    texte[k] = q.value;
  }
  // Nur Darstellung (TS)
  for (const [k, v] of Object.entries(DARSTELLUNG_ABFRAGEN)) texte[k.toLowerCase()] = v;
  const R: Record<string, Zeile[]> = {};
  for (const [k, text] of Object.entries(texte)) {
    const auswahl = projektion(text);
    const b = await (await e.engine.queryBindings(PF + text, { sources: [store], extensionFunctions: ext })).toArray();
    R[k] = b.map((x) => {
      const z: Zeile = {};
      for (const v of auswahl) {
        const t = x.get(v);
        z[v] = !t ? null : t.termType === 'Literal' && /(double|decimal|integer)$/.test(t.datatype?.value ?? '') ? zahl(t.value) : t.value;
      }
      return z;
    });
  }
  const t2 = performance.now();

  // 3. Messgraph schreiben
  const quads: Quad[] = [];
  const gesehen = new Set<string>();
  const schl = (t: Term) => `${t.termType}|${t.value}|${t.datatype?.value ?? ''}|${t.language ?? ''}`;
  const add = (s: Term, p: Term, o: Term) => {
    const k = schl(s) + '\u0000' + schl(p) + '\u0000' + schl(o);
    if (gesehen.has(k)) return;
    gesehen.add(k); quads.push(df.quad(s, p, o));
  };
  const hat = (s: Term, p: Term, o: Term) => gesehen.has(schl(s) + '\u0000' + schl(p) + '\u0000' + schl(o));
  // HZU.1: Hinweis der Messung mit Zuordnung zu Prüfgrössen (Anzeige), wie der Regellauf sie an die Hinweise der Regeln hängt
  let hzn = 0;
  const hinweisZu = (s: Term, text: string, zu: string[]) => {
    const t = L(text);
    if (hat(s, N(IVHBA + 'hinweis'), t)) return;
    add(s, N(IVHBA + 'hinweis'), t);
    const n = N(`urn:hinweiszu:m:${hzn++}`);
    add(n, N(IVHBA + 'hinweisFokus'), s); add(n, N(IVHBA + 'hinweisText'), t);
    for (const z of zu) add(n, N(IVHBA + 'hinweisZu'), N(IVHB + z));
  };
  const D = (x: number) => L(dec(x), XSD + 'decimal');
  const B = (b: boolean) => L(String(b), XSD + 'boolean');
  const lauf = N(MS + 'lauf_sparql_' + e.modell);
  add(lauf, N(RDF + 'type'), N(PROV + 'Activity'));
  for (const [k, v] of Object.entries({ werkzeug: 'pakete/baurecht/src/messen (TS, Comunica, Regeln ivhb.ttl)', ...e.lauf })) add(lauf, N(MS + k), L(v));
  // Die Rohfakten der Umgebung stehen auch im Messgraphen (wie avg + bl in Python)
  for (const art of ['AVGebaeude', 'Verkehrsbaulinie', 'WaldabstandslinieGis', 'Waldgrenze', 'GewaesserabstandslinieGis', 'Strassengebiet']) {
    for (const n of subjekte(RDF + 'type', N(IVHBA + art))) {
      add(n, N(RDF + 'type'), N(IVHBA + art));
      for (const g of objekte(n, GEO + 'hasGeometry')) {
        add(n, N(GEO + 'hasGeometry'), g);
        for (const w of objekte(g, GEO + 'asWKT')) add(g, N(GEO + 'asWKT'), w);
      }
      if (art === 'AVGebaeude' || art === 'Strassengebiet') for (const l of objekte(n, RDFS + 'label')) add(n, N(RDFS + 'label'), l);
    }
  }
  // Die Parzelle über ihre Klasse (IRI urn:egrid:<EGRID> oder ohne EGRID urn:parzelle:eigene); mit EGRID stehen Klasse und
  // Kennung im Messgraphen, damit pruefEingang (za.ts) sie dort findet
  for (const pz of subjekte(RDF + 'type', N(IVHBA + 'AVParzelle'))) {
    if (pz.value !== 'urn:parzelle:eigene') {
      add(pz, N(RDF + 'type'), N(IVHBA + 'AVParzelle'));
      for (const k of objekte(pz, DCT + 'identifier')) add(pz, N(DCT + 'identifier'), k);
    }
    for (const p of ['ohneWaldabstandslinie', 'ohneGewaesserabstandslinie']) for (const o of objekte(pz, IVHBA + p)) add(pz, N(IVHBA + p), o);
  }
  // Der Höhenbezug des Terrains (nur wenn bekannt) auch im Messgraphen
  for (const t of subjekte(RDF + 'type', N(IVHBA + 'Terrainquelle'))) for (const h of objekte(t, IVHB + 'hoehenbezug')) add(t, N(IVHB + 'hoehenbezug'), h);
  add(lauf, N(PROV + 'endedAtTime'), L(new Date().toISOString().replace(/\.\d+Z$/, '+00:00'), XSD + 'dateTime'));

  type Extra = Record<string, Term | string | number | null | undefined | Array<Term | string | number | null | undefined>>;
  const extraTerm = (x: Term | string | number): Term => (typeof x === 'string' ? L(x) : typeof x === 'number' ? D(x) : x);
  const wert = (s: Term, mass: string, w: number | string | null | undefined, einheit = UNIT + 'M', extra: Extra = {}): number => {
    if (w === null || w === undefined) return 0;
    const v = typeof w === 'number' ? w : zahl(w);
    add(s, N(mass), D(v));
    const m = df.blankNode();
    add(s, N(MS + 'messung'), m);
    add(m, N(RDF + 'type'), N(MS + 'Messung')); add(m, N(MS + 'groesse'), N(mass)); add(m, N(MS + 'wert'), D(v));
    add(m, N(MS + 'einheit'), N(einheit)); add(m, N(PROV + 'wasGeneratedBy'), lauf);
    for (const [k, x] of Object.entries(extra)) for (const y of Array.isArray(x) ? x : [x]) if (y !== null && y !== undefined) add(m, N(MS + k), extraTerm(y));
    return 1;
  };
  const winkel = (s: Term, ziel: Term, w: number | string | null | undefined, extra: Extra = {}): number => {
    if (w === null || w === undefined) return 0;
    const v = typeof w === 'number' ? w : zahl(w);
    add(s, N(IVHB + 'winkelZu'), ziel);
    const a = df.blankNode();
    add(a, N(RDF + 'type'), N(RDF + 'Statement')); add(a, N(RDF + 'subject'), s); add(a, N(RDF + 'predicate'), N(IVHB + 'winkelZu'));
    add(a, N(RDF + 'object'), ziel); add(a, N(RDF + 'value'), D(v));
    const m = df.blankNode();
    add(s, N(MS + 'messung'), m);
    add(m, N(RDF + 'type'), N(MS + 'Messung')); add(m, N(MS + 'groesse'), N(IVHB + 'winkelZu')); add(m, N(MS + 'zu'), ziel);
    add(m, N(MS + 'wert'), D(v)); add(m, N(MS + 'einheit'), N(UNIT + 'DEG')); add(m, N(PROV + 'wasGeneratedBy'), lauf);
    for (const [k, x] of Object.entries(extra)) for (const y of Array.isArray(x) ? x : [x]) if (y !== null && y !== undefined) add(m, N(MS + k), extraTerm(y));
    return 1;
  };
  const z: Record<string, number> = {};
  const zz = (k: string, n: number | boolean) => { z[k] = (z[k] ?? 0) + Number(n); };
  const ohneSchluessel: Array<number | string> = [];
  const s = (x: Zeile, k: string) => (x[k] === null || x[k] === undefined ? null : String(x[k]));

  for (const x of R.lichte) {
    zz('lichteHoehe', wert(N(s(x, 'r')!), IVHB + 'lichteHoehe', x.h, undefined, { maximum: x.hmax as number | null }));
    zz('lichteHoeheHalbeFlaeche', wert(N(s(x, 'r')!), IVHB + 'lichteHoeheHalbeFlaeche', x.hh));
    zz('raumUnterDecke', wert(N(s(x, 'r')!), IVHBA + 'raumUnterDecke', x.ud));   // RH.1: Raumkörper endet unter der Decke (nur über der Toleranz)
    // H1: Decke nicht überall gefunden: nur die Untergrenze (Rechnen_LichteHoeheUntergrenze vergleicht sie mit dem Grenzwert)
    zz('lichteHoeheMindestens', wert(N(s(x, 'r')!), IVHBA + 'lichteHoeheMindestens', x.hu));
    zz('lichteHoeheHalbeFlaecheMindestens', wert(N(s(x, 'r')!), IVHBA + 'lichteHoeheHalbeFlaecheMindestens', x.hhu));
  }
  interface Koerper { nr: number; quelle: string | null; daecher: string[]; zb: string; ab: string | null; sd: string | null; dn: number | string | null }
  const koerper = new Map<string, Koerper>();
  for (const x of R.koerper) {
    const k0 = s(x, 'k')!;
    if (!koerper.has(k0)) koerper.set(k0, { nr: Math.trunc(Number(x.nr)), quelle: s(x, 'quelle'), daecher: [], zb: s(x, 'zb')!, ab: s(x, 'ab'), sd: s(x, 'sd'), dn: x.dn ?? null });
    if (x.d) koerper.get(k0)!.daecher.push(String(x.d).slice(String(x.d).lastIndexOf(':') + 1));
  }
  z.baukoerper = koerper.size;
  const nachK = (rows: Zeile[], f: (x: Zeile) => unknown) => new Map(rows.map((x) => [s(x, 'k')!, f(x)]));
  const gesamt = nachK(R.gesamt, (x) => x.h), laenge = nachK(R.laenge, (x) => x.h), breite = nachK(R.breite, (x) => x.h);
  const gesamtlaenge = nachK(R.gesamtlaenge, (x) => x.h);   // nur Baukörper einer Gruppe zusammengebauter
  const gewaesserraum = nachK(R.gewaesserraum, (x) => x.h);   // ERS.2: nur wo ein Gewässerraum in den Daten liegt
  const gewaesserraumFlaeche = nachK(R.gewaesserraum, (x) => x.flaeche);
  const fassade = nachK(R.fassade.filter((x) => x.art === 'traufseitig'), (x) => x.h1mm);
  const knie = nachK(R.kniestock, (x) => x) as Map<string, Zeile>;
  const grundfl = nachK(R.grundfl, (x) => x.h), ueberragen = nachK(R.ueberragen, (x) => x.h);
  const anstrasse = new Map(R.anstrasse.map((x) => [s(x, 's')!, x.an === 'true']));
  const vorbaulinie = new Set(R.vorbaulinie.filter((x) => x.an === 'true').map((x) => s(x, 's')!));   // nur «wahr»
  const first = nachK(R.first, (x) => x) as Map<string, Zeile>;
  const absturz = new Map<string, Zeile[]>();
  for (const x of R.absturz) (absturz.get(s(x, 's')!) ?? absturz.set(s(x, 's')!, []).get(s(x, 's')!)!).push(x);
  const ziele: Array<[Term, string]> = [];
  const schluessel = new Map<string, Term>();
  const gabst = new Map<string, number>(), gzu = new Map<string, string>();
  for (const x of [...R.gebaeudeabstand].sort((a, b) => (s(a, 's')! < s(b, 's')! ? -1 : s(a, 's')! > s(b, 's')! ? 1 : Number(a.h) - Number(b.h) || (s(a, 'n')! < s(b, 'n')! ? -1 : s(a, 'n')! > s(b, 'n')! ? 1 : 0)))) {
    if (!gabst.has(s(x, 's')!)) { gabst.set(s(x, 's')!, Number(x.h)); gzu.set(s(x, 's')!, s(x, 'n')!); }
  }
  const seiten = new Map<string, Zeile[]>();
  for (const x of R.seiten) (seiten.get(s(x, 'k')!) ?? seiten.set(s(x, 'k')!, []).get(s(x, 'k')!)!).push(x);
  // KOR.9 (David 15.12.): Baukörper ohne Seite ab ivhba:MP_Seite_Mindestlaenge (z. B. ein Kreis aus kurzen Kanten): die Rezepte messen dann alle
  //   Kanten (ivhba:giebelseiteRezept); hier werden sie ein Fassadenabschnitt <Baukörper>:umriss für den ganzen Umriss. Fassadenhöhe: die höchste
  //   Stelle; Grenz- und Gebäudeabstand und die übrigen Abstände: der kleinste Wert der Kanten. Hinweis in src/pruefen/leer.ts.
  const minlen = zahl(einsOnto(IVHBA + 'MP_Seite_Mindestlaenge', IVHB + 'wert')!.value);
  const kurz = new Map<string, Zeile[]>();
  for (const [k0, zs] of [...seiten]) if (zs.every((x) => Number(x.len) < minlen)) { kurz.set(k0, zs); seiten.delete(k0); }
  const ersatz = new Map<string, string>();   // Kante -> Ersatzabschnitt
  const ohneSeiten: string[] = [];
  for (const [k0, zs] of kurz) for (const x of zs) ersatz.set(s(x, 's')!, k0 + ':umriss');
  for (const [kante, ei] of ersatz) if (gabst.has(kante) && (!gabst.has(ei) || gabst.get(kante)! < gabst.get(ei)!)) { gabst.set(ei, gabst.get(kante)!); gzu.set(ei, gzu.get(kante)!); }

  // Struktur aus dem Faktengraphen statt ifcopenshell
  const vomTyp = (t: string) => subjekte(RDF + 'type', N(t)).map((x) => x.value);   // Begriff statt IFC-Klasse
  const istGebaeude = new Set(vomTyp(BOT + 'Building'));
  const gebaeude = e.gebaeude ?? [...istGebaeude].sort();
  const geschosse = vomTyp(BOT + 'Storey');
  const aggregat = (st: string) => { const b = subjekte(BOT + 'hasStorey', N(st)).map((t) => t.value); return b.find((x) => istGebaeude.has(x)) ?? b[0] ?? null; };
  const container = (el: string) => subjekte(BOT + 'containsElement', N(el)).map((t) => t.value)[0] ?? null;
  for (const b of gebaeude) for (const l of objekte(b, RDFS + 'label')) add(N(b), N(RDFS + 'label'), l);
  for (const st of geschosse) {
    const b = aggregat(st);
    add(N(st), N(RDF + 'type'), N(BOT + 'Storey'));
    for (const l of objekte(st, RDFS + 'label')) add(N(st), N(RDFS + 'label'), l);
    if (b !== null && istGebaeude.has(b)) add(N(b), N(BOT + 'hasStorey'), N(st));
  }
  const stGeb = new Map<string, string>();
  for (const st of geschosse) { const b = aggregat(st); if (b !== null && istGebaeude.has(b)) stGeb.set(st, b); }
  // KOR.4 (David 11.12.): die Höhe aus der Platzierung (ivhba:hoeheWelt, Landeshöhe), nicht das Attribut Elevation
  const elevation = (st: string) => { const v = eins(st, IVHBA + 'hoeheWelt'); return v ? zahl(v.value) || 0 : 0; };
  const oberstes = new Map<string, [number, string]>();
  for (const st of geschosse) {
    const b = stGeb.get(st);
    if (b !== undefined && (!oberstes.has(b) || elevation(st) > oberstes.get(b)![0])) oberstes.set(b, [elevation(st), st]);
  }
  const attika = new Map<string, string[]>();
  for (const x of R.ruecksprung) {
    const st = s(x, 'st')!;
    if (x.fl === 'true' && x.oben && stGeb.has(st) && oberstes.get(stGeb.get(st)!)![1] === st) (attika.get(stGeb.get(st)!) ?? attika.set(stGeb.get(st)!, []).get(stGeb.get(st)!)!).push(String(x.oben));
  }
  const tolAb = zahl(einsOnto(IVHBA + 'MP_Attika_Buendig', IVHB + 'wert')!.value);
  // Linien-Eigenschaften aus der Ontologie (ivhba:linieVon -> Mass); je Mass die Spalte ?linie seiner Abfrage
  const linienEigenschaften = [...e.onto.match(null, N(IVHBA + 'linieVon'), null)].map((q) => [q.subject.value, q.object.value] as const);
  const linienNamen = [...new Set(linienEigenschaften.map(([p]) => p))];   // eine Linie kann zu zwei Massen gehören
  const zuMass = (art: string, mass: string) => [...new Set([...e.onto.match(null, N(IVHBA + art), N(mass))].map((q) => q.subject.value))];
  // Je Überschreitung (ivhb:ueberschreitungVon) ihr Seitenmass und dessen Linien
  const ueberschreitungen = [...e.onto.match(null, N(IVHB + 'ueberschreitungVon'), null)].map((q) => [q.object.value, zuMass('linieVon', q.subject.value)] as const);
  const linienJeMass = Object.entries({ ...ONTO_ABFRAGEN, ...ONTO_ABFRAGEN_TS }).filter(([k]) => k !== 'kniestock' && k !== 'ugausragung').flatMap(([k, mass]) => linienEigenschaften.filter(([, m]) => m === IVHB + mass)
    .map(([p]) => [p, new Map(R[k].filter((z) => z.linie !== null && z.linie !== undefined).map((z) => [String(z.k), String(z.linie)]))] as const));
  const direkt = e.direkt ?? e.funktionen;
  const ruf = async (name: string, ...a: unknown[]): Promise<Wert | undefined> => {
    const f = direkt[name];
    if (!f) { fehlt[name] = (fehlt[name] ?? 0) + 1; return undefined; }
    return await f(...a);
  };
  const ifc = (gid: string) => N('urn:ifc:' + gid);

  // Ein Baukörper aus der Fassadenflucht gehört zum IfcBuilding, dessen Aussenwände (IsExternal wahr) mehrheitlich mit ihrer Mitte in
  //   seinem Umriss liegen.
  //   Ein Gebäude bekommt höchstens einen Baukörper aus der Fassadenflucht; ohne Zuordnung bleibt Baukörper 1 bei gebaeude[0] wie bisher.
  const ISEXT = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/IsExternal';
  const waende = [...new Set([IFC43 + 'IfcWall', IFC43 + 'IfcCurtainWall'].flatMap((t) => subjekte(RDF + 'type', N(t)).map((x) => x.value)))].sort();
  const gebaeudeDes = (el: string) => {
    let c: string | null = container(el);
    if (c === null) { const teilVon = subjekte(BOT + 'hasSubElement', N(el)).map((t) => t.value)[0]; c = teilVon ? container(teilVon) : null; }
    const b = c !== null ? aggregat(c) : null;
    return b !== null && istGebaeude.has(b) ? b : null;
  };
  const wandMitte = new Map<string, Wert | undefined>();
  for (const w of waende) {
    if (objekte(w, ISEXT)[0]?.value !== 'true' || gebaeudeDes(w) === null) continue;
    const wkt = objekte(w, GEO + 'hasGeometry').flatMap((g) => objekte(g, GEO + 'asWKT'))[0];
    if (wkt) wandMitte.set(w, await ruf('mitte2D', wkt.value));
  }
  const fluchtGebaeude = new Map<string, string>();
  // KOR.7 (David 15.12.): ein weiterer Baukörper aus Aussenwänden in einem Gebäude, das schon einen hat, ist ein eigener Baukörper
  //   (getrennt im 3D; was sich berührt, vereinigt schon geo3d:aussenRingeVerbunden): [Gebäude, erste Wand] als Schlüssel wie die Dachprojektion
  const zweiterKoerper = new Map<string, [string, string]>();
  for (const [kiri, k] of [...koerper].sort((a, b) => a[1].nr - b[1].nr)) {
    const u = objekte(kiri, G3 + 'umriss')[0]?.value;
    if (k.quelle === 'Dachprojektion' || !u) continue;
    const stimmen = new Map<string, number>(), drin: string[] = [];
    for (const [w, m] of wandMitte) if (m !== undefined && (await ruf('enthaelt2D', u, m)) === true) { stimmen.set(gebaeudeDes(w)!, (stimmen.get(gebaeudeDes(w)!) ?? 0) + 1); drin.push(w); }
    const best = [...stimmen].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
    if (best !== undefined && ![...fluchtGebaeude.values()].includes(best)) fluchtGebaeude.set(kiri, best);
    else if (best !== undefined) zweiterKoerper.set(kiri, [best, drin.filter((w) => gebaeudeDes(w) === best).sort()[0]]);
  }
  const nr1 = [...koerper].find(([kiri, k]) => k.quelle !== 'Dachprojektion' && k.nr === 1 && !fluchtGebaeude.has(kiri))?.[0];
  if (nr1 !== undefined && gebaeude.length && ![...fluchtGebaeude.values()].includes(gebaeude[0])) fluchtGebaeude.set(nr1, gebaeude[0]);   // wie bisher
  const fluchtVon = new Map([...fluchtGebaeude].map(([kiri, b]) => [b, kiri]));
  // Stehen an einem Gebäude Wände ohne IsExternal und hat es keinen Baukörper aus der Fassadenflucht, oder einen ohne Seiten
  //   (Umriss offen, z. B. vier Wände einer Seite ohne IsExternal), ist der Umriss nicht geschlossen. Dann kein Baukörper und keine
  //   Ersatz-Dachprojektion, die die Ontologie nur für Nebenbauten vorsieht (messung.ttl: Dachelemente ausserhalb
  //   der Fassadenflucht; erkennung.ttl erk_Aussenwand «Ohne IsExternal keine Aussenwand», Pflichtangabe), sondern R3 (pruefen/leer.ts).
  const ohneIsExternal = new Map<string, string[]>();
  for (const w of waende) {
    const b = gebaeudeDes(w);
    if (b === null || objekte(w, ISEXT).length) continue;
    const kf = fluchtVon.get(b);
    if (kf !== undefined && (seiten.get(kf) ?? []).length) continue;
    (ohneIsExternal.get(b) ?? ohneIsExternal.set(b, []).get(b)!).push(objekte(w, RDFS + 'label')[0]?.value ?? w);
  }

  const gebaeudeVon: Array<[string, string]> = [];
  for (const [kiri, k] of [...koerper].sort((a, b) => a[1].nr - b[1].nr)) {
    let sk: Term, extra: Extra, bg: string | null;
    if (k.quelle === 'Dachprojektion') {
      const d = [...new Set(k.daecher)].sort();
      sk = ifc(d[0]); extra = { umrissQuelle: 'Dachprojektion', dachElement: d.map(ifc) };
      const c = container('urn:ifc:' + d[0]);
      bg = c !== null ? aggregat(c) : null;
      if (bg !== null && ohneIsExternal.has(bg)) { ohneSchluessel.push(k.nr); continue; }
      if (bg !== null && istGebaeude.has(bg) && bg !== sk.value) add(N(bg), N(BOT + 'hasElement'), sk);
    } else if (fluchtGebaeude.has(kiri) && !ohneIsExternal.has(fluchtGebaeude.get(kiri)!)) {
      sk = N(fluchtGebaeude.get(kiri)!); extra = { umrissQuelle: 'Aussenwände' }; bg = null;
    } else if (zweiterKoerper.has(kiri) && !ohneIsExternal.has(zweiterKoerper.get(kiri)![0])) {
      const [bz, w0] = zweiterKoerper.get(kiri)!;
      sk = N(w0); extra = { umrissQuelle: 'Aussenwände' }; bg = bz;
      add(N(bz), N(BOT + 'hasElement'), sk);
    } else { ohneSchluessel.push(k.nr); continue; }
    extra.baukoerper = String(k.nr);
    gebaeudeVon.push([kiri, sk.value]);
    if (k.ab !== null) {
      if (k.ab === 'true') add(sk, N(RDF + 'type'), N(IVHB + 'Anbaute'));
      zz('Anbaute', k.ab === 'true');
    }
    for (const [p, l] of linienJeMass) if (l.has(kiri)) add(sk, N(p), L(l.get(kiri)!, GEO + 'wktLiteral'));
    // LEN.2: das Rechteck der Gebäudelänge und -breite; das der Gesamtlänge nur am ersten Baukörper der Gruppe (Spalte ?flaeche)
    for (const [k, mass] of [['laenge', 'gebaeudeLaenge'], ['gesamtlaenge', 'gesamtLaenge']] as const) {
      const fl = R[k].find((z) => String(z.k) === kiri)?.flaeche;
      if (fl) for (const p of zuMass('flaecheVon', IVHB + mass)) add(sk, N(p), L(String(fl), GEO + 'wktLiteral'));
    }
    if (k.dn !== null) for (const p of zuMass('elementVon', IVHB + 'dachNeigung')) for (const d of objekte(kiri, G3 + 'dach')) add(sk, N(p), d);
    // Dachregel (IDS 09): trägt kein gezähltes Dachelement LoadBearing = wahr (Pset_SlabCommon), zählen alle; der Hinweis
    //   nennt sie (Text wie ivhba:hinweis an ivhb:Dachkonstruktion) und einen eigenen Satz, in dem LoadBearing stattdessen steht
    const dach = objekte(kiri, G3 + 'dach');
    if (dach.length && !dach.some((e) => objekte(e, BSDDP_LB).some((v) => v.value === 'true'))) {
      const name = (e: Term) => `${objekte(e, RDFS + 'label')[0]?.value ?? 'ohne Name'} (${e.value})`;
      const saetze = [...new Set(dach.flatMap((e) => [...store.match(e, null, null)].map((q) => q.predicate.value)
        .filter((p) => p.startsWith(IFCP) && p.endsWith('.LoadBearing')).map((p) => decodeURIComponent(p.slice(IFCP.length, -'.LoadBearing'.length)))))].sort();
      hinweisZu(sk, `Kein Dachelement mit LoadBearing = wahr: alle Dachelemente zählen zur Dachkonstruktion: ${dach.map(name).sort().join(', ')}`
        + (saetze.length ? `. LoadBearing in ${saetze.join(', ')} gefunden, erwartet in Pset_SlabCommon` : ''), ['gesamtHoehe', 'fassadenHoehe']);
    }
    const w = (m: unknown) => m as number | null | undefined;
    zz('fassadenHoehe', wert(sk, IVHB + 'fassadenHoehe', w(fassade.get(kiri)), undefined, extra));
    zz('gesamtHoehe', wert(sk, IVHB + 'gesamtHoehe', w(gesamt.get(kiri)), undefined, extra));
    zz('gebaeudeLaenge', wert(sk, IVHB + 'gebaeudeLaenge', w(laenge.get(kiri)), undefined, extra));
    zz('gebaeudeBreite', wert(sk, IVHB + 'gebaeudeBreite', w(breite.get(kiri)), undefined, extra));
    if (gesamtlaenge.has(kiri)) zz('gesamtLaenge', wert(sk, IVHB + 'gesamtLaenge', w(gesamtlaenge.get(kiri)), undefined, extra));
    if (gewaesserraum.has(kiri)) zz('gewaesserraumUeberschneidung', wert(sk, IVHB + 'gewaesserraumUeberschneidung', w(gewaesserraum.get(kiri)), UNIT + 'M2', extra));
    // TF.3: die Fläche im Gewässerraum als Messfläche am Gebäude (Anzeige im 3D), nur wenn sie grösser als 0 ist
    for (const p of zuMass('flaecheVon', IVHBA + 'grenzUeberschreitung')) for (const o of objekte(kiri, p)) add(sk, N(p), o);   // TF.3: Fläche ausserhalb der Parzelle
    // BL.2: Teil des Grundrisses in der nicht bebaubaren Fläche (Baulinie, Wald-, Gewässerabstandslinie), nur Anzeige
    for (const m of ['baulinienUeberschreitung', 'waldabstandslinienUeberschreitung', 'gewaesserabstandslinienUeberschreitung'])
      for (const p of zuMass('flaecheVon', IVHB + m)) for (const o of objekte(kiri, p)) add(sk, N(p), o);
    const grf = gewaesserraumFlaeche.get(kiri);
    if (Number(gewaesserraum.get(kiri)) > 0 && grf && !String(grf).includes('EMPTY')) for (const p of zuMass('flaecheVon', IVHB + 'gewaesserraumUeberschneidung')) add(sk, N(p), L(String(grf), GEO + 'wktLiteral'));
    zz('grundflaeche', wert(sk, IVHB + 'grundflaeche', w(grundfl.get(kiri)), UNIT + 'M2', extra));
    zz('terrainUeberragen', wert(sk, IVHB + 'terrainUeberragen', w(ueberragen.get(kiri)), undefined, extra));
    const fr = first.get(kiri);
    if (fr !== undefined) {
      const da = (v: unknown) => v !== null && v !== undefined;
      const r1 = da(fr.fd) ? fr.fd : fr.la;
      zz('firstRichtung', wert(sk, IVHB + 'firstRichtung', r1 as number, UNIT + 'DEG', { quelle: da(fr.fd) ? 'Dach' : 'Längsachse', ...extra }));
      zz('firstAusDach', da(fr.fd));
      const hw = [fr.w0, fr.w90].filter(da).map(Number);
      const bezuege: Array<[string, unknown, Extra]> = [
        ['Parzellengrenze', fr.wg, {}],
        ['Strasse', da(fr.wl) ? fr.wl : fr.ws, { bezug: da(fr.wl) ? 'Verkehrsbaulinie' : 'Strassengebiet' }],
        ['Himmelsrichtung', hw.length ? Math.min(...hw) : null, {}],
        ['Hoehenlinie', fr.wh, {}],
      ];
      for (const [bez, wv, ex] of bezuege) zz('winkelZu_' + bez, winkel(sk, N(IVHB + 'Bezug_' + bez), wv as number | null, { ...ex, ...extra }));
    }
    if (k.sd !== null) { add(sk, N(IVHB + 'schraegdach'), B(k.sd === 'true')); zz('schraegdach', k.sd === 'true'); }
    zz('dachNeigung', wert(sk, IVHB + 'dachNeigung', k.dn as number | null, UNIT + 'DEG', extra));
    for (const x of seiten.get(kiri) ?? []) {
      const si = N(s(x, 's')!);
      const sx: Extra = { baukoerper: String(k.nr), seite: String(Math.trunc(Number(x.nr))) };
      add(si, N(RDF + 'type'), N(IVHB + 'Fassadenabschnitt'));
      add(si, N(IVHB + 'seiteVon'), sk);
      add(si, N(IVHB + 'fassadenLaenge'), D(pyRound(Number(x.len), 2)));
      add(si, N(IVHB + 'azimut'), D(pyRound(Number(x.az), 1)));
      add(si, N(IVHB + 'giebelseite'), B(x.gs === 'true'));
      add(si, N(IVHB + 'anliegend'), B(x.an === 'true'));
      if (anstrasse.has(si.value)) { add(si, N(IVHB + 'grenzeAnStrasse'), B(anstrasse.get(si.value)!)); zz('grenzeAnStrasse', anstrasse.get(si.value)!); }
      if (vorbaulinie.has(si.value)) { add(si, N(IVHB + 'baulinieVorSeite'), B(true)); zz('baulinieVorSeite', true); }
      zz('anliegend', x.an === 'true');
      add(si, N(GEO + 'asWKT'), L(String(x.sw), GEO + 'wktLiteral'));
      for (const p of linienNamen) for (const o of objekte(si, p)) add(si, N(p), o);
      for (const o of objekte(si, IVHBA + 'grenzUeberschreitung')) add(si, N(IVHBA + 'grenzUeberschreitung'), D(Number(o.value)));   // TF.3: Anzeige
      for (const p of zuMass('flaecheVon', IVHB + 'dachaufbautenAnteil')) for (const o of objekte(si, p)) add(si, N(p), o);
      // gezählte und nach Name ausgenommene Wände der Dachaufbauten (Hinweis_DachaufbautenWaende)
      for (const p of [IVHBA + 'dachaufbauWand', IVHBA + 'dachaufbauAusgenommen', IVHBA + 'dachaufbauPruefen', IVHBA + 'vorsprungElement'])   // KOR.4: dazu die Elemente der Vorsprünge, die ganz zählen
        for (const o of objekte(si, p)) { add(si, N(p), o); for (const l of objekte(o, RDFS + 'label')) add(o, N(RDFS + 'label'), l); }
      zz('fassadenHoeheSeite', wert(si, IVHB + 'fassadenHoehe', x.h, undefined, sx));
      for (const a of absturz.get(si.value) ?? []) {
        const ae = N(s(a, 'e')!);
        add(ae, N(IVHB + 'absturzsicherungAn'), si);
        wert(ae, IVHB + 'rueckversatz', a.r, undefined, sx);
        wert(ae, IVHB + 'oberkanteUeberFassadenlinie', a.h, undefined, sx);
        zz('absturzsicherung', 1);
      }
      const ob = [...(attika.get(sk.value) ?? []), ...(bg !== null && istGebaeude.has(bg) ? attika.get(bg) ?? [] : [])];
      if (ob.length) {
        const l: Array<Wert | undefined> = [];
        for (const o of ob) l.push(await ruf('buendigLaenge', String(x.sw), o, tolAb));
        if (l.every((v) => v !== undefined)) {
          const b = l.some((v) => Number(v) > 2 * tolAb);
          add(si, N(IVHB + 'attikaFassadenbuendig'), B(b)); zz('attikaFassadenbuendig', b);
        }
      }
      zz('grenzAbstand', wert(si, IVHB + 'grenzAbstand', x.ga, undefined, sx));
      zz('grenzAbstandLotrecht', wert(si, IVHBA + 'grenzAbstandLotrecht', x.gl, undefined, sx));   // Messwert der Messart lotrecht
      zz('grenzAbstandEcke', wert(si, IVHB + 'grenzAbstandEcke', x.ge, undefined, sx));   // GRZ.1: über die Gebäudeecke
      zz('gebaeudeAbstand', wert(si, IVHB + 'gebaeudeAbstand', gabst.get(si.value), undefined, sx));
      zz('dachaufbautenAnteil', wert(si, IVHB + 'dachaufbautenAnteil', x.da, UNIT + 'UNITLESS', sx));
      zz('dachaufbautenBreite', wert(si, IVHBA + 'dachaufbautenBreite', x.db, undefined, sx));
      zz('flachdachAufbautenAnteil', wert(si, IVHB + 'flachdachAufbautenAnteil', x.fa, UNIT + 'UNITLESS', sx));
      zz('flachdachAufbautenBreite', wert(si, IVHBA + 'flachdachAufbautenBreite', x.fb, undefined, sx));
      zz('vorsprung', wert(si, IVHBA + 'vorsprung', x.vor, undefined, sx));
      zz('vorsprungBreite', wert(si, IVHBA + 'vorsprungBreite', x.vbr, undefined, sx));
      zz('baulinienAbstand', wert(si, IVHB + 'baulinienAbstand', x.bl, undefined, sx));
      zz('strassenAbstand', wert(si, IVHB + 'strassenAbstand', x.sa, undefined, sx));
      zz('waldabstandslinienAbstand', wert(si, IVHB + 'waldabstandslinienAbstand', x.wal, undefined, sx));
      zz('gewaesserabstandslinienAbstand', wert(si, IVHB + 'gewaesserabstandslinienAbstand', x.gwl, undefined, sx));
      zz('waldAbstand', wert(si, IVHB + 'waldAbstand', x.wab, undefined, sx));
      // KOR.6: Giebelbreite (Bezug des Giebelzuschlags) und der Traufteil einer giebelseitigen Seite (ivhb:traufteilVon)
      const gb = eins(si, IVHB + 'giebelBreite');   // gerundet wie die Fassadenlänge: ohne Traufteil dieselbe Zahl
      if (gb) zz('giebelBreite', wert(si, IVHB + 'giebelBreite', pyRound(Number(gb.value), 2), undefined, sx));
      for (const ti of subjekte(IVHB + 'traufteilVon', si)) {
        const tx: Extra = { ...sx, teil: 'Traufteil' };
        add(ti, N(RDF + 'type'), N(IVHB + 'Fassadenabschnitt'));
        add(ti, N(IVHB + 'traufteilVon'), si);
        add(ti, N(IVHB + 'giebelseite'), B(false));
        const az = eins(ti, IVHB + 'azimut');
        if (az) add(ti, N(IVHB + 'azimut'), D(pyRound(Number(az.value), 1)));
        for (const p of linienNamen) for (const o of objekte(ti, p)) add(ti, N(p), o);
        for (const p of zuMass('flaecheVon', IVHB + 'dachaufbautenAnteil')) for (const o of objekte(ti, p)) add(ti, N(p), o);
        for (const p of [IVHBA + 'dachaufbauWand', IVHBA + 'dachaufbauAusgenommen'])
          for (const o of objekte(ti, p)) { add(ti, N(p), o); for (const l of objekte(o, RDFS + 'label')) add(o, N(RDFS + 'label'), l); }
        zz('fassadenHoeheSeite', wert(ti, IVHB + 'fassadenHoehe', eins(ti, IVHB + 'fassadenHoehe')?.value, undefined, tx));
        zz('dachaufbautenAnteil', wert(ti, IVHB + 'dachaufbautenAnteil', eins(ti, IVHB + 'dachaufbautenAnteil')?.value, UNIT + 'UNITLESS', tx));
        zz('dachaufbautenBreite', wert(ti, IVHBA + 'dachaufbautenBreite', eins(ti, IVHBA + 'dachaufbautenBreite')?.value, undefined, tx));
        zz('traufteil', 1);
      }
      if (gzu.has(si.value)) ziele.push([si, gzu.get(si.value)!]);
    }
    if (kurz.has(kiri)) {   // KOR.9: Ersatzabschnitt für den ganzen Umriss (oben)
      const zs = kurz.get(kiri)!, si = N(kiri + ':umriss'), u = String(eins(kiri, G3 + 'umriss')?.value ?? '');
      const sx: Extra = { baukoerper: String(k.nr), seite: 'umriss' };
      add(si, N(RDF + 'type'), N(IVHB + 'Fassadenabschnitt'));
      add(si, N(IVHB + 'seiteVon'), sk);
      add(si, N(IVHB + 'giebelseite'), B(false));
      add(si, N(IVHB + 'anliegend'), B(zs.some((x) => x.an === 'true')));
      const ring = /^(.*)POLYGON \(\((.*)\)\)$/.exec(u);
      add(si, N(GEO + 'asWKT'), L(ring && !ring[2].includes('), (') ? ring[1] + 'LINESTRING (' + ring[2] + ')' : u.replace('POLYGON', 'MULTILINESTRING'), GEO + 'wktLiteral'));
      zz('umrissStattSeiten', 1); ohneSeiten.push(sk.value);
      const hoch = zs.reduce((a, b) => (Number(b.h) > Number(a.h) ? b : a));   // höchste Stelle des Umrisses
      zz('fassadenHoeheSeite', wert(si, IVHB + 'fassadenHoehe', hoch.h, undefined, sx));
      for (const lp of zuMass('linieVon', IVHB + 'fassadenHoehe')) for (const o of objekte(s(hoch, 's')!, lp)) add(si, N(lp), o);
      for (const [spalte, p] of [['ga', IVHB + 'grenzAbstand'], ['gl', IVHBA + 'grenzAbstandLotrecht'], ['ge', IVHB + 'grenzAbstandEcke'], ['bl', IVHB + 'baulinienAbstand'], ['sa', IVHB + 'strassenAbstand'],
        ['wal', IVHB + 'waldabstandslinienAbstand'], ['gwl', IVHB + 'gewaesserabstandslinienAbstand'], ['wab', IVHB + 'waldAbstand']] as const) {
        const mit = zs.filter((x) => x[spalte] !== null && x[spalte] !== undefined);
        if (!mit.length) continue;
        const m = mit.reduce((a, b) => (Number(b[spalte]) < Number(a[spalte]) ? b : a));
        zz(p.slice(p.lastIndexOf('#') + 1), wert(si, p, m[spalte], undefined, sx));
        for (const lp of zuMass('linieVon', p)) for (const o of objekte(s(m, 's')!, lp)) add(si, N(lp), o);
      }
      zz('gebaeudeAbstand', wert(si, IVHB + 'gebaeudeAbstand', gabst.get(si.value), undefined, sx));
      if (gzu.has(si.value)) ziele.push([si, gzu.get(si.value)!]);
    }
    // Am Gebäude die Linie der Seite mit dem kleinsten Abstand (dieselben Seiten wie R0bu: ohne anliegende)
    for (const [m, namen] of ueberschreitungen) {
      const werte = (seiten.get(kiri) ?? []).filter((x) => x.an !== 'true').flatMap((x) => objekte(s(x, 's')!, m).map((o) => [Number(o.value), s(x, 's')!] as const));
      if (!werte.length) continue;
      const [, naechste] = werte.reduce((a, b) => (b[0] < a[0] ? b : a));
      for (const p of namen) for (const o of objekte(naechste, p)) add(sk, N(p), o);
    }
    schluessel.set(kiri, sk);
    if (knie.has(kiri)) {
      const kand: Array<[number, string]> = [];
      for (const x of R.platten) {
        const m = await ruf('mitte2D', String(x.pw)), drin = m === undefined ? undefined : await ruf('enthaelt2D', k.zb, m);
        const top = await ruf('maxZ', String(x.pw));
        if (drin === true && top !== undefined) kand.push([Number(top), String(x.p).slice(String(x.p).lastIndexOf(':') + 1)]);
      }
      const boden = Number(knie.get(kiri)!.boden);
      const passend = kand.filter((c) => Math.abs(c[0] - boden) < 1e-9);
      if (!passend.length) throw new Error(`Kniestock Baukörper ${k.nr}: keine Geschossplatte auf ${boden}`);
      const p = passend.reduce((a, b) => (b[0] > a[0] || (b[0] === a[0] && b[1] > a[1]) ? b : a))[1];
      const gs = container('urn:ifc:' + p);
      if (gs === null) throw new Error(`Kniestock: Platte ${p} ohne Geschoss`);
      zz('kniestockHoehe', wert(N(gs), IVHB + 'kniestockHoehe', knie.get(kiri)!.h1mm, undefined, { platte: ifc(p), baukoerper: String(k.nr) }));
      const li = knie.get(kiri)!.linie;
      if (li) for (const lp of zuMass('linieVon', IVHB + 'kniestockHoehe')) add(N(gs), N(lp), L(String(li), GEO + 'wktLiteral'));   // am Geschoss wie der Wert
      // Grenze an ivhb:kniestockHoehe: ab Oberkante Platte, Bodenaufbau nicht abgezogen; Hinweis an jedem Messwert
      hinweisZu(sk, 'Kniestock ab Oberkante Platte gemessen; § 275 Abs. 5 PBG misst ab Rohbau, Bodenaufbau nicht abgezogen', ['dachgeschossZahl', 'dachUndAttikageschossZahl']);
    }
  }
  // AV-Gebäude über die Klasse statt über den Namen urn:avgebaeude:<i> (mit EGID heissen sie urn:egid:<EGID>)
  const avZiele = new Set(subjekte(RDF + 'type', N(IVHBA + 'AVGebaeude')).map((t) => t.value));
  const eigenZiel = (n: string) => !avZiele.has(n) && !n.startsWith('urn:avgebaeude:');
  for (const [si, n] of ziele) {
    if (eigenZiel(n) && !schluessel.has(n)) { ohneSchluessel.push(n); continue; }
    add(si, N(IVHB + 'gebaeudeAbstandZu'), eigenZiel(n) ? schluessel.get(n)! : N(n));
    zz(eigenZiel(n) ? 'abstandZuEigen' : 'abstandZuAV', 1);
  }
  // ABV § 22 Abs. 1: Abstand radial über die Gebäudeecke (ivhb:ueberEcke), Prüfung ueberEcke unten
  const seitenWkt = new Map<string, string>();
  for (const zs of seiten.values()) for (const x of zs) if (x.sw) seitenWkt.set(s(x, 's')!, String(x.sw));
  // KOR.9: am Ersatzabschnitt je Ziel nur der kleinste Abstand der Kanten (die erste Zeile mit diesem Wert)
  const ersatzMin = new Map<string, Zeile>();
  for (const x of R.gebaeudeabstand) { const ei = ersatz.get(s(x, 's')!); if (ei === undefined) continue; const kk = ei + ' ' + s(x, 'n')!;
    if (!ersatzMin.has(kk) || Number(x.h) < Number(ersatzMin.get(kk)!.h)) ersatzMin.set(kk, x); }
  for (const x of R.gebaeudeabstand) {
    const n = s(x, 'n')!;
    if (eigenZiel(n) && !schluessel.has(n)) continue;
    const sub = ersatz.get(s(x, 's')!) ?? s(x, 's')!;
    if (ersatz.has(s(x, 's')!) && ersatzMin.get(sub + ' ' + n) !== x) continue;
    const a = df.blankNode();
    add(a, N(RDF + 'type'), N(RDF + 'Statement')); add(a, N(RDF + 'subject'), N(sub));
    add(a, N(RDF + 'predicate'), N(IVHB + 'gebaeudeAbstandZu'));
    add(a, N(RDF + 'object'), eigenZiel(n) ? schluessel.get(n)! : N(n)); add(a, N(RDF + 'value'), D(Number(x.h)));
    if (x.linie) for (const p of zuMass('linieVon', IVHB + 'gebaeudeAbstandGebaeude')) add(a, N(p), L(String(x.linie), GEO + 'wktLiteral'));
    if (String(x.vr ?? '') === '1') add(a, N(IVHB + 'ueberVerkehrsraum'), L('true', XSD + 'boolean'));   // § 272 PBG
    if (x.linie && ueberEcke(String(x.linie), seitenWkt.get(s(x, 's')!))) add(a, N(IVHB + 'ueberEcke'), L('true', XSD + 'boolean'));
    zz('abstandJeZiel', 1);
  }
  for (const x of R.agbf) {
    zz('anrechenbareGebaeudeflaeche', wert(N(s(x, 'b')!), IVHB + 'anrechenbareGebaeudeflaeche', x.h, UNIT + 'M2'));
    if (x.flaeche) for (const p of zuMass('flaecheVon', IVHB + 'anrechenbareGebaeudeflaeche')) add(N(s(x, 'b')!), N(p), L(String(x.flaeche), GEO + 'wktLiteral'));
  }
  for (const x of R.ugausragung) {
    zz('ugAusragungMittel', wert(N(s(x, 'st')!), IVHB + 'ugAusragungMittel', x.h));
    zz('ugAusragungMaximum', wert(N(s(x, 'st')!), IVHB + 'ugAusragungMaximum', x.hmax));
    // UGV.1: die Linien am Geschoss als Hilfsangabe (ohne Linie, wo der Boden darüber nirgends über dem Terrain liegt); als Messlinie
    //   (ivhba:ugAusragungMesslinie) setzt sie erst die Regel Anzeige_UntergeschossEinstufung, nur am Untergeschoss oder am betroffenen Geschoss
    if (x.linie && !String(x.linie).includes('EMPTY')) add(N(s(x, 'st')!), N(IVHBA + 'ugAusragungLinien'), L(String(x.linie), GEO + 'wktLiteral'));
  }
  for (const x of R.ruecksprung) {
    zz('ruecksprungTraufseiten', wert(N(s(x, 'st')!), IVHB + 'ruecksprungTraufseiten', x.h));
    if (x.linie && !String(x.linie).includes('EMPTY'))   // ATT.1: Messlinie des Rücksprungs am Geschoss (Anzeige)
      for (const lp of zuMass('linieVon', IVHB + 'ruecksprungTraufseiten')) add(N(s(x, 'st')!), N(lp), L(String(x.linie), GEO + 'wktLiteral'));
    zz('geschossHoeheBisDach', wert(N(s(x, 'st')!), IVHB + 'geschossHoeheBisDach', x.hg));
    if (x.fl !== null && x.fl !== undefined) { add(N(s(x, 'st')!), N(IVHB + 'flachdachDarunter'), B(x.fl === 'true')); zz('flachdachDarunter', 1); }
  }
  // Die Höhe jedes Geschosses (Fakt) für die Einstufung «Geschoss über einem Dachgeschoss» (regeln.ttl)
  for (const q of [...store.match(null, N(IVHBA + 'hoeheWelt'), null)]) add(q.subject, q.predicate, q.object);
  // HWS.4 (Prototyp): Ein Raum, dessen Mitte im Umriss eines Baukörpers liegt, der nicht selbst das IfcBuilding ist (Dachprojektion,
  //   zweiter Baukörper), gehört zu diesem Baukörper und nicht zum Gebäude seines Geschosses (pruefen/za.ts hängt ihn an ein Geschoss des Baukörpers).
  for (const [kiri, b] of gebaeudeVon) {
    if (istGebaeude.has(b)) continue;
    for (const x of R.raum) {
      const wkt = objekte(s(x, 'r')!, GEO + 'hasGeometry').flatMap((g) => objekte(g, GEO + 'asWKT'))[0];
      const m = wkt ? await ruf('mitte2D', wkt.value) : undefined;
      if (m !== undefined && (await ruf('enthaelt2D', koerper.get(kiri)!.zb, m)) === true) add(N(s(x, 'r')!), N(IVHBA + 'raumImBaukoerper'), N(b));
    }
  }
  for (const x of R.raum) {
    const r = N(s(x, 'r')!);
    add(N(s(x, 'st')!), N(BOT + 'hasSpace'), r);
    zz('raumflaeche', wert(r, IVHBA + 'raumflaeche', x.f, UNIT + 'M2'));
    zz('raumOhneGeometrie', x.f === null || x.f === undefined);
    if (x.an !== null && x.an !== undefined) { add(r, N(IVHBA + 'azAnrechenbar'), B(x.an === 'true')); zz('azAnrechenbar', 1); }
    // Der SIA-416-Raumtyp kommt nur aus der Klassifikation (das Pset SIA416 entfällt)
    for (const [v, p] of [[x.rk, IVHBA + 'raumtypSia416'], [x.nu, IVHBA + 'nutzungsangabe']] as const) {
      if (v !== null && v !== undefined) { add(r, N(p), L(typeof v === 'number' ? pyStr(v) : String(v))); zz(p.split('#').pop()!, 1); }
    }
  }
  // KOR.9: Gegencheck der Geschossfläche: dieselbe Rechnung (Räume und Innenwände, höchstens die Fläche innerhalb der Aussenwände) einmal mit dem
  //   Deckel nach Zuordnung, einmal mit dem aus dem Schnitt auf halber Geschosshöhe; die Regel nimmt den grösseren (x.s)
  const mitDeckel = (roh: number, d: unknown) => (d === null || d === undefined ? roh : Math.min(roh, Number(d)));
  const azGegencheck = R.az.filter((x) => x.s !== null && x.s !== undefined).map((x) => {
    const roh = Number(x.fr ?? 0) + Number(x.fw ?? 0), st = s(x, 'st')!;
    return { geschoss: st, name: objekte(st, RDFS + 'label')[0]?.value ?? st, zuordnung: mitDeckel(roh, x.de), geometrisch: mitDeckel(roh, x.dg !== null && x.dg !== undefined && Number(x.dg) > 0 ? x.dg : x.de),   // findet der Schnitt keine Fläche (Kniestock unter halber Höhe), sagt er nichts
      geprueft: Number(x.s), deckel: x.de === null || x.de === undefined ? null : Number(x.de), roh, ringOffen: x.aw === 'true' && (x.de === null || x.de === undefined) };
  });
  for (const x of R.az) zz('azGeschossflaeche', wert(N(s(x, 'st')!), IVHB + 'azGeschossflaeche', x.s, UNIT + 'M2',
    { raeume: x.fr as number | null, innenwaende: x.fw as number | null, deckel: x.de as number | null }));
  for (const x of R.huelle) {
    zz('huellvolumen', wert(N(s(x, 'b')!), IVHBA + 'huellvolumen', x.v, UNIT + 'M3'));
    if (x.vu !== null && x.vu !== undefined) zz('volumenUmriss', wert(N(s(x, 'b')!), IVHBA + 'volumenUmriss', x.vu, UNIT + 'M3'));
  }
  // Der Körper des Bauvolumens, nur Darstellung (kein Mass, kein Zähler)
  for (const x of R.koerperdarstellung) if (x.kw !== null && x.kw !== undefined && !String(x.kw).includes('EMPTY')) add(N(s(x, 'b')!), N(IVHBA + 'volumenUmrissKoerper'), L(String(x.kw), GEO + 'wktLiteral'));
  for (const x of R.teile) {
    const t = N(s(x, 't')!);
    add(t, N(RDF + 'type'), N(IVHBA + 'UeberdeckterTeil')); add(t, N(IVHBA + 'teilVon'), N(s(x, 'b')!));
    for (const [p, k] of [['umgrenzungsanteil', 'a'], ['teilVolumen', 'vt'], ['teilFlaeche', 'ft']]) add(t, N(IVHBA + p), L(pyStr(Number(x[k])), XSD + 'decimal'));
    add(t, N(GEO + 'asWKT'), L(String(x.p), GEO + 'wktLiteral'));
    for (const [p, k] of [['imUmriss', 'in'], ['abschlussAussen', 'aa']]) {
      const v = x[k];
      if (v !== null && v !== undefined) add(t, N(IVHBA + p), L(String(v) === 'true' || Number(v) === 1 ? 'true' : 'false', XSD + 'boolean'));
    }
    zz('ueberdeckteTeile', 1);
    // TF.3: ein Teil ausserhalb des Umrisses liegt vor der nächsten Seite seines Gebäudes (Anzeige: Begründung des Vorsprungs)
    if (x.in !== null && x.in !== undefined && !(String(x.in) === 'true' || Number(x.in) === 1)) {
      let best: [number, Term] | undefined;
      for (const q of quads) if (q.predicate.value === IVHB + 'seiteVon' && q.object.value === s(x, 'b')) {
        const sw = quads.find((y) => y.subject.value === q.subject.value && y.predicate.value === GEO + 'asWKT')?.object.value;
        if (!sw) continue;
        const d = Number(funktionen.abstand2D(String(x.p), sw));
        if (d === d && (!best || d < best[0])) best = [d, q.subject];
      }
      if (best) add(t, N(IVHBA + 'teilVorSeite'), best[1]);
    }
  }
  // TF.3: Anzeige an der Parzelle: nicht bebaubare Fläche hinter jeder Wald- und Gewässerabstandslinie, und die Linie selbst
  for (const pz of [...store.match(null, N(RDF + 'type'), N(IVHBA + 'AVParzelle'))].map((q) => q.subject))
    for (const m of ['waldabstandslinienUeberschreitung', 'gewaesserabstandslinienUeberschreitung'])
      // ABL.1: die Linie selbst mit festem Namen, nicht über ivhba:linieVon (sonst verdrängt sie im Viewer die Messlinie der Überschreitung)
      for (const p of [...zuMass('flaecheVon', IVHB + m), IVHBA + m.replace('nUeberschreitung', 'Anzeige')]) for (const o of objekte(pz as Term, p)) add(pz as Term, N(p), o);
  for (const x of R.gruen) {
    zz('anrechenbareGruenflaeche', wert(N(s(x, 'pz')!), IVHB + 'anrechenbareGruenflaeche', x.g, UNIT + 'M2'));
    for (const p of zuMass('flaecheVon', IVHB + 'anrechenbareGruenflaeche')) for (const o of objekte(s(x, 'pz')!, p)) add(N(s(x, 'pz')!), N(p), o);
    zz('unbebauteParzellenflaeche', wert(N(s(x, 'pz')!), IVHBA + 'unbebauteParzellenflaeche', x.u, UNIT + 'M2'));
  }
  // Hangneigung und Falllinie des Grundstücks aus dem Terrain im Umriss der Parzelle (hangneigung.ts); nur wenn das
  // TIN die Parzelle ganz deckt (live: Kasten um Parzelle und Baukörper, live.ts). pruefEingang (za.ts) reicht sie ans Grundstück.
  const tinT = [...store.match(N('urn:terrain:proben:geometrie'), N(GEO + 'asWKT'), null)][0]?.object.value;
  if (tinT) for (const pz of subjekte(RDF + 'type', N(IVHBA + 'AVParzelle'))) {
    const pw = objekte(pz, GEO + 'hasGeometry').flatMap((g) => objekte(g, GEO + 'asWKT'))[0]?.value;
    const ring = pw ? wktPunkte(pw) : [];
    // Über den bebaubaren Bereich (Parzelle ohne Grundabstand, ohne die Seite jenseits der Linien, die durch die Parzelle laufen;
    // Definition in messung.ttl an ivhb:BF_BebaubarerBereich), mit ms:bezugsflaeche
    const bb = e.bebaubarerBereich;
    const drin = bb && imBebaubarenBereich(ring, bb.grundabstand, subjekte(RDF + 'type', N(bb.linie))
      .flatMap((l) => objekte(l, GEO + 'hasGeometry')).flatMap((g) => objekte(g, GEO + 'asWKT'))
      .filter((w) => linieImRing(wktPunkte(w.value), ring)).map((w) => jenseitsBaulinie(w.value)));
    const h = pw ? hangAusTin(tinT, ring, drin || undefined) : undefined;
    if (!h) continue;
    const bezug = bb ? { bezugsflaeche: N(IVHB + 'BF_BebaubarerBereich') } : {};
    zz('hangneigung', wert(pz, IVHB + 'hangneigung', h.neigung, UNIT + 'UNITLESS', { punkte: h.punkte, ...bezug }));
    zz('falllinie', wert(pz, IVHB + 'falllinie', h.falllinie, UNIT + 'DEG', bezug));
  }
  z.avBodenflaechen = subjekte(RDF + 'type', N(IVHBA + 'Bodenflaeche')).length;
  const seitenDa = new Set([...seiten.values()].flat().map((x) => s(x, 's')!));
  const glasDa = new Set<string>();
  for (const x of R.fenster) {
    const fi = N(s(x, 'f')!);
    if (x.glas) {   // CW.1: Glasteil einer Vorhangfassade, kein IfcWindow; die Fläche einmal je Glasteil
      if (x.a !== null && x.a !== undefined && !glasDa.has(fi.value)) { glasDa.add(fi.value); zz('fensterflaeche', wert(fi, IVHB + 'fensterflaeche', x.a, UNIT + 'M2')); }
    } else if (!hat(fi, N(RDF + 'type'), N(IFC43 + 'IfcWindow'))) {
      add(fi, N(RDF + 'type'), N(IFC43 + 'IfcWindow'));
      zz('fensterflaeche', wert(fi, IVHB + 'fensterflaeche', x.a, UNIT + 'M2'));
    }
    if (x.s && seitenDa.has(String(x.s)) && !hat(fi, N(IVHB + 'anSeite'), N(String(x.s)))) { add(fi, N(IVHB + 'anSeite'), N(String(x.s))); zz('anSeite', 1); }
    if (x.r && !hat(N(String(x.r)), N(BOT + 'adjacentElement'), fi)) {
      const ri = N(String(x.r));
      add(ri, N(RDF + 'type'), N(BOT + 'Space')); add(ri, N(BOT + 'adjacentElement'), fi); zz('raumFenster', 1);
      if (x.rl) add(ri, N(RDFS + 'label'), L(String(x.rl)));
      if (x.rn) add(ri, N(IVHB + 'raumName'), L(String(x.rn)));
    }
  }
  // CW.1: Vorhangfassade mit Platten, von denen keine ein Material trägt: Glas nicht erkennbar (ivhba:glasNichtErkennbar am Gebäude)
  for (const cw of subjekte(RDF + 'type', N(IVHBA + 'Vorhangfassade'))) {
    const platten = objekte(cw, BOT + 'hasSubElement').filter((t) => objekte(t, 'https://w3id.org/ivhb/ifcp/ifcKlasse').some((k) => k.value === 'IfcPlate'));
    if (!platten.length || platten.some((t) => objekte(t, 'https://w3id.org/ivhb/ifcp/Material').length)) continue;
    for (const st of subjekte(BOT + 'containsElement', cw)) for (const g of subjekte(BOT + 'hasStorey', st))
      if (!hat(g, N(IVHBA + 'glasNichtErkennbar'), B(true))) { add(g, N(IVHBA + 'glasNichtErkennbar'), B(true)); zz('glasNichtErkennbar', 1); }
  }
  // Türen an einer Seite (ivhb:anSeite, wie die Fenster): Öffnungen der Unterniveaubaute (§ 269 PBG, Einstufen_Abstandsfrei)
  for (const d of subjekte(RDF + 'type', N(IVHBA + 'Tuer'))) {
    for (const so of objekte(d, IVHB + 'anSeite')) {
      if (seitenDa.has(so.value) && !hat(d, N(IVHB + 'anSeite'), so)) { add(d, N(IVHB + 'anSeite'), so); zz('anSeite', 1); }
    }
  }
  // Namen der Öffnungen an einer Seite (Hinweis_UnterniveaubauteOeffnungen nennt sie)
  for (const q of [...store.match(null, N(IVHB + 'anSeite'), null)])
    if (seitenDa.has(q.object.value)) for (const l of objekte(q.subject, RDFS + 'label')) if (!hat(q.subject, N(RDFS + 'label'), l)) add(q.subject, N(RDFS + 'label'), l);
  // Geländer und Brüstungen mit Name, Ganzem und Geschoss (Hinweis_UnterirdischeBauteAusgenommen nennt sie)
  for (const e of subjekte(RDF + 'type', N(IVHB + 'Absturzsicherung'))) {
    add(e, N(RDF + 'type'), N(IVHB + 'Absturzsicherung'));
    for (const l of objekte(e, RDFS + 'label')) add(e, N(RDFS + 'label'), l);
    const teile = [e, ...subjekte(BOT + 'hasSubElement', e)];
    for (const t of teile.slice(1)) add(t, N(BOT + 'hasSubElement'), e);
    for (const t of teile) for (const g of subjekte(BOT + 'containsElement', t)) add(g, N(BOT + 'containsElement'), t);
  }
  // Türen und Innenwände mit ihren Räumen (Aufteilung der anrechenbaren Geschossfläche in Wohnen und Gewerbe)
  for (const x of R.tuer) {
    const d = N(s(x, 'd')!);
    add(d, N(RDF + 'type'), N(IVHBA + 'Tuer')); add(N(s(x, 'r')!), N(BOT + 'adjacentElement'), d); zz('raumTuer', 1);
  }
  for (const x of R.innenwand) {
    const w = N(s(x, 'w')!);
    if (!hat(w, N(RDF + 'type'), N(IVHB + 'Innenwand'))) {
      add(w, N(RDF + 'type'), N(IVHB + 'Innenwand'));
      zz('innenwandflaeche', wert(w, IVHB + 'wandGrundflaeche', x.f, UNIT + 'M2'));
    }
    add(N(s(x, 'r')!), N(BOT + 'adjacentElement'), w); zz('raumInnenwand', 1);
  }
  // Welche Gebäude betroffen sind, sagt ihr Umriss; liegt jeder Umriss im Terrain (nur ein Teil ausserhalb), sind es alle
  const alleTerrains = subjekte(RDF + 'type', N(IVHBA + 'Terrainquelle')).flatMap((t) => objekte(t, GEO + 'hasGeometry')).flatMap((g) => objekte(g, GEO + 'asWKT'));
  const gedeckt = (kiri: string) => alleTerrains.every((tw) => objekte(kiri, G3 + 'umriss').every((u) => {
    const pts = [...u.value.replace(/^<[^>]*>/, '').matchAll(/(-?\d[\d.eE+-]*)\s+(-?\d[\d.eE+-]*)[^,()]*/g)].map((m) => `(${m[1]} ${m[2]})`);
    try { e.funktionen.minZUnter(tw.value, `MULTIPOINT (${pts.join(', ')})`); return true; } catch { return false; }
  }));
  const betroffen = nichtGedeckt ? gebaeudeVon.filter(([kiri]) => !gedeckt(kiri)) : [];
  const ohneTerrain = nichtGedeckt ? [...new Set((betroffen.length ? betroffen : gebaeudeVon).map(([, b]) => b))] : [];
  const t3 = performance.now();
  return {
    quads, zaehler: { ...z, ohne_schluessel: ohneSchluessel.map(String), raeume: R.lichte.length }, regeln: erg, abfragen: R, fehlt, ohneTerrain, azGegencheck, ...(ohneSeiten.length ? { ohneSeiten: { schluessel: [...new Set(ohneSeiten)].sort(), mindestlaenge: minlen } } : {}), ohneIsExternal: [...ohneIsExternal].map(([b, w]): [string, string[]] => [b, [...w].sort()]).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    ms: { regeln: t1 - t0, abfragen: t2 - t1, schreiben: t3 - t2 },
  };
}

/** Variablen der äusseren SELECT-Zeile: ?v und (Ausdruck AS ?v) */
export function projektion(text: string): string[] {
  const i = text.search(/\bSELECT\b/i);
  const j = text.slice(i).search(/\bWHERE\b|\{/i);
  const kopf = text.slice(i + 6, i + j).replace(/^\s*(DISTINCT|REDUCED)\b/i, '');
  const out: string[] = [];
  let tiefe = 0, start = -1;
  for (let k = 0; k < kopf.length; k++) {
    const c = kopf[k];
    if (c === '(') { if (tiefe === 0) start = k; tiefe++; }
    else if (c === ')') { tiefe--; if (tiefe === 0) { const m = kopf.slice(start, k + 1).match(/\bAS\s+\?(\w+)\s*\)$/i); if (m) out.push(m[1]); } }
    else if (c === '?' && tiefe === 0) out.push(kopf.slice(k + 1).match(/^\w+/)![0]);
  }
  return [...new Set(out)];
}

/** Python str(float) (repr); ganze Zahlen mit «.0» */
function pyStr(x: number): string {
  if (Number.isInteger(x) && Math.abs(x) < 1e16) return x.toFixed(1);
  const r = String(x);
  return r.includes('e') ? r.replace(/e([+-])(\d)$/, 'e$10$2') : r;
}

// ABV § 22 Abs. 1: Gebäudeabstand radial über die Gebäudeecke. Die zwei Schwellen stehen als Messparameter in der Ontologie
//   (ivhba:MP_Ecke_Abstand, ivhba:MP_Ecke_Winkel in messung.ttl, Näherung, Auslegung nicht amtlich bestätigt).

/** Punkte (x, y) der ersten Klammer eines WKT */
function wktPunkte(w: string): number[][] {
  const m = w.match(/\(([^()]*)\)/);
  return m ? m[1].split(',').map((p) => p.trim().split(/\s+/).slice(0, 2).map(Number)) : [];
}

/** Abstand des Linienanfangs zum nächsten Seitenende (m) und Abweichung vom rechten Winkel (Grad), oder null */
export function eckenMass(linie: string, sw: string): { abstand: number; abweichung: number } | null {
  const L = wktPunkte(linie), S = wktPunkte(sw);
  if (L.length < 2 || S.length < 2) return null;
  const [P, Q] = L, A = S[0], B = S[S.length - 1];
  const d = [Q[0] - P[0], Q[1] - P[1]], e = [B[0] - A[0], B[1] - A[1]];
  const nd = Math.hypot(d[0], d[1]), ne = Math.hypot(e[0], e[1]);
  if (!(nd > 0 && ne > 0)) return null;
  const abweichung = 90 - (Math.acos(Math.min(1, Math.abs(d[0] * e[0] + d[1] * e[1]) / (nd * ne))) * 180) / Math.PI;
  return { abstand: Math.min(Math.hypot(P[0] - A[0], P[1] - A[1]), Math.hypot(P[0] - B[0], P[1] - B[1])), abweichung };
}

/** Die Messlinie beginnt an einem Ende der Seite (höchstens MP_Ecke_Abstand) und weicht mehr als MP_Ecke_Winkel vom rechten Winkel ab */
export function ueberEcke(linie: string, sw: string | undefined): boolean {
  const m = sw ? eckenMass(linie, sw) : null;
  return m !== null && m.abstand <= MESSPARAMETER.MP_Ecke_Abstand && m.abweichung > MESSPARAMETER.MP_Ecke_Winkel;
}

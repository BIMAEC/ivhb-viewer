/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.I Schritt 3: Messen in der Kette, wie messwerte_sparql.schreibe_modell (Tag python-referenz):
 *   Eingang = Fakten (TS.F) + materialisiere (src/geometrie) + kontextAlsRdf (src/kontext) + Ontologie (ivhb.ttl, recht-zh.ttl
 *   als N-Triples, wie g3.ontologie_nt) → messe (src/messen, TS.MG) → Messgraph.
 * V1: statt des TS-Eingangs Pythons ein.nt (TS.R-Aufnahme: dieselben Tripel, die Oxigraph in schreibe_modell lädt).
 * Blank Nodes im Eingang werden zu IRIs (Comunica benennt Blank Nodes der Quelle in jeder Abfrage neu).
 */
import { MESS_DATEIEN, KONTEXT_DATEIEN, DATEI } from '../dateien.ts';
import { geo3d, vorbelege, leereZwischenspeicher } from '../geo3d.ts';
import type { Wasm2D } from '../ebene.ts';
import { messe, type MessEngine, type MessFabrik, type Messgraph } from '../messen/messe.ts';
import type { Store as RezeptStore } from '../rezepte/laeufer.ts';
import { materialisiere, rezeptElemente, gebaeudeIris, grundrissFlaechen, auswahlGeometrie, type Quad, type MusterStore } from '../geometrie/index.ts';
import { netzeAusLite, schichtenAusLite, karteAusLite, type LiteNetz, type LiteKoordinaten, type Karte } from '../geometrie/lite.ts';
import { oxigraphAuswahl, type OxAuswahlLib } from '../geometrie/auswahl.ts';
import { kontextAlsRdf, type KontextEingabe, type KontextEintrag } from '../kontext/index.ts';
import { ZUORDNUNG_VORGABE, zuordnungAusQuads } from '../kontext/zuordnung.ts';
import type { Lite, Store as LiteStore } from '../fakten/lite.ts';
import { beoNachIfc43 } from '../fakten/beo-ifc43.ts';
import { begriffe } from '../fakten/begriffe.ts';

/** Was die Hülle für das Messen mitgibt */
export interface MessWerkzeuge {
  /** Comunica mit den Angleichungen (cli/umgebung.mjs ladeComunica) für Regeln und Abfragen der Rezepte */
  engine: MessEngine;
  /** oxigraph für die Auswahl der Elemente (rezept_elemente) */
  ox: OxAuswahlLib;
  /** geo3d.ttl (zu ivhb.ttl, messung.ttl, ivhb-zh.ttl die Ontologie der Rezepte) */
  geo3dTtl: string;
  /** V2: Netze der Elemente von @ifc-lite/geometry (GeometryProcessor.process), Weltrahmen über coordinateInfo */
  netze?: () => Promise<{ netze: LiteNetz[]; koordinaten: LiteKoordinaten; karte?: Karte }>;
  /** V1: Pythons Eingang (ein.nt) statt Fakten + Geometrie + Kontext + Ontologie aus TS */
  eingang?: string;
  /** Tests: vorbelege prüft jede Geometrie gegen lies(text) und wirft bei einem Unterschied (TS.M4, pruefen = true) */
  vorbelegenPruefen?: boolean;
}

/** n3 (Teil): Parser, Store, Writer, DataFactory */
export interface N3Messen {
  DataFactory: MessFabrik & { quad(s: unknown, p: unknown, o: unknown): Quad };
  Parser: new (o?: { format?: string; baseIRI?: string }) => { parse(text: string, cb?: null, pf?: (p: string, n: { value: string }) => void): Quad[] };
  Store: new (qs?: Quad[]) => RezeptStore & MusterStore & { size: number };
  Writer: new (o?: { format?: string }) => { quadsToString(qs: Quad[]): string };
}

export interface MessAufruf {
  n3: N3Messen;
  lite: Lite;
  store: LiteStore;
  fakten: Quad[];
  kontext: KontextEingabe;
  ontologie: Array<{ name: string; turtle: string }>;
  werkzeuge: MessWerkzeuge;
  wasm: Wasm2D;
  terrain?: (umrisse: string[]) => Promise<string | { tin: string; hoehenbezug?: string[] }>;
  /** Nachbargebäude zu den Umrissen der Baukörper (Kontext.nachbarn, K1b); ersetzt kontext.geodienste.avGebaeude */
  nachbarn?: (umrisse: string[]) => Promise<{ avGebaeude: KontextEintrag[]; leer?: boolean; grund?: string; hinweise?: string[] }>;
  modell: string;
  /** Zonendatei (Turtle, Kontext.zonen); aus ihr liest das Messen die Bezugsfläche der Hangneigung */
  zonen?: string;
}

/** Nennt die Zone als Bezugsfläche der Hangneigung (Messparameter zu ivhb:Hangneigung_Messweise) nur den bebaubaren Bereich
 *  (ivhb:kennung von ivhb:BF_BebaubarerBereich), dann gilt dessen Definition aus der Ontologie (messung.ttl): der Grundabstand ist der
 *  Grenzwert der Zone mit der Vorlage ivhba:abstandNachVorlage, die Linien der Klasse ivhba:begrenztDurchLinie schneiden ab.
 *  Sonst undefined: dann misst messe über die ganze Parzelle ohne ms:bezugsflaeche, und pruefEingang reicht den Wert bei
 *  «bebaubarer Bereich» nicht weiter. q: Quads der Zone; o: Quads der Ontologie (ivhb.ttl, messung.ttl). */
export function bebaubarerBereichAusZonen(q: readonly Quad[], o: readonly Quad[]): { grundabstand: number; linie: string } | undefined {
  const BF = IVHB_NS + 'BF_BebaubarerBereich', IA = 'https://w3id.org/ivhb/ableitung#';
  const von = (p: string) => o.find((x) => x.subject.value === BF && x.predicate.value === p)?.object.value;
  const kennung = von(IVHB_NS + 'kennung'), vorlage = von(IA + 'abstandNachVorlage'), linie = von(IA + 'begrenztDurchLinie');
  if (!kennung || !vorlage || !linie) return undefined;
  const mp = new Set(q.filter((x) => x.predicate.value === IVHB_NS + 'fuerMessweise' && x.object.value === IVHB_NS + 'Hangneigung_Messweise').map((x) => x.subject.value));
  const par = q.filter((x) => mp.has(x.subject.value) && x.predicate.value === IVHB_NS + 'parameter').map((x) => x.object.value);
  if (!par.length || !par.every((p) => p === kennung)) return undefined;
  const ga = new Set(q.filter((x) => x.predicate.value === IVHB_NS + 'vorlage' && x.object.value === vorlage).map((x) => x.subject.value));
  const w = q.find((x) => ga.has(x.subject.value) && x.predicate.value === IVHB_NS + 'wert');
  return w && Number.isFinite(Number(w.object.value)) ? { grundabstand: Number(w.object.value), linie } : undefined;
}

const STANDARD: Record<string, string> = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#', rdfs: 'http://www.w3.org/2000/01/rdf-schema#', xsd: 'http://www.w3.org/2001/XMLSchema#',
  owl: 'http://www.w3.org/2002/07/owl#', sh: 'http://www.w3.org/ns/shacl#', geo: 'http://www.opengis.net/ont/geosparql#',
};
const RDF_TYP = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', IVHB_NS = 'https://w3id.org/ivhb#', IVHBA_NS = 'https://w3id.org/ivhb/ableitung#';
/** Geometrie aus Teilen: Ganzes -> Teile über bot:hasSubElement, ohne Öffnungen (ivhb:traegtOeffnung, IfcWindow, IfcDoor).
 *  Dach und Treppe behalten ihre Logik (Dachkonstruktion über ivhba:teilKlasse, Treppe/Geländer) und bekommen keine Geometrie aus Teilen. */
const IFC43_NS = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/';
function teileVon(f: MusterStore, df: { namedNode(v: string): { termType: string; value: string } }): Map<string, string[]> {
  const N = (v: string) => df.namedNode(v);
  const ist = (s: string, k: string) => f.getQuads(N(s), N(RDF_TYP), N(IFC43_NS + k), null).length > 0;
  const oeff = new Set(f.getQuads(null, N(IVHB_NS + 'traegtOeffnung'), null, null).map((q) => q.subject.value + ' ' + q.object.value));
  const gid = (iri: string) => iri.slice(iri.lastIndexOf(':') + 1);
  const aus = new Map<string, string[]>();
  for (const q of f.getQuads(null, N('https://w3id.org/bot#hasSubElement'), null, null)) {
    const g = q.subject.value, t = q.object.value;
    if (oeff.has(g + ' ' + t) || ist(g, 'IfcRoof') || ist(g, 'IfcStair') || ist(t, 'IfcWindow') || ist(t, 'IfcDoor')) continue;
    aus.set(gid(g), [...(aus.get(gid(g)) ?? []), gid(t)]);
  }
  return aus;
}
const jetzt = (): number => (globalThis as unknown as { performance: { now(): number } }).performance.now();

/** Messgraph eines Modells; schritte: Zeit je Teil in ms */
export async function messeModell(a: MessAufruf): Promise<{ messgraph: Messgraph; eingang: number; schritte: Record<string, number>; weg: 'v1' | 'v2'; nachbarnLeer?: string; nachbarnHinweise?: string[] }> {
  const { n3, werkzeuge: w } = a;
  const df = n3.DataFactory;
  const schritte: Record<string, number> = {};
  // eine geo3d-Instanz je Prüfung: materialisiere legt seine Geometrien vor (TS.M4), am Ende geleert
  const F = geo3d(a.wasm);
  let t = jetzt();
  const lap = (k: string) => { const n = jetzt(); schritte[k] = n - t; t = n; };
  const text = (name: string) => a.ontologie.find((o) => o.name === name)?.turtle ?? '';
  // Gemessen wird mit Begriffen und Rezepten (ivhb.ttl), dem Vokabular der Messung (werkzeug/regelkern.ttl) und den Zürcher
  // Parametern und Rezepten (zuerich.ttl), EA.2. Ontologie der Rezepte: diese + geo3d.ttl, mit ihren Präfixen (wie geo3d._ableitung_lesen)
  const mess = MESS_DATEIEN.map(text);
  const praefixe: Record<string, string> = { ...STANDARD };
  const ontoQ: Quad[] = [];
  for (const t2 of [...mess, w.geo3dTtl]) ontoQ.push(...new n3.Parser().parse(t2, null, (p, n) => { praefixe[p] = n.value; }));
  const onto = new n3.Store(ontoQ);
  // Die Zuordnung Ebene -> Rohfakt aus werkzeug/kontext.ttl und den Zürcher Ebenen (zuerich.ttl); ohne die Datei (Viewer bis zur
  // Übernahme) die gleiche Vorgabe
  const kt = text(DATEI.kontext);
  const zuordnung = kt ? zuordnungAusQuads(KONTEXT_DATEIEN.flatMap((f) => new n3.Parser().parse(text(f)))) : ZUORDNUNG_VORGABE;
  lap('ontologie_rezepte');

  let eingang: Quad[];
  const weg = w.eingang !== undefined ? 'v1' : 'v2';
  if (w.eingang !== undefined) {
    // TS.MG7: Messparameter (ivhb:Messparameter) aus der Ontologie dieses Stands, nicht aus der Aufnahme. Pythons ein.nt trägt
    // die Ontologie von python-referenz; ein neuer Parameter (D4 MP_Schnitt_Flaeche_Min, D7 MP_Lotrecht_Kante) fehlt dort, und
    // jedes Rezept, das ihn liest, liefert in V1 keine Zeile. Alle Tripel dieser Parameter kommen darum aus den Messdateien und recht-zh.ttl.
    // Pythons ein.nt trägt BEO-Klassen; über die Gleichsetzungstabelle auf ifc43
    const roh = beoNachIfc43(new n3.Parser({ format: 'N-Triples' }).parse(w.eingang), df);
    const oq = mess.flatMap((x) => new n3.Parser().parse(x));
    const mp = new Set(oq.filter((q) => q.predicate.value === RDF_TYP && q.object.value === IVHB_NS + 'Messparameter').map((q) => q.subject.value));
    const istMp = (q: Quad) => q.subject.termType === 'NamedNode' && mp.has(q.subject.value);
    // Ebenso die Einstellungen der Rezepte (ivhba:aufloesung) aus dieser Ontologie; die Rezepte lesen sie
    // aus dem Eingang, und heute hängt die Auflösung des lotrechten Grenzabstands an ivhba:grenzAbstandLotrecht (Aufnahme: ivhb:)
    const AUFL = 'https://w3id.org/ivhb/ableitung#aufloesung';
    const istAufl = (q: Quad) => q.predicate.value === AUFL;
    // Begriffe der Erkennung als rdf:type (src/fakten/begriffe.ts)
    eingang = [...roh.filter((q) => !istMp(q) && !istAufl(q)), ...begriffe(roh, df as never) as Quad[], ...oq.filter((q) => istMp(q) || istAufl(q))];
    lap('eingang_v1');
  } else {
    if (!w.netze) throw new Error('messen: weder netze (V2) noch eingang (V1)');
    // Begriffe der Erkennung als rdf:type, vor der Auswahl (die Auswahlen fragen nach den Begriffen)
    const fakten = [...a.fakten, ...begriffe(a.fakten, df as never) as Quad[]];
    const fstore = new n3.Store(fakten);
    const praefix = Object.entries(praefixe).map(([p, n]) => `PREFIX ${p}: <${n}>\n`).join('');
    const r = await w.netze();
    // ifc-lite wendet IfcMapConversion nicht an (TS.I6, K1/K2): hier wie baukasten.lade_netze
    const netze = netzeAusLite(r.netze, r.koordinaten, (id) => a.store.entities.getGlobalId(id), r.karte ?? karteAusLite(a.lite, a.store));
    lap('netze');
    // Die Auswahl sieht je Element die Grundrissfläche (ivhba:grundrissFlaeche), den Hüllquader und den Anteil geneigter Fläche
    // (Neigung nach ivhba:MP_Dach_Neigung_Min/Max), dazu die Werte der Messparameter (ivhb:wert), nur hier, nicht im Messeingang
    const mp = new Set(ontoQ.filter((q) => q.predicate.value === RDF_TYP && q.object.value === IVHB_NS + 'Messparameter').map((q) => q.subject.value));
    const mpWerte = ontoQ.filter((q) => mp.has(q.subject.value) && q.predicate.value === IVHB_NS + 'wert');
    const mpWert = (n: string) => Number(mpWerte.find((q) => q.subject.value === IVHBA_NS + n)?.object.value);
    const auswahl = oxigraphAuswahl(w.ox, new n3.Writer({ format: 'N-Triples' }).quadsToString([...fakten, ...grundrissFlaechen(df, netze),
      ...auswahlGeometrie(df, netze, mpWert('MP_Dach_Neigung_Min'), mpWert('MP_Dach_Neigung_Max')), ...mpWerte]));
    const { gids, gruppen } = await rezeptElemente(df, onto, praefix, gebaeudeIris(fstore, df), auswahl);
    auswahl.freigeben();
    lap('auswahl');
    const m = materialisiere(df, { netze, gids, gruppen, teile: teileVon(fstore, df), schichten: schichtenAusLite(a.lite, a.store),
      vorbelegen: (s, x) => vorbelege(F, s, x, w.vorbelegenPruefen ?? false) });
    lap('materialisiere');
    const k = kontextAlsRdf(df, a.nachbarn ? { ...a.kontext, geodienste: { ...a.kontext.geodienste, avGebaeude: [] } } : a.kontext, zuordnung);
    // g3.ontologie_nt(ABLEITUNG, RECHT_ZH): die Messdateien (oben) und recht-zh.ttl an die Fakten
    const o = mess.flatMap((x) => new n3.Parser().parse(x));
    eingang = [...fakten, ...m.quads, ...k, ...o];
    lap('kontext_ontologie');
  }
  const sk = (x: { termType: string; value: string }) => (x.termType === 'BlankNode' ? df.namedNode('urn:skolem:ein:' + x.value) : x);
  const store = new n3.Store(eingang.map((q) => df.quad(sk(q.subject), q.predicate, sk(q.object))));
  // IfcBuilding in der Reihenfolge der Datei (Python: f.by_type)
  const gebaeude = [...(a.store.entityIndex.byType.get('IFCBUILDING') ?? [])].sort((x, y) => x - y).map((id) => 'urn:ifc:' + a.store.entities.getGlobalId(id));
  const direkt = { mitte2D: F.mitte2D, maxZ: F.maxZ, enthaelt2D: F.enthaelt2D, buendigLaenge: F.buendigLaenge };
  lap('messeingang');
  let messgraph: Messgraph, nachbarnLeer: string | undefined, nachbarnHinweise: string[] | undefined;
  // K1b: die Nachbargebäude als ivhba:AVGebaeude wie kontextAlsRdf, nach dem Messen der Umrisse
  const nachbarn = a.nachbarn && (async (umrisse: string[]) => {
    const r = await (a.nachbarn as NonNullable<MessAufruf['nachbarn']>)(umrisse);
    nachbarnLeer = r.leer ? r.grund ?? 'Geodienst lieferte keine Bodenbedeckung' : undefined;
    nachbarnHinweise = r.hinweise;
    return kontextAlsRdf(df, { geodienste: { avGebaeude: r.avGebaeude } }, zuordnung) as never[];   // n3-Quads (df.quad mit Standardgraph)
  });
  try {
    const bebaubarerBereich = a.zonen ? bebaubarerBereichAusZonen(new n3.Parser().parse(a.zonen), ontoQ) : undefined;
    messgraph = await messe({ engine: w.engine, store, df, onto, praefixe, funktionen: F, direkt, terrain: a.terrain, nachbarn, gebaeude, modell: a.modell,
      ...(bebaubarerBereich ? { bebaubarerBereich } : {}) });
  } finally { leereZwischenspeicher(F); }
  lap('messe');
  return { messgraph, eingang: store.size, schritte, weg, ...(nachbarnLeer ? { nachbarnLeer } : {}), ...(nachbarnHinweise?.length ? { nachbarnHinweise } : {}) };
}

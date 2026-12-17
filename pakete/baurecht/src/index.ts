/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * @pruefung/baurecht (Gerüst nach reports/drafts/zielarchitektur-ts.md Abschnitt 1): `pruefe(ifcBytes, kontext) → Prüfpaket`,
 * ohne DOM, ohne Netz und ohne fs. Terrain, Geodienst-Antworten, Sollwerte und Ontologie kommen im Kontext, die Bibliotheken
 * (ifc-lite, n3, Regelmotor, shacl-engine) werden übergeben. Integrator: TS.K, ab TS.I ts-regeln.
 * Regelmotor R0–R1: oxigraph 0.5.13 (oxigraphMotor), Rückfall Comunica
 * (cli/umgebung.mjs, PRUEF_MOTOR=comunica). SHACL immer shacl-engine.
 * Kette: Fakten (TS.F) → Messen → Prüfeingang (za-messwerte.mjs) → Regeln R0–R1 → SHACL R2/R3 → Prüfpaket.
 * Messen (TS.I Schritt 3): mit `kontext.messen` misst die Kette selbst (src/pruefen/messen.ts: materialisiere, kontextAlsRdf, messe von
 * TS.MG; V2 mit ifc-lite-Netzen, V1 mit Pythons ein.nt); mit `kontext.messwerte` nimmt sie den Messgraphen von Python.
 */
export { geo3d, leereZwischenspeicher, vorbelege, beobachteAblage, GEOF_DISTANCE, UOM_METRE, type Funktion, type Wert } from './geo3d.ts';
export type { Wasm2D } from './ebene.ts';
export { lies, schreibe, literal, gleicheGeom, rundGleich } from './wkt.ts';

export { fakten, knoten, merkmal, ntZeile, IFCP, BSDDP, type Fakten, type Tripel, type Objekt } from './fakten/fakten.ts';
export { faktenGraph, faktenAusBytes, alsQuads, type Rdf, type FaktenGraph } from './fakten/graph.ts';
export type { Lite } from './fakten/lite.ts';
// TS.G (Regeln, SHACL)
export { ladeOntologie, pruefeRegeln, pruefeGraph, leseRegeln, wendeRegelnAn, liesSkolemisiert, zahlenKanonisch, kanonischeZahl,
  comunicaZahlenWieOxigraph, PRAEFIX, type Werkzeuge, type SparqlMotor, type N3Lib, type Ontologie, type Pruefung, type Regel,
  type Zeiten } from './regeln/index.ts';
export { oxigraphMotor, type OxigraphMotor, type OxigraphLib, type OxStore, type N3Text } from './regeln/oxigraph.ts';
export { pruefeShacl, type ShaclErgebnis, type ShaclWerkzeuge, type ShaclFabrik } from './shacl/index.ts';
// TS.R (Rezepte); Typen mit eigenem Namen, weil Regel, Store und Quad in src/regeln anders heissen
export { regelnAusOntologie, extensionFunctions, laufe, fehlerUngebunden, warnungenOhneBindungen, teilabfragenEigeneVariablen, existsMitBindungen, existsZwischenspeicher, filterUeberBind, billigeFehler, leereAggregateEineZeile, pyRepr, argument, ergebnis,
  type Regel as RezeptRegel, type Store as RezeptStore, type Engine as RezeptEngine, type Fabrik as RezeptFabrik,
  type Zaehler, type RegelErgebnis } from './rezepte/laeufer.ts';
export { doubleWieOxigraph, comunicaDoubleWieOxigraph, comunicaDoubleRechnen } from './rezepte/zahlen.ts';
// TS.K (Brücke Messgraph → Prüfeingang → Prüfpaket)
export { messeModell, type MessWerkzeuge } from './pruefen/messen.ts';
export { kontextAlsRdf, kontextIris, kennungsArten, parzellenIri, PARZELLE_OHNE_EGRID, type KennungsZahl } from './kontext/index.ts';
export { ZUORDNUNG_VORGABE, zuordnungAusQuads, type Kontextebene } from './kontext/zuordnung.ts';
// Live-Kontext, gleich für Viewer und CLI (Terrain, WFS-Umgebung, Parzelle api3, Zone GIS-ZH, Nachbargebäude)
export * from './kontext/geometrie2d.ts';
export * from './kontext/terrain.ts';
export * from './kontext/umgebung.ts';
export { ALTE_NAMENSRAEUME, alteNamensraeume, ALTE_NAMEN, alteNamen } from './kontext/altnamen.ts';
// Das Abrufprotokoll, damit auch die Abfragen der Anzeige im Viewer protokolliert werden
export { protokollFetch, type Abruf } from './kontext/protokoll.ts';
export * from './kontext/parzelle.ts';
export * from './kontext/nutzungsplanung.ts';
export * from './kontext/bodenbedeckung.ts';
export * from './kontext/zonendatei.ts';
export * from './kontext/nachbarn.ts';
export * from './kontext/live.ts';
export * from './kontext/ausfall.ts';
import { artVon, ausfallText, grundAusfall, type QuellenStatus } from './kontext/ausfall.ts';
/** API.1: Masse, deren Urteil ohne Terrain gleich bleibt (an A–E und den 6 Modellen des Prüfdurchlaufs geprüft, docs/api1.md). Fällt das
 *  Terrain aus, sind alle anderen «nicht prüfbar»: AZ, Gewerbeanteil und Gebäudelänge hängen über die Geschosse (Untergeschoss) und den
 *  Umriss (§ 2c ABV) vom Terrain ab, ohne dass sie in MASSE_AUS_TERRAIN stehen. */
export const OHNE_TERRAIN_GLEICH: readonly string[] = ['lichteHoehe', 'lichteHoeheHalbeFlaeche', 'gewaesserraumUeberschneidung'];
function ohneTerrainAusfall(urteile: readonly Urteil[], r3: readonly R3[], grund: string): { urteile: Urteil[]; r3: R3[] } {
  const weg = urteile.filter((u) => !OHNE_TERRAIN_GLEICH.includes(u.mass));
  const da = new Set(r3.map((x) => `${x.fokus}|${x.mass}`));
  const neu = weg.filter((u) => !da.has(`${u.fokus}|${u.mass}`) && da.add(`${u.fokus}|${u.mass}`)).map((u) => ({ fokus: u.fokus, grund, mass: u.mass }));
  return { urteile: urteile.filter((u) => OHNE_TERRAIN_GLEICH.includes(u.mass)), r3: [...r3, ...neu] };
}

/** API.1: Terrain fern jedes Modells (Südwestecke des LV95-Bereichs), wenn swissALTI3D nicht antwortet: es deckt kein Gebäude */
const TERRAIN_FERN = 'TIN Z (((2480000 1070000 0, 2480001 1070000 0, 2480000 1070001 0, 2480000 1070000 0)))';
import { NICHT_ERREICHBAR } from './kontext/umgebung.ts';
export { materialisiere, rezeptElemente, tinWkt, tinGeom } from './geometrie/index.ts';
export { netzeAusLite, schichtenAusLite, karteAusLite } from './geometrie/lite.ts';
export { messe } from './messen/messe.ts';
// TS.I14: Variante B, Soll aus der Atlas-Antwort in der Form einer Zonendatei (aus dem Viewer verschoben)
export { sollAlsZonendatei, hatSollShapes, type SollAlsZone, type SollDataset, type SollUmgebung } from './soll/atlas.ts';
// TS.B51: Variante B nach der Checkliste (P2-v051, drei Teile): Antwort lesen, Teile zusammenführen, Umwandler, Prompt füllen; gleich für Auswertung und Viewer
export { leseCheckAntwort, normalisiereWert, zoneTtl, ATLAS_QUELLE, rendernPlatzhalter, zonendateiAusTeilen, nameTeil, type CheckAntwort, type CheckPunkt, type ChecklistenElement, type Zelle, type PromptParzelle, type TeilLauf, type Konflikt, type ZonendateiAusTeilen } from './soll/checkliste.ts';
export { ontologieIndex, indexAusQuads, begriffHinweise, ontologieTexte, pruefeZonendatei, freigabeDateien, GRENZEN as ZONEN_GRENZEN, type Bericht as ZonenBericht, type Meldung as ZonenMeldung, type FehlenderBegriff } from './zonen/validator.ts';
// TS.I13: Einstieg Browser/Viewer, Comunica mit allen Angleichungen an einer Stelle (auch cli/umgebung.mjs)
export { comunicaMitAngleichungen, pruefeImBrowser, type ComunicaTeile, type BrowserWerkzeuge, type BrowserKontext } from './browser.ts';
export { r3OhneGeodienst, MASSE_AUS_GEODIENST, r3OhneQuelle, MASSE_AUS_LINIE, r3OhneTerrain, MASSE_AUS_TERRAIN, GRUND_TERRAIN, meldungenZonenLage, ZONE_ANTEIL_MIN, type ZonenLage } from './pruefen/leer.ts';
import { r3OhneGeodienst, r3OhneQuelle, r3OhneTerrain, r3OhneIsExternal, hinweiseOhneSeiten, hinweiseAzGegencheck, meldungenZonenLage, type ZonenLage } from './pruefen/leer.ts';
export { hoehenbezugHinweis, HOEHENBEZUG_LEER, HOEHENBEZUG_LHN95 } from './pruefen/hoehenbezug.ts';
import { hoehenbezugHinweis } from './pruefen/hoehenbezug.ts';
import { begriffHinweise, indexAusQuads } from './zonen/validator.ts';
import type { TerrainAntwort } from './kontext/terrain.ts';
import { projektierteHinweise, type Projektiert } from './kontext/projektiert.ts';
export { pruefEigenschaften, pruefEingang, lesePaket, urteilsMasse, type Urteil, type R3, type Hinweis, type Zustand, type ParzellenWerte } from './pruefen/za.ts';

import { fakten as bildeFakten } from './fakten/fakten.ts';
import { alsQuads, type Rdf, type Store as FaktenStore } from './fakten/graph.ts';
import type { Lite, Store as LiteStore } from './fakten/lite.ts';
import { ladeOntologie, liesSkolemisiert, pruefeRegeln, type Ontologie, type Werkzeuge, type Store as RegelStore } from './regeln/index.ts';
import { beoNachIfc43 } from './fakten/beo-ifc43.ts';
import { messeModell, type MessWerkzeuge, type N3Messen } from './pruefen/messen.ts';
import { lesePaket, leseErlasse, pruefEigenschaften, pruefEingang, type Hinweis, type R3, type Urteil, type Zustand, type Fabrik as ZaFabrik, type MusterStore } from './pruefen/za.ts';

/** Die Schlüssel der Geodienste. */
export type GeodienstSchluessel = 'parzelle' | 'avGebaeude' | 'verkehrsbaulinien' | 'waldabstandslinien' | 'waldgrenzen'
  | 'gewaesserabstandslinien' | 'strassengebiet' | 'bodenflaechen' | 'gewaesserraum';
/** Ein Eintrag eines Geodienstes: Geometrie (WKT, EPSG:2056) und Merkmale. */
export interface Geodienst {
  wkt: string;
  /** egrid (Parzelle, Strassengebiet) und egid (AV-Gebäude) geben die feste Kennung (src/kontext/index.ts kontextIris);
   *  datenstand (xsd:date) ist der Stand des Objekts im Dienst (AV bearbeitungsdatum, Abstandslinien publiziertab).
   *  bfs (BFS-Nummer der Gemeinde), adresse (EGAID, nur bei genau einer Adresse des Gebäudes), strasse (ESID, durch
   *  Leerzeichen getrennt) geben die Verweise auf die amtlichen URIs (kontext.ttl ivhba:verweis); die Regeln lesen sie nicht */
  merkmale?: { label?: string; bodenArt?: string; quelle?: string; strassenname?: string; egrid?: string; egid?: string; objid?: string; datenstand?: string;
    bfs?: string; adresse?: string; strasse?: string };
}

export interface Kontext {
  /** Funktionen aus @ifc-lite/parser und RelationshipType aus @ifc-lite/data (TS.F, src/fakten/lite.ts) */
  ifclite: Lite;
  /** RDF/JS: DataFactory und Store-Klasse (N3.DataFactory, N3.Store) für den Fakten-Graphen */
  rdf: Rdf;
  /** n3, Regelmotor (oxigraphMotor oder Comunica), shacl-engine für Regeln und SHACL (TS.G, TS.I). Ohne sie bleiben «regeln» und «shacl» offen. Mit Comunica ruft die Hülle vorher
   *  comunicaZahlenWieOxigraph(DecimalLiteral) und comunicaDoubleWieOxigraph(DoubleLiteral) auf. */
  werkzeuge?: Werkzeuge;
  /** Ontologie als Text, in der Reihenfolge ivhb.ttl, messung.ttl, sia416.ttl, regeln.ttl, ivhb-zh.ttl, recht-zh.ttl, recht-gemeinden.ttl, kontext.ttl; die Hülle lädt die Dateien */
  ontologie?: Array<{ name: string; turtle: string }>;
  /** Ontologie/erlasse.ttl als Text (Gesetzesstellen mit Label, Link, Stand). Nicht im Regelgraphen, kann kein Urteil ändern;
   *  der Kern liest daraus nur label, link und stand für Urteil.rechtsgrundlage. Ohne: label = lokaler Name der Stelle. */
  erlasse?: string;
  /** Massgebendes Terrain als TIN Z (EPSG:2056) um die Umrisse der Baukörper; der Kern ruft es nach dem Messen der Umrisse auf.
   *  TS.H2: als { tin, hinweise } kommen die Hinweise (z. B. Kachel nicht in LN02) ins Prüfpaket */
  terrain?: (umrisse: string[]) => Promise<string | TerrainAntwort>;
  /** Nachbargebäude (ivhba:AVGebaeude) zu den Umrissen der Baukörper; der Kern ruft es mit dem Terrain auf (K1b, z. B.
   *  nachbarnAusUmrissen). Ersetzt geodienste.avGebaeude. `leer`: keine Nachbarsuche möglich, `grund` sagt warum */
  nachbarn?: (umrisse: string[]) => Promise<{ avGebaeude: Geodienst[]; leer?: boolean; grund?: string; hinweise?: string[] }>;
  /** Antworten der Geodienste je Schlüssel */
  geodienste?: Partial<Record<GeodienstSchluessel, Geodienst[]>>;
  /** Geodienste, die leer blieben, je Schlüssel der Grund (umgebungHolen.leer, z. B. «Geodienst lieferte keine Bodenbedeckung»,
   *  «Geodienst nicht erreichbar»); die betroffenen Urteile stehen dann in r3 mit diesem Grund (pruefen/leer.ts) */
  leer?: Partial<Record<GeodienstSchluessel, string>>;
  /** API.1: Quellen, die auch nach einer Wiederholung nicht antworteten; kommen als Hinweis und als `ausfaelle` ins Prüfpaket */
  ausfaelle?: import('./kontext/ausfall.ts').QuellenStatus[];
  /** ERS.2: projektierte Linien und Flächen (Rechtsstatus laufendeAenderung…); nur Hinweise, kein Urteil */
  projektiert?: Projektiert[];
  /** Wald- oder Gewässerabstandslinien: Ebene da, keine Linie in Kraft */
  ohneWaldabstandslinie?: boolean;
  ohneGewaesserabstandslinie?: boolean;
  /** Grundstücksfläche (ivhb:katasterFlaeche) und Grünfläche der Parzelle als Dezimaltext */
  katasterFlaeche?: string;
  gruenflaeche?: string;
  /** Sollwerte der Zone (Zonengraph oder Atlas-Antwort) als Turtle */
  zonen?: string;
  /** Messen in TS (Schritt 3): Comunica, oxigraph, geo3d.ttl und die Netze (V2) oder Pythons ein.nt (V1); braucht wasm und werkzeuge */
  messen?: MessWerkzeuge;
  /** Messgraph als Turtle (Messwerte-Datei von messwerte_sparql.py) statt des Messens in TS; Name des Modells für die Parzelle */
  messwerte?: string;
  modell?: string;
  /** KOR.10: Lage der Parzelle in den Zonen (aus dem Kontext live) für die Meldungen «mehrere Zonen» und «keine Zonendatei» */
  zonenLage?: ZonenLage;
  /** ifc-lite-WASM (initialisiert); erst für das Messen nötig */
  wasm?: import('./ebene.ts').Wasm2D;
}

export interface Optionen {
  /** true: das Ergebnis trägt die Graphen (Fakten, nach den Regeln); nicht als JSON gedacht */
  mitGraph?: boolean;
}

export interface Pruefpaket {
  kopf: { paket: '@pruefung/baurecht'; stand: string; messweg: 'ts'; messgraph: 'ts' | 'python' | 'keiner'; modell?: string; regelmotor?: string; messeingang?: 'v1' | 'v2' };
  urteile: Urteil[];
  r3: R3[];
  hinweise: Hinweis[];
  zustaende: Zustand[];
  /** SHACL R2/R3 (Anzahl Meldungen, conforms) */
  shacl?: { conforms: boolean; meldungen: number };
  /** Zeit und Umfang je Schritt */
  schritte: Record<string, { ms: number; tripel?: number }>;
  /** Schritte, die noch nicht verdrahtet sind oder denen eine Eingabe fehlte */
  offen: string[];
  /** API.1: ausgefallene Quellen (nur bei einem Ausfall) */
  ausfaelle?: import('./kontext/ausfall.ts').QuellenStatus[];
  graph?: { fakten: FaktenStore; regeln?: RegelStore; messen?: unknown[] };
}

const IVHB = 'https://w3id.org/ivhb#';
const IVHBA_ANZEIGE = ['linieVon', 'flaecheVon', 'elementVon'].map((x) => 'https://w3id.org/ivhb/ableitung#' + x);
const jetzt = (): number => (globalThis as unknown as { performance: { now(): number } }).performance.now();

const ontologieMerken = new WeakMap<object, Ontologie>();
const begriffIndexMerken = new WeakMap<object, ReturnType<typeof indexAusQuads>>();
const erlasseMerken = new Map<string, MusterStore>();   // erlasse.ttl einmal parsen je Text (nur der letzte)

/** Prüfung eines Modells aus den IFC-Bytes: lesen mit ifc-lite, dann pruefeStore. */
export async function pruefe(ifc: Uint8Array, kontext: Kontext, optionen: Optionen = {}): Promise<Pruefpaket> {
  const t = jetzt();
  const ab = ifc.buffer.slice(ifc.byteOffset, ifc.byteOffset + ifc.byteLength) as ArrayBuffer;
  const store = await new kontext.ifclite.IfcParser().parseColumnar(ab, { disableWorkerScan: true });
  const ms = jetzt() - t;
  const p = await pruefeStore(store, kontext, optionen);
  p.schritte = { parsen: { ms }, ...p.schritte };
  return p;
}

/** Prüfung eines schon geparsten Modells (IfcDataStore von ifc-lite, z. B. das im MCP geladene). */
export async function pruefeStore(store: LiteStore, kontext: Kontext, optionen: Optionen = {}): Promise<Pruefpaket> {
  const schritte: Pruefpaket['schritte'] = {};
  const offen: string[] = [];
  let t = jetzt();
  const schritt = (name: string, tripel?: number) => { const n = jetzt(); schritte[name] = { ms: n - t, ...(tripel === undefined ? {} : { tripel }) }; t = n; };

  // 1. Fakten
  const f = bildeFakten(kontext.ifclite, store);
  // TS.H2: Hinweise des Terrain-Rückrufs sammeln; ans Messen geht nur das TIN (Text wie bisher)
  const terrainHinweise: string[] = [];
  let umrisseDesKerns: string[] = [];   // ERS.2: für die Hinweise zu den projektierten Linien
  const kt = kontext.terrain;
  // API.1: ohne Antwort (auch nach einer Wiederholung) geht die Prüfung ohne Terrain weiter: ein Terrain fern des Modells, das kein
  // Gebäude deckt; dann gilt der bestehende Weg «Terrain deckt das Gebäude nicht» (r3OhneTerrain) mit dem Grund des Ausfalls.
  let terrainAusfall: QuellenStatus | undefined;
  const terrain = kt && (async (umrisse: string[]) => {
    umrisseDesKerns = umrisse;
    const hole = async () => { const x = await kt(umrisse); if ((typeof x === 'string' ? x : x.tin) === '') throw new Error('kein Terrain (leer)'); return x; };
    let r: Awaited<ReturnType<typeof kt>>;
    try { r = await hole(); }
    catch (e1) {
      let e = e1;
      if ((e1 as Error)?.name !== 'KontextNichtPruefbar') { try { r = await hole(); e = undefined; } catch (e2) { e = e2; } }   // live: schon wiederholt
      if (e !== undefined) {
        terrainAusfall = { name: 'Terrain swissALTI3D', dienst: 'data.geo.admin.ch', status: artVon(e), zeit: new Date().toISOString(), versuche: 2,
          grund: e instanceof Error ? e.message : String(e) };
        return TERRAIN_FERN;
      }
    }
    r = r!;
    if (typeof r === 'string') return r;
    for (const h of r.hinweise ?? []) if (!terrainHinweise.includes(h)) terrainHinweise.push(h);
    return r.hoehenbezug?.length ? { tin: r.tin, hoehenbezug: r.hoehenbezug } : r.tin;   // ivhb:hoehenbezug am Terrain
  });
  const faktenGraph = new kontext.rdf.Store(alsQuads(kontext.rdf.fabrik, f.liste));
  schritt('fakten', f.tripel.size);

  // 2. Messen: in TS (kontext.messen) oder der Messgraph von Python (kontext.messwerte)
  const w = kontext.werkzeuge;
  let mess: MusterStore | undefined, messgraph: 'ts' | 'python' | 'keiner' = 'keiner', messweg: 'v1' | 'v2' | undefined;
  let messQuads: unknown[] | undefined;
  const leer: Partial<Record<GeodienstSchluessel, string>> = { ...kontext.leer };
  const ausfallNachbarn: QuellenStatus[] = [];
  let ohneTerrain: string[] = [];
  let ohneIsExternal: Array<[string, string[]]> = [];
  let nachbarHinweise: string[] = [];
  let ohneSeiten: { schluessel: string[]; mindestlaenge: number } | undefined;
  let azGegencheck: NonNullable<Awaited<ReturnType<typeof messeModell>>['messgraph']['azGegencheck']> = [];
  if (kontext.messwerte !== undefined && w) {
    // Pythons Messgraph trägt BEO-Klassen; über die Gleichsetzungstabelle auf ifc43
    mess = new w.n3.Store(beoNachIfc43(liesSkolemisiert(w.n3, kontext.messwerte, 'mess') as never, w.n3.DataFactory as never) as never) as unknown as MusterStore;
    messgraph = 'python';
    schritt('messgraph_lesen', (mess as unknown as { size: number }).size);
  } else if (kontext.messen && w && kontext.wasm && kontext.ontologie) {
    const n3 = w.n3 as unknown as N3Messen;
    const r = await messeModell({ n3, lite: kontext.ifclite, store, fakten: alsQuads(kontext.rdf.fabrik, f.liste) as never, kontext,
      ontologie: kontext.ontologie, werkzeuge: kontext.messen, wasm: kontext.wasm, terrain, nachbarn: kontext.nachbarn, modell: kontext.modell ?? 'modell', zonen: kontext.zonen });
    if (r.nachbarnLeer === NICHT_ERREICHBAR) {   // API.1: Nachbarsuche ohne Antwort (zweimal): Quelle mit Grund, als Ausfall
      const s: QuellenStatus = { name: 'Nachbargebäude (Bodenbedeckung)', dienst: 'maps.zh.ch', status: 'fehler', zeit: new Date().toISOString(), versuche: 2, grund: 'keine Antwort' };
      ausfallNachbarn.push(s); leer.avGebaeude = grundAusfall(s);
    } else if (r.nachbarnLeer) leer.avGebaeude = r.nachbarnLeer;
    nachbarHinweise = r.nachbarnHinweise ?? [];   // ERS.1: Ersatzbau
    ohneTerrain = r.messgraph.ohneTerrain;
    ohneIsExternal = r.messgraph.ohneIsExternal ?? [];
    ohneSeiten = r.messgraph.ohneSeiten;
    azGegencheck = r.messgraph.azGegencheck ?? [];
    for (const [k, ms] of Object.entries(r.schritte)) schritte['messen_' + k] = { ms };
    schritte['messen_regeln'] = { ms: r.messgraph.ms.regeln }; schritte['messen_abfragen'] = { ms: r.messgraph.ms.abfragen };
    schritte['messen_schreiben'] = { ms: r.messgraph.ms.schreiben };
    const df = w.n3.DataFactory;
    const sk = (x: { termType: string; value: string }) => (x.termType === 'BlankNode' ? df.namedNode('urn:skolem:mess:' + x.value) : x);
    messQuads = r.messgraph.quads;
    mess = new w.n3.Store(r.messgraph.quads.map((q) => df.quad(sk(q.subject) as never, q.predicate as never, sk(q.object) as never))) as unknown as MusterStore;
    messgraph = 'ts'; messweg = r.weg;
    t = jetzt();
    schritte['messen'] = { ms: Object.values(r.schritte).reduce((x, y) => x + y, 0), tripel: (mess as unknown as { size: number }).size };
    if (Object.keys(r.messgraph.fehlt).length) offen.push('messen: fehlende Funktionen ' + Object.keys(r.messgraph.fehlt).join(', '));
  } else {
    offen.push('messen');
  }

  // 3. Prüfeingang, Regeln, SHACL
  const paket: Pruefpaket = {
    kopf: { paket: '@pruefung/baurecht', stand: 'TS.I', messweg: 'ts', messgraph, ...(messweg ? { messeingang: messweg } : {}), modell: kontext.modell, ...(w?.motorName ? { regelmotor: w.motorName } : {}) },
    urteile: [], r3: [], hinweise: [], zustaende: [], schritte, offen,
  };
  if (!w || !kontext.ontologie || !kontext.zonen || !mess) {
    offen.push('regeln', 'shacl');
  } else {
    let onto = ontologieMerken.get(kontext.ontologie);
    if (!onto) { onto = ladeOntologie(w, kontext.ontologie.map((o) => o.turtle)); ontologieMerken.set(kontext.ontologie, onto); }
    schritt('ontologie');
    const df = w.n3.DataFactory as unknown as ZaFabrik;
    const zonen = liesSkolemisiert(w.n3, kontext.zonen, 'zonen');
    const daten = pruefEingang(df, mess, zonen as never, kontext.modell ?? 'modell', {
      katasterFlaeche: kontext.katasterFlaeche, gruenflaeche: kontext.gruenflaeche,
      ohneWaldabstandslinie: kontext.ohneWaldabstandslinie, ohneGewaesserabstandslinie: kontext.ohneGewaesserabstandslinie,
    }, pruefEigenschaften(onto.quads as never), undefined, [...new Set(onto.quads.filter((q) => IVHBA_ANZEIGE.includes(q.predicate.value)
      || (q.predicate.value === 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type' && /^https:\/\/w3id\.org\/ivhb\/ableitung#\w+Anzeige$/.test(q.subject.value))).map((q) => q.subject.value))]);
    schritt('pruefeingang', daten.length);
    const p = await pruefeRegeln(w, onto, daten as never);
    schritt('regeln_shacl', p.graph.size);
    let erlasse: MusterStore | undefined;
    let erlasseHinweis: Hinweis | undefined;
    if (kontext.erlasse) {
      erlasse = erlasseMerken.get(kontext.erlasse);
      if (!erlasse) {
        const r = leseErlasse(w.n3 as never, kontext.erlasse);   // Parse-Fehler: kein Abbruch, nur Hinweis
        erlasse = r.erlasse; erlasseHinweis = r.hinweis;
        if (erlasse) { erlasseMerken.clear(); erlasseMerken.set(kontext.erlasse, erlasse); }
      }
    }
    const e = lesePaket(df, p.graph as unknown as MusterStore, p.ergebnisse.map((r) => r.fokus), erlasse);
    Object.assign(paket, e, { shacl: { conforms: p.conforms, meldungen: p.ergebnisse.length } });
    if (erlasseHinweis) paket.hinweise = [...paket.hinweise, erlasseHinweis];
    // Auffanggefäss B: Begriffe der Zonendatei, die die Ontologie nicht kennt, als Hinweis (Urteile bleiben)
    let index = begriffIndexMerken.get(onto);
    if (!index) { index = indexAusQuads(onto.quads as never); begriffIndexMerken.set(onto, index); }
    paket.hinweise = [...paket.hinweise, ...begriffHinweise(kontext.zonen, index, w.n3.Parser as never)];
    if (Object.keys(leer).length) paket.r3 = [...paket.r3, ...r3OhneGeodienst(df, p.graph as unknown as MusterStore, e.urteile, leer)];
    if (Object.keys(leer).length) Object.assign(paket, r3OhneQuelle(df, p.graph as unknown as MusterStore, paket.urteile, paket.r3, leer));   // API.1
    if (ohneTerrain.length) Object.assign(paket, r3OhneTerrain(df, p.graph as unknown as MusterStore, paket.urteile, paket.r3, ohneTerrain, kontext.geodienste,
      terrainAusfall ? grundAusfall(terrainAusfall) : undefined));
    if (terrainAusfall) Object.assign(paket, ohneTerrainAusfall(paket.urteile, paket.r3, grundAusfall(terrainAusfall)));
    if (ohneIsExternal.length) paket.r3 = r3OhneIsExternal(paket.r3, ohneIsExternal);
    if (ohneSeiten) paket.hinweise = [...paket.hinweise, ...hinweiseOhneSeiten(ohneSeiten)];
    const azh = hinweiseAzGegencheck(paket.urteile, azGegencheck);
    if (azh.length) paket.hinweise = [...paket.hinweise, ...azh];
    schritt('paket_lesen');
    if (optionen.mitGraph) paket.graph = { fakten: faktenGraph, regeln: p.graph, messen: messQuads };
    // ERS.2: projektierte Linien und Flächen als Hinweis; Waldabstand nach § 262 PBG aus der Ontologie (kein neuer Wert)
    if (kontext.projektiert?.length && umrisseDesKerns.length) {
      const wa = onto.quads.find((q) => q.subject.value === IVHB + 'ZH_WaldAbstand_Kanton' && q.predicate.value === IVHB + 'wert')?.object.value;
      const ph = projektierteHinweise(umrisseDesKerns, kontext.projektiert, wa !== undefined && Number.isFinite(Number(wa)) ? Number(wa) : undefined);
      paket.hinweise = [...paket.hinweise, ...ph.map((text) => ({ fokus: '', text }))];
    }
  }
  // API.1: ausgefallene Quellen als ein Hinweis über dem Ergebnis; ohne Ausfall nichts
  const ausfaelle = [...(kontext.ausfaelle ?? []), ...ausfallNachbarn, ...(terrainAusfall ? [terrainAusfall] : [])].filter((s) => s.status !== 'ok');
  if (ausfaelle.length) { paket.ausfaelle = ausfaelle; paket.hinweise = [{ fokus: '', text: ausfallText(ausfaelle) }, ...paket.hinweise]; }
  if (optionen.mitGraph && !paket.graph) paket.graph = { fakten: faktenGraph };
  const hb = hoehenbezugHinweis(f.hoehenbezug);                                  // TS.H2: nur ein Hinweis, Urteile bleiben
  if (hb) paket.hinweise = [...paket.hinweise, hb];
  if (terrainHinweise.length) paket.hinweise = [...paket.hinweise, ...terrainHinweise.map((text) => ({ fokus: f.hoehenbezug?.fokus ?? '', text }))];
  if (nachbarHinweise.length) paket.hinweise = [...paket.hinweise, ...nachbarHinweise.map((text) => ({ fokus: '', text }))];
  if (kontext.zonenLage) {   // KOR.10: nur Meldungen
    const zl = meldungenZonenLage(kontext.zonenLage, kontext.modell ?? 'modell');
    paket.r3 = [...paket.r3, ...zl.r3]; paket.hinweise = [...paket.hinweise, ...zl.hinweise];
  }
  return paket;
}

/** Fakten-Graph aus den IFC-Bytes (TS.F); bleibt für Vergleiche, pruefe(…, {mitGraph: true}) gibt ihn auch heraus. */
export async function pruefGraph(ifc: Uint8Array, kontext: Pick<Kontext, 'ifclite' | 'rdf'>) {
  const { faktenGraph } = await import('./fakten/graph.ts');
  return faktenGraph(kontext.ifclite, kontext.rdf, ifc);
}
// IDS 1.0 aus der Ontologie (erkennung.ttl, merkmale.ttl)
export { erzeugeIds, idsEntitaet, type IdsInfo, type IdsQuad, type IdsTerm } from './ids/ids.ts';

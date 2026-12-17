/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// TS.F: Faktenschicht IFC -> Rohgraph wie tools/dispatcher/fakten.py (python-referenz f2675e1), gleiche IRIs und Literale.
// Grundlage: Probe reports/drafts/fl1/fakten-ifclite.mjs. Dazu: der indirekte Container wie ue.get_container und
// die Höhe in Weltkoordinaten wie fakten._welthoehe mit baukasten._kartenumrechnung.
// Bewusst weggelassen (offener Stufe-2-Punkt): Merkmale aus IfcPreDefinedPropertySet (Panel, Lining) und Werte «.U.»
// (fakten.py schreibt «UNKNOWN»); ifc-lite liest beides nicht. Der Vergleich zählt sie getrennt.
// Je Block steht die Zeile in fakten.py, die er nachbildet.
// Welche IFC-Klasse welcher Begriff wird und welche Angabe wohin kommt, steht als Erkennungsregel in
// ontologie/erkennung.ttl (Tabelle erkennung.ts); hier nur der Durchlauf und die Funktionen für ivhba:berechnetDurch.
import type { Lite, Merkmal, Roh, Store } from './lite.ts';
import { IFC43, IFC43_OBER } from './ifc43.ts';
import { BEO_IFC43, mitOberklassen, psetName } from './beo-ifc43.ts';
import { ERKENNUNG, ERKENNUNG_KONTEXT, ERKENNUNG_SCHREIBWEISEN, type ErkAbbildung, type ErkKontext } from './erkennung.ts';

const BOT = 'https://w3id.org/bot#';
export const IFCP = 'https://w3id.org/ivhb/ifcp/';
export const BSDDP = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
const XSD = 'http://www.w3.org/2001/XMLSchema#';
const SUBCLASS = 'http://www.w3.org/2000/01/rdf-schema#subClassOf';
// Bauteilklassen aus bSDD IFC 4.3 statt BEO v0.1.1 (fakten.py:30/:38 schreibt noch BEO).
// Typ = ifc43:<Klasse><PREDEFINEDTYPE>, wenn bSDD diesen Untertyp kennt, sonst ifc43:<Klasse>; USERDEFINED/NOTDEFINED -> Klasse;
// IfcWallStandardCase -> IfcWall. Klassen, die IFC 4.3 nicht kennt (z. B. IfcSlabStandardCase), bleiben nur bot:Element, wie bisher
// ohne BEO-Klasse. Jedes Element ist bot:Element (BOT bleibt). Der Klassenbaum der verwendeten Klassen steht als rdfs:subClassOf im
// Graphen, und jedes Element trägt seine Klasse samt allen Oberklassen als rdf:type (RDFS-Abschluss), die Abfragen lesen «a ifc43:IfcSlab». Tabelle ifc43.ts, erzeugt aus ontologie/extern/bsdd-ifc43.ttl.
// Schreibweise für ifcp:ifcKlasse wie ifcopenshell is_a() (unverändert die Klassen der früheren BEO-Tabelle)
// Aus der Gleichsetzungstabelle (BEO-Namen ohne Untertyp), statt einer zweiten Liste; dazu IfcWallStandardCase (IFC 2x3/4)
const SCHREIBWEISE_KLASSEN = [...Object.entries(BEO_IFC43).filter(([b]) => !b.includes('-')).map(([, k]) => k), 'IfcWallStandardCase'];
const IFC43_CODE = new Map(Object.keys(IFC43_OBER).map((k) => [k.toUpperCase(), k]));
/** ifc43-Code eines Elements (Klasse in beliebiger Schreibweise, PredefinedType ohne Punkte) oder undefined. */
export function ifc43Klasse(klasse: string, pt: string): string | undefined {
  const basis = IFC43_CODE.get(klasse.toUpperCase() === 'IFCWALLSTANDARDCASE' ? 'IFCWALL' : klasse.toUpperCase());
  if (!basis) return undefined;
  if (pt && pt !== 'USERDEFINED' && pt !== 'NOTDEFINED') {
    const u = IFC43_CODE.get((basis + pt).toUpperCase());
    if (u && IFC43_OBER[u] === basis) return u;
  }
  return basis;
}
const QCOUNT = 3;   // QuantityType.Count (@ifc-lite/data types.d.ts)

/** Python quote(safe="!*'()") wie encodeURIComponent; ifcp: zusätzlich «.» frei (fakten.py:45). */
export const merkmal = (pset: string, name: string): string =>
  pset.startsWith('Pset_') ? BSDDP + encodeURIComponent(name) : IFCP + encodeURIComponent(`${pset}.${name}`).replace(/%2E/g, '.');
export const knoten = (gid: string): string => `urn:ifc:${gid}`;
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
/** Objekt eines Tripels: IRI oder Literal (ohne Datentyp: einfacher Text, xsd:string). */
export type Objekt = { art: 'iri'; wert: string } | { art: 'lit'; wert: string; typ?: string };
/** Ein Tripel; Subjekt und Prädikat sind immer IRIs (urn:ifc:<GlobalId>). */
export interface Tripel { s: string; p: string; o: Objekt }
/** N-Triples-Zeile eines Tripels. */
export function ntZeile(t: Tripel): string {
  const o = t.o.art === 'iri' ? `<${t.o.wert}>` : `"${esc(t.o.wert)}"${t.o.typ ? `^^<${t.o.typ}>` : ''}`;
  return `<${t.s}> <${t.p}> ${o} .`;
}
const iri = (x: string): Objekt => ({ art: 'iri', wert: x });
const text = (v: string): Objekt => ({ art: 'lit', wert: v });
const dbl = (v: number): Objekt => ({ art: 'lit', wert: String(v), typ: XSD + 'double' });
const ganz = (v: number): Objekt => ({ art: 'lit', wert: String(v), typ: XSD + 'integer' });
const bool = (v: boolean): Objekt => ({ art: 'lit', wert: String(v), typ: XSD + 'boolean' });

/** Python kennt den Datentyp aus dem IFC-Wert (IfcInteger -> int, sonst float); ifc-lite liefert number und dataType (:53 _lit). */
function wertLit(p: Merkmal): Objekt {
  const v = p.value;
  if (typeof v === 'number') return /INTEGER|COUNT/i.test(p.dataType ?? '') ? ganz(v) : dbl(v);
  if (typeof v === 'boolean') return bool(v);
  if (typeof v === 'string' && /^\.(T|F)\.$/.test(v)) return bool(v === '.T.');
  return text(String(v));
}

export interface Fakten {
  /** N-Triples-Zeilen, ohne Doppel. */
  tripel: Set<string>;
  /** Dieselben Tripel als Werte, in derselben Reihenfolge (für RDF/JS-Quads, src/fakten/graph.ts). */
  liste: Tripel[];
  schema: string;
  laengenmassstab: number;
  /** Gab es eine IfcMapConversion, die nicht die Identität ist (wie baukasten._kartenumrechnung)? */
  kartenumrechnung: boolean;
  /** TS.H2: VerticalDatum der ersten IfcProjectedCRS, roh und getrimmt ('' = leer); fehlt ohne IfcProjectedCRS. Fokus: das erste
   *  IfcBuilding (wie die Hinweise der Regeln). */
  hoehenbezug?: { vertikal: string; fokus: string };
}

/** Rohgraph eines geparsten Modells (IfcParser.parseColumnar). lite: Funktionen aus @ifc-lite/parser und @ifc-lite/data. */
export function fakten(lite: Lite, store: Store): Fakten {
  const E = store.entities, R = store.relationships, T = lite.RelationshipType;
  const schema = store.schemaVersion;
  const zeilen = new Set<string>();
  const liste: Tripel[] = [];
  const add = (s: string, p: string, o: Objekt) => {
    const t: Tripel = { s, p, o }, z = ntZeile(t);
    if (!zeilen.has(z)) { zeilen.add(z); liste.push(t); }
  };

  const ketten = new Map<string, string[]>();
  const kette = (k: string) => { let c = ketten.get(k); if (!c) { c = (lite.getInheritanceChainAcrossSchemas(k, schema) ?? []).map((x) => x.toUpperCase()); ketten.set(k, c); } return c; };
  const istA = (id: number, klasse: string) => kette(E.getTypeName(id)).includes(klasse.toUpperCase());
  const alle = [...store.entityIndex.byType.values()].flat();
  const vom = (klasse: string) => alle.filter((id) => istA(id, klasse)).sort((a, b) => a - b);
  const attrs = (id: number) => new Map(lite.extractAllEntityAttributes(store, id).map((a) => [a.name, a.value]));
  const ext = new lite.EntityExtractor(store.source);
  const roh = (id: number): Roh[] => ext.extractEntity(store.entityIndex.byId.get(id))?.attributes ?? [];
  const gid = (id: number) => E.getGlobalId(id);
  const erstes = (id: number, typ: number) => R.getRelated(id, typ, 'inverse')[0];
  // PT.1 (David 10.12.2026 «Type ist auch okay»): wirksamer PredefinedType nach IFC 4.3. Ein echter Wert am Typ (IfcRelDefinesByType,
  // nicht leer, NOTDEFINED oder USERDEFINED) geht vor; sonst der Wert der Instanz. Revit 27 schreibt ihn nur noch am Typ.
  const ptText = (v: unknown) => String(v ?? '').replace(/\./g, '').trim();
  const echterPt = (pt: string) => pt !== '' && pt !== 'NOTDEFINED' && pt !== 'USERDEFINED';
  const wirksamerPt = (id: number, a: Map<string, unknown>) => {
    const typ = erstes(id, T.DefinesByType);
    const vomTyp = typ === undefined ? '' : ptText(attrs(typ).get('PredefinedType'));
    return echterPt(vomTyp) ? vomTyp : ptText(a.get('PredefinedType'));
  };

  // ifcopenshell gibt is_a() in der Schreibweise des Schemas (IfcWallStandardCase); ifc-lite den Typnamen gross oder gemischt
  const SCHREIBWEISE = new Map(SCHREIBWEISE_KLASSEN.concat(['IfcBuilding', 'IfcBuildingStorey', 'IfcSpace']).map((k) => [k.toUpperCase(), k]));
  const normKlasse = (k: string) => SCHREIBWEISE.get(k.toUpperCase()) ?? k;

  // Psets und Qto, eigene und vom Typ geerbte (ue.get_psets, fakten.py:80). Listen und «id» fallen weg wie in Python.
  function merkmale(id: number, s: string) {
    const typ = lite.extractTypePropertiesOnDemand(store, id);
    for (const ps of lite.mergeInheritedPropertySets(lite.extractPropertiesOnDemand(store, id), typ?.properties ?? []))
      for (const p of ps.properties) {
        if (p.name === 'id' || p.value === null || p.value === undefined || Array.isArray(p.value)) continue;
        const m = merkmal(psetName(ps.name), p.name);   // CustomPset_… -> Ivhb_…; ivhba:schreibweise wie bei den Mengen
        add(s, ERKENNUNG_SCHREIBWEISEN[m] ?? m, wertLit(p));
      }
    const tq = lite.extractTypeQuantitiesOnDemand(store, id);
    for (const qs of lite.mergeInheritedPropertySets(lite.extractQuantitiesOnDemand(store, id), tq?.quantities ?? []))
      for (const q of qs.quantities) {
        if (q.value === null || q.value === undefined) continue;
        const p = merkmal(qs.name, q.name);   // ivhba:schreibweise (erkennung.ttl): z. B. IFC4X3 GrossFootPrintArea -> GrossFootprintArea
        add(s, ERKENNUNG_SCHREIBWEISEN[p] ?? p, Number.isInteger(q.value) && q.type === QCOUNT ? ganz(q.value) : dbl(q.value));
      }
  }

  // :99 Klassifikationen: ifcp:Klassifikation.<System> = Identification, sonst Name
  function klassifikationen(id: number, s: string) {
    for (const k of lite.extractClassificationsOnDemand(store, id)) {
      const wert = k.identification ?? k.name;
      if (wert && k.system) add(s, merkmal('Klassifikation', k.system), text(String(wert)));
    }
  }

  // CW.1: Material des Elements (IfcRelAssociatesMaterial, die letzte gewinnt; sonst das seines Typs): Name und Kategorie jedes
  //   IfcMaterial, auch in Schichten, Bestandteilen und Listen. Für die Glasteile einer Vorhangfassade (Fensterfläche).
  let matZu: Map<number, number> | undefined;
  function materialNamen(id: number): string[] {
    if (!matZu) {
      matZu = new Map();
      for (const rel of [...(store.entityIndex.byType.get('IFCRELASSOCIATESMATERIAL') ?? [])].sort((a, b) => a - b)) {
        const a = roh(rel) as unknown[], objekte = a[4], mat = a[5];
        if (Array.isArray(objekte) && typeof mat === 'number') for (const o of objekte) if (typeof o === 'number') matZu.set(o, mat);
      }
    }
    const aus: string[] = [];
    const lies = (m: unknown, tiefe: number): void => {
      if (typeof m !== 'number' || tiefe > 8) return;
      const t = E.getTypeName(m).toUpperCase(), a = roh(m) as unknown[];
      if (t === 'IFCMATERIAL') { for (const v of [a[0], a[2]]) if (typeof v === 'string' && v.trim()) aus.push(v.trim()); }
      else if (t === 'IFCMATERIALLAYERSETUSAGE' || t === 'IFCMATERIALLAYER') lies(a[0], tiefe + 1);
      else if (t === 'IFCMATERIALLAYERSET' || t === 'IFCMATERIALLIST') { if (Array.isArray(a[0])) for (const x of a[0]) lies(x, tiefe + 1); }
      else if (t === 'IFCMATERIALCONSTITUENTSET' || t === 'IFCMATERIALPROFILESET') { if (Array.isArray(a[2])) for (const x of a[2]) lies(x, tiefe + 1); }
      else if (t === 'IFCMATERIALCONSTITUENT' || t === 'IFCMATERIALPROFILE') lies(a[2], tiefe + 1);
      else if (t === 'IFCMATERIALPROFILESETUSAGE') lies(a[0], tiefe + 1);
    };
    const typ = erstes(id, T.DefinesByType);
    lies(matZu.get(id) ?? (typ === undefined ? undefined : matZu.get(typ)), 0);
    return [...new Set(aus)];
  }

  // ue.get_container: direkt enthalten, sonst über den Elternteil (Aggregat, Öffnung, die es füllt, Bauteil, das die Öffnung
  // schneidet) weiter nach oben. IfcRelNests (get_nest) kennt ifc-lite nicht als Beziehung [O: in den 30 Modellen 0 Mal].
  function container(id: number, tiefe = 0): number | undefined {
    const c = erstes(id, T.ContainsElements);
    if (c !== undefined || tiefe > 64) return c;
    const eltern = erstes(id, T.Aggregates) ?? erstes(id, T.FillsElement) ?? erstes(id, T.VoidsElement);
    return eltern === undefined ? undefined : container(eltern, tiefe + 1);
  }

  // Kontext-Regeln (erkennung.ttl, ohne Tripel): Entität und gelesene Attribute aus der Regel, die Rechnung hier.
  // wert(r, id, Name) liest nur ein Attribut, das die Regel nennt (sonst Fehler); fehlt es im IFC ($), ist es undefined.
  const kontextRegel = (f: string) => {
    const r = ERKENNUNG_KONTEXT.find((x) => x.funktion === f);
    if (!r) throw new Error(`fakten: keine Kontext-Regel für die Funktion «${f}» (erkennung.ttl, FUNKTION in erkennung-uebersetzen.mjs)`);
    return r;
  };
  const wert = (r: ErkKontext, id: number, name: string) => {
    if (!r.attribute.includes(name)) throw new Error(`fakten: ${r.id} nennt das Attribut ${name} nicht`);
    return attrs(id).get(name);
  };
  // baukasten._kartenumrechnung: erste IfcMapConversion (erk_Kartenumrechnung), roh wie im IFC; die Identität zählt als keine.
  const KARTE = kontextRegel('karte');
  const karte = (() => {
    const mc = vom(KARTE.entitaet)[0];
    if (mc === undefined) return undefined;
    const zahl = (name: string, d: number) => { const v = wert(KARTE, mc, name); return typeof v === 'number' ? v : d; };
    const d = { e: zahl('Eastings', 0), n: zahl('Northings', 0), oh: zahl('OrthogonalHeight', 0), xa: zahl('XAxisAbscissa', 1),
      xo: zahl('XAxisOrdinate', 0), m: zahl('Scale', 1) };
    const ident = d.e === 0 && d.n === 0 && d.oh === 0 && Math.abs(d.xa - 1) < 1e-12 && Math.abs(d.xo) < 1e-12 && d.m === 1;
    return ident ? undefined : d;
  })();

  // fakten._welthoehe: Höhe der Platzierung in Weltkoordinaten (ue.get_local_placement), dann xyz2enh: z * Scale + OrthogonalHeight.
  // ifc-lite hat dafür keine öffentliche Funktion [vgl. packages/export/src/lod0-generator.ts getPlacementMatrix, intern].
  function welthoehe(id: number): number | undefined {
    const pl = roh(id)[5];                                                                                     // IfcProduct.ObjectPlacement
    if (typeof pl !== 'number') return undefined;
    const z = matrix(pl, 0)[11];
    return karte ? z * karte.m + karte.oh : z;
  }
  function matrix(pl: number, tiefe: number): number[] {
    const [rel, achse3] = roh(pl);
    const lokal = typeof achse3 === 'number' ? achse(achse3) : EINS;
    return typeof rel === 'number' && tiefe < 64 ? mal(matrix(rel, tiefe + 1), lokal) : lokal;
  }
  function achse(a: number): number[] {
    const [loc, ax, ref] = roh(a);
    const p = vektor(typeof loc === 'number' ? roh(loc)[0] : undefined, [0, 0, 0]);
    const z = norm(vektor(typeof ax === 'number' ? roh(ax)[0] : undefined, [0, 0, 1]));
    let x = vektor(typeof ref === 'number' ? roh(ref)[0] : undefined, [1, 0, 0]);
    const d = x[0] * z[0] + x[1] * z[1] + x[2] * z[2];
    x = norm([x[0] - d * z[0], x[1] - d * z[1], x[2] - d * z[2]]);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return [x[0], y[0], z[0], p[0], x[1], y[1], z[1], p[1], x[2], y[2], z[2], p[2], 0, 0, 0, 1];
  }

  // Die Klassen, Attribute und Beziehungen stehen als Erkennungsregeln in ontologie/erkennung.ttl (Tabelle
  // erkennung.ts). Je Regel (ivhba:reihe) jedes Objekt ihrer IFC-Klasse: rdf:type = ivhba:ziel, dann die Abbildungen nach ivhba:reihe.
  // Was Code bleibt, nennt die Regel mit ivhba:berechnetDurch «fakten.ts: <Funktion>»; die Funktionen stehen in BERECHNET.
  const lscale = store.lengthUnitScale ?? 1;
  const verwendet = new Set<string>();
  const BERECHNET: Record<string, (id: number, s: string, a: Map<string, unknown>, ab: ErkAbbildung) => void> = {
    normKlasse: (id, s, _a, ab) => add(s, ab.praedikat![0], text(normKlasse(E.getTypeName(id)))),            // :87
    merkmale: (id, s) => merkmale(id, s),                                                                        // :80
    klassifikationen: (id, s) => klassifikationen(id, s),                                                        // :99
    material: (id, s, _a, ab) => { for (const n of materialNamen(id)) for (const p of ab.praedikat!) add(s, p, text(n)); },   // CW.1
    welthoehe: (id, s, _a, ab) => { const z = welthoehe(id); if (z !== undefined) add(s, ab.praedikat![0], dbl(z)); },   // :62
    // ue.get_aggregate or ue.get_container (:127), nur wenn das Ganze von der Klasse der Abbildung ist
    aggregatOderContainer: (id, s, _a, ab) => {
      const c = erstes(id, T.Aggregates) ?? container(id);
      if (c !== undefined && (ab.klasse ?? []).some((k) => istA(c, k))) for (const p of ab.praedikat!) add(knoten(gid(c)), p, iri(s));
    },
    // ue.get_container (:135): wie fakten.py ohne Prüfung der Klasse des Containers
    container: (id, s, _a, ab) => { const c = container(id); if (c !== undefined) for (const p of ab.praedikat!) add(knoten(gid(c)), p, iri(s)); },
    // :141 Öffnung -> Bauteil, das sie schneidet; Prädikate in der Reihenfolge der Abbildung (bot:hostsElement, bot:hasSubElement,
    // ivhb:traegtOeffnung; ONT.BOT1: hostsElement ist in BOT 0.3.2 veraltet, bleibt für fakten.py; die Regeln lesen traegtOeffnung)
    oeffnungWand: (id, s, _a, ab) => {
      for (const o of R.getRelated(id, T.FillsElement, 'inverse'))
        for (const w of R.getRelated(o, T.VoidsElement, 'inverse')) for (const p of ab.praedikat!) add(knoten(gid(w)), p, iri(s));
    },
    // Ifc43:<Klasse[PT]> samt allen Oberklassen (RDFS-Abschluss, rdfs9: die Abfragen lesen «a ifc43:IfcSlab» ohne Pfad;
    // mit rdf:type/rdfs:subClassOf* brauchte Comunica für M0 16.3 s statt 3.6 s). Klassenbaum am Schluss.
    ifc43Klasse: (id, s, a) => {
      const k = ifc43Klasse(E.getTypeName(id), wirksamerPt(id, a));
      if (k) { for (const o of mitOberklassen(k)) add(s, RDF_TYPE, iri(IFC43 + o)); verwendet.add(k); }
    },
  };
  // Literal eines Attributs: text (leer = keins), zahl (xsd:double, × Längeneinheit), aufzaehlung (ohne Punkte, leer = keins)
  const attributWert = (v: unknown, ab: ErkAbbildung): Objekt | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    if (ab.literal === 'zahl') {
      const z = Number(v) * (ab.faktor === 'laengeneinheit' ? lscale : 1);
      return Number.isNaN(z) ? undefined : dbl(z);
    }
    const t = ab.literal === 'aufzaehlung' ? String(v).replace(/\./g, '').trim() : String(v);
    return t ? text(t) : undefined;
  };
  for (const regel of ERKENNUNG) for (const id of vom(regel.klasse)) {
    const a = attrs(id), s = knoten(gid(id));
    for (const z of regel.ziel) add(s, RDF_TYPE, iri(z));
    for (const ab of regel.abbildungen) {
      if (ab.nurFuer && !ab.nurFuer.some((k) => istA(id, k))) continue;
      if (ab.funktion) {
        const f = BERECHNET[ab.funktion];
        if (!f) throw new Error(`fakten: ${ab.id} nennt ${ab.funktion}, die fakten.ts nicht kennt`);
        f(id, s, a, ab);
      } else if (ab.facette === 'attribute') {
        const o = attributWert(ab.name === 'Name' ? E.getName(id) : ab.name === 'PredefinedType' ? wirksamerPt(id, a) : a.get(ab.name!), ab);
        if (o) for (const p of ab.praedikat!) add(s, p, o);
      } else if (ab.facette === 'partOf' && ab.beziehung === 'IFCRELAGGREGATES') {        // das Ganze über IfcRelAggregates
        const g = erstes(id, T.Aggregates);
        if (g !== undefined && (ab.klasse ?? []).some((k) => istA(g, k))) for (const p of ab.praedikat!) add(knoten(gid(g)), p, iri(s));
      } else throw new Error(`fakten: ${ab.id} kann fakten.ts nicht ausführen`);
    }
  }
  // Klassenbaum der verwendeten ifc43-Klassen bis zur Wurzel (aus der lokalen bSDD-Kopie)
  for (const k0 of [...verwendet].sort()) for (let k: string | null = k0; k && IFC43_OBER[k]; k = IFC43_OBER[k])
    add(IFC43 + k, SUBCLASS, iri(IFC43 + (IFC43_OBER[k] as string)));
  // TS.H2 Höhenbezug (erk_Koordinatensystem): VerticalDatum der ersten IfcProjectedCRS
  const CRS = kontextRegel('hoehenbezug');
  const crs = vom(CRS.entitaet)[0];
  const vd = crs === undefined ? undefined : wert(CRS, crs, 'VerticalDatum');
  const hoehenbezug = crs === undefined ? undefined : { vertikal: typeof vd === 'string' ? vd.trim() : '', fokus: gid(vom('IfcBuilding')[0]) ?? '' };
  return { tripel: zeilen, liste, schema, laengenmassstab: lscale, kartenumrechnung: karte !== undefined, ...(hoehenbezug ? { hoehenbezug } : {}) };
}

const EINS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function vektor(v: unknown, d: number[]): number[] {
  if (!Array.isArray(v)) return d;
  return [0, 1, 2].map((i) => (typeof v[i] === 'number' ? (v[i] as number) : 0));
}
function norm(v: number[]): number[] { const l = Math.hypot(...v); return v.map((c) => c / l); }
function mal(A: number[], B: number[]): number[] {
  return Array.from({ length: 16 }, (_, i) => { const r = i >> 2, c = i & 3; let s = 0; for (let k = 0; k < 4; k++) s += A[r * 4 + k] * B[k * 4 + c]; return s; });
}

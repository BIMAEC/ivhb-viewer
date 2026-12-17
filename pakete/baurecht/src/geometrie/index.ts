/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.I Schritt 3a: materialisieren wie geo3d.materialisiere (Tag python-referenz), vor den Rezepten:
 *  1. Auswahl (rezept_elemente): je ivhba:elemente der Ontologie (ohne die Hinweise) und je bot:Building die Elemente der
 *     Abfrage ($this = Gebäude); dazu die Gruppen-Tripel `urn:gruppe:<Name>:<Gebäude>` (ivhba:gruppe, ivhba:von, ivhba:inGruppe).
 *  2. Geometrie: je ausgewähltes Element mit Netz `<urn:ifc:gid> geo:hasGeometry _:g . _:g geo:asWKT "TIN Z (…)"` (tin_wkt,
 *     Koordinaten wie Python repr, EPSG:2056).
 *  3. Materialschichten (ifcm:schicht mit vonOben, vonUnten, name, dicke).
 * Netze, Schichten und die SPARQL-Auswahl kommen als Eingabe (Hülle: src/geometrie/lite.ts für ifc-lite, oder die Netze von
 * ifcopenshell für V1); das Paket lädt nichts selbst. Ohne fs, Netz und DOM.
 */
import { pyRepr } from '../rezepte/laeufer.ts';

export interface Term { termType: string; value: string }
export interface Quad { subject: Term; predicate: Term; object: Term }
export interface DataFactory {
  namedNode(v: string): Term;
  blankNode(v?: string): Term;
  literal(v: string, langOrDt?: string | Term): Term;
  quad(s: Term, p: Term, o: Term): Quad;
}
/** Muster-Abfrage (N3.Store) für die Ontologie */
export interface MusterStore { getQuads(s: Term | null, p: Term | null, o: Term | null, g: Term | null): Quad[] }

/** Dreiecksnetz eines Elements in Weltkoordinaten (E, N, H in m, LV95), wie baukasten.Netz: V (n×3), F (m×3) */
export interface Netz { gid: string; typ: string; V: ArrayLike<number>; F: ArrayLike<number> }
/** Materialschichten eines Elements, schon in der Reihenfolge von oben (DirectionSense beachtet) */
export interface Schichten { gid: string; schichten: Array<{ name: string; dicke: number }> }
/** SELECT über den Faktengraphen; Ergebnis: die IRI der ersten Variablen je Zeile (andere Terme fallen weg) */
export type Auswahl = (abfrage: string) => Promise<string[]>;

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const GEO = 'http://www.opengis.net/ont/geosparql#', IVHBA = 'https://w3id.org/ivhb/ableitung#';
const IFCM = 'https://w3id.org/ivhb/ifcm#', BOT = 'https://w3id.org/bot#', XSD = 'http://www.w3.org/2001/XMLSchema#';
export const CRS = '<http://www.opengis.net/def/crs/EPSG/0/2056> ';
export const knoten = (gid: string) => 'urn:ifc:' + gid;

/** Python repr: zwischen 1e-4 und 1e16 dieselben kürzesten Ziffern wie String() (ganze Zahlen mit «.0»), sonst pyRepr */
function repr(x: number): string {
  const a = Math.abs(x);
  if (a >= 1e-4 && a < 1e16) { const s = String(x); return Number.isInteger(x) ? s + '.0' : s; }
  return pyRepr(x);
}

/** geo3d.tin_wkt: Dreiecke als «TIN Z», jede Koordinate mit Python repr */
export function tinWkt(V: ArrayLike<number>, F: ArrayLike<number>): string {
  const cache = new Map<number, string>();
  const p = (i: number) => {
    let s = cache.get(i);
    if (s === undefined) { s = `${repr(Number(V[3 * i]))} ${repr(Number(V[3 * i + 1]))} ${repr(Number(V[3 * i + 2]))}`; cache.set(i, s); }
    return s;
  };
  const teile: string[] = [];
  for (let k = 0; k + 2 < F.length; k += 3) {
    const a = p(Number(F[k])), b = p(Number(F[k + 1])), c = p(Number(F[k + 2]));
    teile.push(`((${a}, ${b}, ${c}, ${a}))`);
  }
  return CRS + 'TIN Z (' + teile.join(', ') + ')';
}

/** Dieselben Dreiecke wie tinWkt als Geometrie für geo3d (TS.M4 vorbelege): T mit 9 Zahlen je Dreieck (a, b, c), dieselben
 *  Zahlen und dieselbe Reihenfolge wie im Text (repr liest sich verlustfrei zurück). */
export function tinGeom(V: ArrayLike<number>, F: ArrayLike<number>): { t: 'Tin'; T: Float64Array; M: null } {
  const m = Math.floor(F.length / 3), T = new Float64Array(9 * m);
  for (let k = 0; k < m; k++) for (let j = 0; j < 3; j++) {
    const i = Number(F[3 * k + j]);
    T[9 * k + 3 * j] = Number(V[3 * i]); T[9 * k + 3 * j + 1] = Number(V[3 * i + 1]); T[9 * k + 3 * j + 2] = Number(V[3 * i + 2]);
  }
  return { t: 'Tin', T, M: null };
}

/** dispatcher.binde: $this als ?this, mit VALUES am Ende */
export const binde = (abfrage: string, fokus: string) => abfrage.replaceAll('$this', '?this') + `\nVALUES ?this { <${fokus}> }`;

/** rezept_elemente: GlobalIds der angeforderten Elemente und die Gruppen-Tripel.
 *  onto: ivhb.ttl + geo3d.ttl; praefix: PREFIX-Zeilen der Ontologie; gebaeude: IRIs der bot:Building im Faktengraphen. */
export async function rezeptElemente(df: DataFactory, onto: MusterStore, praefix: string, gebaeude: string[], auswahl: Auswahl):
  Promise<{ gids: Set<string>; gruppen: Quad[] }> {
  const N = (v: string) => df.namedNode(v);
  const hinweise = new Set(onto.getQuads(null, N(IVHBA + 'hinweis'), null, null).map((q) => q.object.value));
  const gids = new Set<string>(), gruppen: Quad[] = [];
  for (const q of onto.getQuads(null, N(IVHBA + 'elemente'), null, null)) {
    const s = q.subject;
    if (hinweise.has(s.value)) continue;
    for (const b of gebaeude) {
      const es = await auswahl(praefix + binde(q.object.value, b));
      for (const e of es) gids.add(e.slice(e.lastIndexOf(':') + 1));
      if (s.termType === 'NamedNode') {
        const gk = N(`urn:gruppe:${s.value.slice(s.value.lastIndexOf('#') + 1)}:${b.slice(b.lastIndexOf(':') + 1)}`);
        gruppen.push(df.quad(gk, N(IVHBA + 'gruppe'), s), df.quad(gk, N(IVHBA + 'von'), N(b)));
        for (const e of es) gruppen.push(df.quad(N(e), N(IVHBA + 'inGruppe'), gk));
      }
    }
  }
  return { gids, gruppen };
}

export interface MaterialEingabe {
  netze: Netz[];
  /** Auswahl aus rezeptElemente; ohne: alle Netze */
  gids?: Set<string>;
  gruppen?: Quad[];
  /** Ganzes -> Teile (bot:hasSubElement ohne Öffnungen); ein Ganzes ohne eigenes Netz bekommt das Netz seiner Teile */
  teile?: Map<string, string[]>;
  schichten?: Schichten[];
  /** je geschriebenes asWKT-Literal (mit CRS-Vorsatz) die Geometrie dazu, etwa für geo3d vorbelege (TS.I7) */
  vorbelegen?: (text: string, geom: { t: 'Tin'; T: Float64Array; M: null }) => void;
}
export interface Materialisiert { quads: Quad[]; elemente: number; dreiecke: number; ms: { wkt: number } }

const jetzt = (): number => (globalThis as unknown as { performance: { now(): number } }).performance.now();

/** materialisiere: ohne IfcOpeningElement und ohne IfcSpatialStructureElement ausser IfcSpace (IFC 2x3 bis 4.3) */
const OHNE = new Set(['IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCFACILITY',
  'IFCFACILITYPART', 'IFCBRIDGE', 'IFCBRIDGEPART', 'IFCROAD', 'IFCROADPART', 'IFCRAILWAY', 'IFCRAILWAYPART', 'IFCMARINEFACILITY',
  'IFCMARINEPART', 'IFCFACILITYPARTCOMMON']);
export const ohneGeometrie = (typ: string) => OHNE.has(typ.toUpperCase());

/** Geometrie, Gruppen und Schichten als Quads (die Fakten selbst kommen von bildeFakten). Räume und Elemente nur mit Netz. */
export function materialisiere(df: DataFactory, e: MaterialEingabe): Materialisiert {
  const N = (v: string) => df.namedNode(v);
  const quads: Quad[] = [...(e.gruppen ?? [])];
  const t = jetzt();
  let elemente = 0, dreiecke = 0;
  const zusammen = netzeAusTeilen(e.netze, e.teile);
  for (const nz of zusammen) {
    if (e.gids && !e.gids.has(nz.gid)) continue;
    quads.push(df.quad(N(knoten(nz.gid)), N(IVHBA + 'geometrieAusTeilen'), df.literal('true', N(XSD + 'boolean'))));
  }
  for (const nz of [...e.netze, ...zusammen]) {
    if ((e.gids && !e.gids.has(nz.gid)) || nz.F.length < 3 || ohneGeometrie(nz.typ)) continue;
    const g = df.blankNode(), text = tinWkt(nz.V, nz.F);
    quads.push(df.quad(N(knoten(nz.gid)), N(GEO + 'hasGeometry'), g),
      df.quad(g, N(GEO + 'asWKT'), df.literal(text, N(GEO + 'wktLiteral'))));
    e.vorbelegen?.(text, tinGeom(nz.V, nz.F));
    elemente++; dreiecke += Math.floor(nz.F.length / 3);
  }
  const ms = jetzt() - t;
  for (const s of e.schichten ?? []) {
    s.schichten.forEach((x, i) => {
      const b = df.blankNode();
      quads.push(df.quad(N(knoten(s.gid)), N(IFCM + 'schicht'), b),
        df.quad(b, N(IFCM + 'vonOben'), df.literal(String(i + 1), N(XSD + 'integer'))),
        df.quad(b, N(IFCM + 'vonUnten'), df.literal(String(s.schichten.length - i), N(XSD + 'integer'))),
        df.quad(b, N(IFCM + 'name'), df.literal(x.name)),
        df.quad(b, N(IFCM + 'dicke'), df.literal(pyRepr(x.dicke), N(XSD + 'double'))));
    });
  }
  return { quads, elemente, dreiecke, ms: { wkt: ms } };
}

/** Je Ganzes ohne eigenes Netz (nur Netze mit Dreiecken zählen) ein Netz aus den Netzen seiner Teile (V hintereinander,
 *  F mit Versatz). Welche Teile zählen (ohne Öffnungen, ohne Dach und Treppe), entscheidet der Aufrufer über teile. */
export function netzeAusTeilen(netze: Netz[], teile?: Map<string, string[]>): Netz[] {
  if (!teile?.size) return [];
  const von = new Map(netze.filter((n) => n.F.length >= 3 && !ohneGeometrie(n.typ)).map((n) => [n.gid, n]));
  const aus: Netz[] = [];
  for (const [g, ts] of teile) {
    if (von.has(g)) continue;
    const nz = ts.map((t) => von.get(t)).filter((n): n is Netz => !!n);
    if (!nz.length) continue;
    const V: number[] = [], F: number[] = [];
    for (const n of nz) {
      const v0 = V.length / 3;
      for (let i = 0; i < n.V.length; i++) V.push(Number(n.V[i]));
      for (let i = 0; i < n.F.length; i++) F.push(Number(n.F[i]) + v0);
    }
    aus.push({ gid: g, typ: 'TEILE', V, F });
  }
  return aus;
}

/** Gebäude im Faktengraphen (bot:Building) */
/** Grundrissfläche je Element (m², Summe der Dreiecke mit Normale nach oben, lotrecht projiziert), nur für die Auswahl
 *  (ivhba:elemente kennt noch keine Geometrie): ivhb:Dachkonstruktion vergleicht damit die Flächen der Dachelemente. */
export function grundrissFlaechen(df: DataFactory, netze: Netz[]): Quad[] {
  const N = (v: string) => df.namedNode(v), out: Quad[] = [];
  for (const nz of netze) {
    const { V, F } = nz;
    let a = 0;
    for (let i = 0; i + 2 < F.length; i += 3) {
      const p = F[i] * 3, q = F[i + 1] * 3, r = F[i + 2] * 3;
      const z = (V[q] - V[p]) * (V[r + 1] - V[p + 1]) - (V[q + 1] - V[p + 1]) * (V[r] - V[p]);
      if (z > 0) a += z / 2;
    }
    out.push(df.quad(N('urn:ifc:' + nz.gid), N(IVHBA + 'grundrissFlaeche'), df.literal(String(Math.round(a * 1e6) / 1e6), N('http://www.w3.org/2001/XMLSchema#double'))));
  }
  return out;
}

/** Hüllquader (ivhba:minE … ivhba:maxH, m, LV95/LN02) und Anteil geneigter Fläche (ivhba:geneigtAnteil, wie geo3d:geneigtAnteil:
 *  Dreiecke mit Neigung von ab bis bis Grad gegen die mit weniger als ab, steilere zählen nicht) je Element, nur für die Auswahl wie
 *  grundrissFlaechen (KOR.4): ivhb:Dachkonstruktion nimmt damit freie geneigte Stäbe über dem Gebäude auf. */
export function auswahlGeometrie(df: DataFactory, netze: Netz[], ab: number, bis: number): Quad[] {
  const N = (v: string) => df.namedNode(v), out: Quad[] = [];
  const zahl = (x: number) => df.literal(String(Math.round(x * 1e6) / 1e6), N('http://www.w3.org/2001/XMLSchema#double'));
  for (const nz of netze) {
    const { V, F } = nz;
    if (F.length < 3 || ohneGeometrie(nz.typ)) continue;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i + 2 < V.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], V[i + k]); hi[k] = Math.max(hi[k], V[i + k]); }
    let geneigt = 0, flach = 0;
    for (let i = 0; i + 2 < F.length; i += 3) {
      const p = F[i] * 3, q = F[i + 1] * 3, r = F[i + 2] * 3;
      const ux = V[q] - V[p], uy = V[q + 1] - V[p + 1], uz = V[q + 2] - V[p + 2];
      const vx = V[r] - V[p], vy = V[r + 1] - V[p + 1], vz = V[r + 2] - V[p + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nzz = ux * vy - uy * vx;
      const L = Math.sqrt(nx * nx + ny * ny + nzz * nzz);
      if (!(L > 1e-9)) continue;
      const w = Math.acos(Math.min(1, Math.max(0, Math.abs(nzz) / L))) * (180 / Math.PI);
      if (w >= ab && w <= bis) geneigt += L / 2; else if (w < ab) flach += L / 2;
    }
    const s = N('urn:ifc:' + nz.gid);
    ['E', 'N', 'H'].forEach((a, k) => out.push(df.quad(s, N(IVHBA + 'min' + a), zahl(lo[k])), df.quad(s, N(IVHBA + 'max' + a), zahl(hi[k]))));
    if (geneigt + flach > 0) out.push(df.quad(s, N(IVHBA + 'geneigtAnteil'), zahl(geneigt / (geneigt + flach))));
  }
  return out;
}

export function gebaeudeIris(fakten: MusterStore, df: DataFactory): string[] {
  return fakten.getQuads(null, df.namedNode(RDF_TYPE), df.namedNode(BOT + 'Building'), null).map((q) => q.subject.value);
}

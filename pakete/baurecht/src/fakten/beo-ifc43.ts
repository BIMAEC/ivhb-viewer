/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Gleichsetzungstabelle BEO v0.1.1 -> IFC 4.3 (bSDD). Gebraucht, solange Graphen mit BEO-Klassen kommen:
// Pythons ein.nt und Messgraph (fakten.py, später) und G2 im Viewer (lib/graphvarianten/lbd.ts, nur für den Vergleich).
// Ein Element mit beo:Slab und beo:Slab-ROOF wird ifc43:IfcSlabROOF mit allen Oberklassen als rdf:type (wie fakten.ts),
// dazu bot:Element und der Klassenbaum (rdfs:subClassOf) der verwendeten Klassen aus der lokalen bSDD-Kopie.
import { IFC43, IFC43_OBER } from './ifc43.ts';
import type { Quad, Term } from '../geometrie/index.ts';

export const BEO_NS = 'https://pi.pauwel.be/voc/buildingelement#';
/** BEO-Name -> ifc43-Code (alle Namen, die fakten.py/fakten.ts bisher schrieben) */
export const BEO_IFC43: Record<string, string> = {
  Roof: 'IfcRoof', Slab: 'IfcSlab', Wall: 'IfcWall', Window: 'IfcWindow', Door: 'IfcDoor', Beam: 'IfcBeam', Column: 'IfcColumn',
  Covering: 'IfcCovering', Stair: 'IfcStair', Railing: 'IfcRailing', Member: 'IfcMember', Plate: 'IfcPlate', CurtainWall: 'IfcCurtainWall',
  Chimney: 'IfcChimney', ShadingDevice: 'IfcShadingDevice', Ramp: 'IfcRamp', Footing: 'IfcFooting', StairFlight: 'IfcStairFlight',
  'Slab-FLOOR': 'IfcSlabFLOOR', 'Slab-ROOF': 'IfcSlabROOF', 'Slab-LANDING': 'IfcSlabLANDING', 'Slab-BASESLAB': 'IfcSlabBASESLAB',
  'Wall-PARAPET': 'IfcWallPARAPET',
};
/** HE S. 29–30 «Aaa_ScopeTopic»: eigene Psets heissen Ivhb_<Thema>. Alter Name -> neuer Name;
 *  die alten Namen werden weiter gelesen (Übergang) und im Graphen unter dem neuen Namen geschrieben. */
export const PSET_UMBENENNUNG: Record<string, string> = {
  CustomPset_Geschosstyp: 'Ivhb_Geschosstyp',
};   // CustomPset_Dach entfällt (LoadBearing im eigenen Pset liest die Prüfung nicht; es bleibt unter seinem Namen im Graphen).
     // CustomPset_Ausnuetzung und CustomPset_SIA416 entfallen ebenso (die Prüfung liest sie nicht mehr).
export const psetName = (pset: string): string => PSET_UMBENENNUNG[pset] ?? pset;
const IFCP = 'https://w3id.org/ivhb/ifcp/';
const IFCP_ALT = Object.keys(PSET_UMBENENNUNG).map((a) => [IFCP + a + '.', IFCP + PSET_UMBENENNUNG[a] + '.'] as const);

const RDF_TYPE ='http://www.w3.org/1999/02/22-rdf-syntax-ns#type', SUBCLASS = 'http://www.w3.org/2000/01/rdf-schema#subClassOf';
const BOT_ELEMENT = 'https://w3id.org/bot#Element';

/** Die Klasse und alle Oberklassen bis zur Wurzel (rdfs:subClassOf der lokalen bSDD-Kopie). Die Fakten tragen alle als rdf:type
 *  (RDFS-Abschluss rdfs9), damit die Abfragen «?e a ifc43:IfcSlab» ohne Pfad rdfs:subClassOf* lesen (Comunica: M0 3.6 s statt 16.3 s). */
export function mitOberklassen(k: string): string[] {
  const aus: string[] = [];
  for (let x: string | null = k; x; x = IFC43_OBER[x] ?? null) aus.push(x);
  return aus;
}

/** Quads mit BEO-Typen -> dieselben Quads mit ifc43-Typen (je Element ein Typ, der spezifischste), bot:Element, Klassenbaum;
 *  Prädikate alter Pset-Namen (CustomPset_…) unter Ivhb_…. */
export function beoNachIfc43(quads: Quad[], df: { namedNode(v: string): Term; quad(s: Term, p: Term, o: Term): Quad }): Quad[] {
  const istBeo = (q: Quad) => q.predicate.value === RDF_TYPE && q.object.termType === 'NamedNode' && q.object.value.startsWith(BEO_NS);
  const je = new Map<string, { s: Term; codes: string[] }>();
  for (const q of quads) if (istBeo(q)) {
    const c = BEO_IFC43[q.object.value.slice(BEO_NS.length)];
    if (!c) throw new Error(`beo-ifc43: unbekannte BEO-Klasse ${q.object.value}`);
    const e = je.get(q.subject.value) ?? { s: q.subject, codes: [] };
    e.codes.push(c); je.set(q.subject.value, e);
  }
  // Prädikate alter Pset-Namen auf Ivhb_
  const neuP = (q: Quad): Quad => {
    const a = IFCP_ALT.find(([alt]) => q.predicate.value.startsWith(alt));
    return a ? df.quad(q.subject, df.namedNode(a[1] + q.predicate.value.slice(a[0].length)), q.object) : q;
  };
  if (!je.size) return quads.map(neuP);
  const aus = quads.filter((q) => !istBeo(q)).map(neuP);
  const verwendet = new Set<string>();
  const T = df.namedNode(RDF_TYPE);
  for (const { s, codes } of je.values()) {
    // der Untertyp (Oberklasse ist eine der anderen) gewinnt
    const c = codes.find((x) => codes.some((y) => IFC43_OBER[x] === y)) ?? codes[0];
    for (const o of mitOberklassen(c)) aus.push(df.quad(s, T, df.namedNode(IFC43 + o)));
    aus.push(df.quad(s, T, df.namedNode(BOT_ELEMENT)));
    verwendet.add(c);
  }
  for (const k0 of [...verwendet].sort()) for (let k: string | null = k0; k && IFC43_OBER[k]; k = IFC43_OBER[k])
    aus.push(df.quad(df.namedNode(IFC43 + k), df.namedNode(SUBCLASS), df.namedNode(IFC43 + (IFC43_OBER[k] as string))));
  return aus;
}

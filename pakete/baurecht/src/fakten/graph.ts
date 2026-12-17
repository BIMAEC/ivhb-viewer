/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// TS.F: IFC-Bytes -> Fakten -> RDF/JS-Graph. Schnittstelle für Rezepte und Regeln (Comunica): Store und DataFactory werden
// übergeben (N3.Store und N3.DataFactory genügen), das Paket bindet keine RDF-Bibliothek ein. Die Typen sind so schmal wie in
// src/rezepte und src/regeln, damit derselbe Store weitergereicht werden kann.
import { fakten, type Fakten, type Tripel } from './fakten.ts';
import type { Lite } from './lite.ts';

export interface Term { termType: string; value: string; language?: string; datatype?: Term }
export interface Quad { subject: Term; predicate: Term; object: Term; graph?: Term }
export interface DataFactory {
  namedNode(iri: string): Term;
  literal(wert: string, spracheOderTyp?: string | Term): Term;
  quad(s: Term, p: Term, o: Term, g?: Term): Quad;
}
export interface Store { addQuad(q: Quad): unknown }
export interface Rdf<S extends Store = Store> { fabrik: DataFactory; Store: new (quads?: Quad[]) => S }

/** Tripel der Fakten als Quads im Standardgraphen. */
export function alsQuads(df: DataFactory, liste: readonly Tripel[]): Quad[] {
  const iri = new Map<string, Term>();
  const n = (x: string) => { let t = iri.get(x); if (!t) { t = df.namedNode(x); iri.set(x, t); } return t; };
  return liste.map((t) => df.quad(n(t.s), n(t.p),
    t.o.art === 'iri' ? n(t.o.wert) : t.o.typ ? df.literal(t.o.wert, n(t.o.typ)) : df.literal(t.o.wert)));
}

/** IFC-Bytes mit ifc-lite lesen und die Fakten bilden (wie fakten.py). */
export async function faktenAusBytes(lite: Lite, ifc: Uint8Array): Promise<Fakten> {
  const ab = ifc.buffer.slice(ifc.byteOffset, ifc.byteOffset + ifc.byteLength) as ArrayBuffer;
  const store = await new lite.IfcParser().parseColumnar(ab, { disableWorkerScan: true });
  return fakten(lite, store);
}

export interface FaktenGraph<S extends Store> { graph: S; fakten: Fakten; ms: { parsen_fakten: number; graph: number } }

/** IFC-Bytes -> Fakten -> neuer Store mit allen Fakten-Quads. */
export async function faktenGraph<S extends Store>(lite: Lite, rdf: Rdf<S>, ifc: Uint8Array): Promise<FaktenGraph<S>> {
  const t0 = performance.now();
  const f = await faktenAusBytes(lite, ifc);
  const t1 = performance.now();
  const graph = new rdf.Store(alsQuads(rdf.fabrik, f.liste));
  return { graph, fakten: f, ms: { parsen_fakten: t1 - t0, graph: performance.now() - t1 } };
}

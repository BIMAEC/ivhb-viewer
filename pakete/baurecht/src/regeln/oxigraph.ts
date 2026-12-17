/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * oxigraph-JS (npm `oxigraph` 0.5.13, WASM, gleicher Rust-Kern wie pyoxigraph in regeln_py.py)
 * als SparqlMotor für die Regeln R0–R1. Das Modul wird übergeben (`oxigraphMotor(ox, n3)`), das Paket lädt
 * nichts. Comunica liest den N3.Store bei jeder Abfrage direkt; Oxigraph hat einen eigenen Store. Der Adapter spiegelt den N3.Store
 * beim ersten Mal ganz und danach nur, was wendeRegelnAn hinzufügt (`hinzu`); stimmt die Grösse nicht mehr, spiegelt er neu.
 * Graph und Ergebnisse gehen als N-Triples-Text über die Grenze (load, results_format): so entstehen auf der JS-Seite keine
 * WASM-Objekte je Term, die erst der GC freigibt. Mit Objekten je Term wurde R1c über 30 Modelle von 30 ms auf 2.7 s langsamer.
 * Oxigraph schreibt Zahlen von sich aus nach XSD 1.1; comunicaZahlenWieOxigraph braucht es mit diesem Motor nicht.
 */
import type { DataFactory, Quad, SparqlMotor, Store } from './index.ts';

/** Der Teil von oxigraph (web.js nach init(), oder node.js), den der Adapter braucht. */
export interface OxigraphLib { Store: new () => OxStore }
export interface OxStore {
  load(input: string, o: { format: string }): void;
  /** Mit results_format gibt CONSTRUCT den Graphen als Text zurück (oxigraph 0.5). */
  query(q: string, o?: { results_format?: string }): unknown;
  readonly size: number;
  /** wasm-bindgen: gibt den Speicher in der WASM frei. */
  free?(): void;
}
/** Der Teil von n3, den der Adapter braucht (Parser und Writer für N-Triples). */
export interface N3Text {
  DataFactory: DataFactory;
  Parser: new (o?: { format?: string }) => { parse(text: string): Quad[] };
  Writer: new (o?: { format?: string }) => { quadsToString(qs: Quad[]): string };
}

const NT = 'application/n-triples';

export interface OxigraphMotor extends SparqlMotor {
  /** wendeRegelnAn meldet, was es nach einer Regel in den Graphen gelegt hat (schon skolemisiert). */
  hinzu(graph: Store, quads: Quad[]): void;
  /** Gibt den Spiegel in der WASM frei (wendeRegelnAn ruft es nach der letzten Regel). */
  freigeben(): void;
  /** Zahl der vollen Spiegelungen (für Tests). */
  readonly spiegelungen: number;
}

/** SparqlMotor auf oxigraph. Nur ein Spiegel: der Store des Graphen, der zuletzt abgefragt wurde. */
export function oxigraphMotor(ox: OxigraphLib, n3: N3Text): OxigraphMotor {
  let spiegel: { g: Store; s: OxStore } | undefined;
  let spiegelungen = 0;
  const text = (qs: Quad[]) => new n3.Writer({ format: 'N-Triples' }).quadsToString(qs.map((q) => n3.DataFactory.quad(q.subject, q.predicate, q.object)));
  const freigeben = () => { spiegel?.s.free?.(); spiegel = undefined; };
  const voll = (g: Store): OxStore => {
    freigeben();
    const s = new ox.Store();
    s.load(text(g.getQuads(null, null, null, null)), { format: NT });
    spiegel = { g, s };
    spiegelungen++;
    return s;
  };
  return {
    get spiegelungen() { return spiegelungen; },
    async queryQuads(query, ctx) {
      if (ctx.sources.length !== 1) throw new Error('oxigraph: genau eine Quelle (der N3.Store)');
      const g = ctx.sources[0] as Store;
      const s = spiegel?.g === g && spiegel.s.size === g.size ? spiegel.s : voll(g);
      const r = await s.query(query, { results_format: NT });
      if (typeof r !== 'string') throw new Error('oxigraph: Abfrage gab keinen Graphen zurück (nur CONSTRUCT)');
      const quads = new n3.Parser({ format: 'N-Triples' }).parse(r);
      return { toArray: async () => quads };
    },
    hinzu(graph, quads) {
      if (spiegel?.g !== graph || !quads.length) return;
      spiegel.s.load(text(quads), { format: NT });  // stimmt danach die Grösse nicht, spiegelt die nächste Abfrage neu
    },
    freigeben,
  };
}

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.G: die Regeln R0–R1 (sh:SPARQLRule an ivhb:Regeln, regeln.ttl) auf Comunica, danach R2/R3 mit shacl-engine (../shacl).
 * Gleicher Ablauf wie tools/zielbild/regeln.mjs (REGEL_MOTOR=comunica) und regeln_py.py (Oxigraph + pyshacl, Referenz):
 * jede Regel einmal über den ganzen Graphen, in der Reihenfolge sh:order, ihr Ergebnis kommt in den Graphen.
 * Kein fs, kein Netz: Ontologie und Daten kommen als Argumente, die Bibliotheken (n3, Comunica, shacl-engine) werden übergeben
 * wie die WASM bei geo3d, damit das Paket keine eigene Abhängigkeit hat.
 */
import { pruefeShacl, type ShaclWerkzeuge, type ShaclErgebnis } from '../shacl/index.ts';

// ---- schmale RDF/JS-Typen (das Paket hat keine @rdfjs/types) ----
export interface Term { termType: string; value: string; language?: string; datatype?: Term; equals?(o: Term | null | undefined): boolean }
export interface Quad { subject: Term; predicate: Term; object: Term; graph?: Term }
export interface DataFactory {
  namedNode(v: string): Term;
  literal(v: string, langOrDt?: string | Term): Term;
  quad(s: Term, p: Term, o: Term, g?: Term): Quad;
}
/** N3.Store (n3 ≥ 1.17): Quellen für Comunica und Abfragen nach Muster. */
export interface Store {
  addQuad(q: Quad): unknown;
  getQuads(s: Term | null, p: Term | null, o: Term | null, g: Term | null): Quad[];
  getObjects(s: Term | null, p: Term | null, g: Term | null): Term[];
  readonly size: number;
}
/** Teil von n3, den das Paket braucht. */
export interface N3Lib {
  DataFactory: DataFactory;
  Parser: new (o?: { format?: string; baseIRI?: string }) => { parse(text: string): Quad[] };
  Store: new (qs?: Quad[]) => Store;
}
/** Comunica QueryEngine (@comunica/query-sparql-rdfjs-lite oder query-sparql-rdfjs). */
export interface SparqlMotor {
  queryQuads(query: string, ctx: { sources: unknown[] }): Promise<{ toArray(): Promise<Quad[]> }>;
  /** Für Motoren mit eigenem Store (oxigraph.ts): was nach einer Regel in den Graphen kam. Comunica braucht es nicht. */
  hinzu?(graph: Store, quads: Quad[]): void;
  /** Für Motoren mit eigenem Store: nach der letzten Regel freigeben (WASM-Speicher). */
  freigeben?(): void;
}
export interface Werkzeuge extends ShaclWerkzeuge {
  n3: N3Lib; motor: SparqlMotor;
  /** Name des Regelmotors für den Kopf des Prüfpakets («oxigraph», «comunica») */
  motorName?: string;
}

/** hinweisZu (HZU.1): die Prüfgrössen aus ivhba:hinweisZu an der Regel; jeder Hinweis der Regel bekommt sie als Zuordnung (Anzeige). */
export interface Regel { name: string; order: number; query: string; hinweisZu?: string[] }
export interface Zeit { ms: number; tripel?: number; meldungen?: number }
export type Zeiten = Record<string, Zeit>;

const IVHB = 'https://w3id.org/ivhb#', SH = 'http://www.w3.org/ns/shacl#', RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const ABL = 'https://w3id.org/ivhb/ableitung#';
/** Wie regeln.mjs: die Präfixe aus regeln.ttl vor jeder Abfrage. */
export const PRAEFIX = 'PREFIX ivhb: <https://w3id.org/ivhb#>\nPREFIX bot: <https://w3id.org/bot#>\nPREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n'
  + 'PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>\nPREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\n';

const jetzt = (): number => (globalThis as unknown as { performance: { now(): number } }).performance.now();

/** Liest Turtle und macht Blank Nodes zu IRIs `urn:skolem:<praefix>:…` (wie parse() in regeln.mjs): Comunica gibt Blank Nodes
 *  aus der Quelle mit neuem Namen zurück, ein geerbter Bedingungsknoten verlöre sonst seine Tripel. */
export function liesSkolemisiert(n3: N3Lib, text: string, praefix: string): Quad[] {
  const df = n3.DataFactory;
  const sk = (t: Term): Term => (t.termType === 'BlankNode' ? df.namedNode(`urn:skolem:${praefix}:${t.value}`) : t);
  return new n3.Parser().parse(text).map((q) => df.quad(sk(q.subject), q.predicate, sk(q.object)));
}

/** Die Regeln an ivhb:Regeln, sortiert nach sh:order, mit den Präfixen davor. */
export function leseRegeln(n3: N3Lib, graph: Store): Regel[] {
  const nn = n3.DataFactory.namedNode;
  return graph.getObjects(nn(IVHB + 'Regeln'), nn(SH + 'rule'), null).map((r) => {
    const q = graph.getObjects(r, nn(SH + 'construct'), null)[0];
    if (!q) throw new Error(`Regel ${r.value} ohne sh:construct`);
    return {
      name: graph.getObjects(r, nn(RDFS + 'label'), null)[0]?.value ?? r.value,
      order: Number(graph.getObjects(r, nn(SH + 'order'), null)[0]?.value ?? 0),
      query: PRAEFIX + q.value,
      hinweisZu: graph.getObjects(r, nn(ABL + 'hinweisZu'), null).map((o) => o.value).sort(),
    };
  }).sort((a, b) => a.order - b.order);  // Array.sort ist stabil: gleiche sh:order bleiben in der Reihenfolge des Graphen
}

/** Wendet die Regeln der Reihe nach auf `graph` an (verändert ihn). Blank Nodes aus CONSTRUCT werden zu IRIs
 *  `urn:skolem:ts:<Regel>:<Name>`, wie regeln_py.py sie zu `urn:skolem:ox:…` macht; so bleibt jeder Knoten über die Regeln derselbe. */
export async function wendeRegelnAn(w: Werkzeuge, graph: Store, regeln: Regel[]): Promise<Zeiten> {
  const df = w.n3.DataFactory, zeiten: Zeiten = {};
  for (const [i, r] of regeln.entries()) {
    const t = jetzt();
    const neu = await (await w.motor.queryQuads(r.query, { sources: [graph] })).toArray();
    const sk = (x: Term): Term => (x.termType === 'BlankNode' ? df.namedNode(`urn:skolem:ts:${i}:${x.value}`) : x);
    // Zahlen auch im Ergebnis kanonisch: eine Konstante der Abfrage (BIND(0.0 …), SUM über eine Zeile) behält in Comunica sonst «0.0»
    const dazu = zahlenKanonisch(df, neu.map((q) => df.quad(sk(q.subject), q.predicate, sk(q.object))));
    // HZU.1: Zuordnung der Hinweise dieser Regel zu Prüfgrössen (ivhba:hinweisZu an der Regel), je Hinweis ein Knoten
    //   urn:hinweiszu:r<i>:<k> mit Fokus, Text und Prüfgrössen; nur zur Anzeige, keine Regel liest ihn
    if (r.hinweisZu?.length) {
      const hw = dazu.filter((q) => q.predicate.value === ABL + 'hinweis' && q.object.termType === 'Literal');
      hw.forEach((q, k) => {
        const n = df.namedNode(`urn:hinweiszu:r${i}:${k}`);
        dazu.push(df.quad(n, df.namedNode(ABL + 'hinweisFokus'), q.subject), df.quad(n, df.namedNode(ABL + 'hinweisText'), q.object),
          ...r.hinweisZu!.map((z) => df.quad(n, df.namedNode(ABL + 'hinweisZu'), df.namedNode(z))));
      });
    }
    for (const q of dazu) graph.addQuad(q);
    w.motor.hinzu?.(graph, dazu);
    zeiten[r.name] = { ms: jetzt() - t, tripel: neu.length };
  }
  w.motor.freigeben?.();
  return zeiten;
}

// ---- Zahlen wie Oxigraph (XSD 1.1) ----
// Oxigraph (Referenz, regeln_py.py) liest xsd:decimal und xsd:integer als Wert und schreibt sie kanonisch nach XSD 1.1
// («540», «5.77»); Comunica behält die Schreibweise der Quelle («5.770») und schreibt berechnete Dezimalzahlen nach XSD 1.0
// («540.0»). Das ändert keine Zahl, aber Texte mit STR() (Hinweise, R3-Gründe) und Sollwerte im Spielfall.
const XSD = 'http://www.w3.org/2001/XMLSchema#';

/** Kanonische Form nach XSD 1.1 für einen lexikalischen Wert von xsd:decimal oder xsd:integer, rein als Text (ohne Rundung). */
export function kanonischeZahl(lex: string, ganz: boolean): string | undefined {
  const m = /^\s*([+-]?)(\d*)(?:\.(\d*))?\s*$/.exec(lex);
  if (!m || (m[2] === '' && (m[3] ?? '') === '') || (ganz && m[3] !== undefined)) return undefined;
  const vor = m[2].replace(/^0+/, '') || '0', nach = (m[3] ?? '').replace(/0+$/, '');
  const s = nach ? `${vor}.${nach}` : vor;
  return m[1] === '-' && s !== '0' ? '-' + s : s;
}

/** Dezimalzahlen und ganze Zahlen im Graphen in die Form von Oxigraph (andere Literale bleiben, wie sie sind). */
export function zahlenKanonisch(df: DataFactory, quads: Quad[]): Quad[] {
  return quads.map((q) => {
    const o = q.object, dt = o.termType === 'Literal' ? o.datatype?.value : undefined;
    if (dt !== XSD + 'decimal' && dt !== XSD + 'integer') return q;
    const k = kanonischeZahl(o.value, dt === XSD + 'integer');
    return k === undefined || k === o.value ? q : df.quad(q.subject, q.predicate, df.literal(k, o.datatype));
  });
}

/** Comunica schreibt berechnete xsd:decimal danach ohne «.0» (XSD 1.1, wie Oxigraph). `DecimalLiteral` ist die Klasse aus
 *  @comunica/utils-expression-evaluator (5.x), die der Motor benutzt; sie wird übergeben, das Paket lädt nichts selbst. */
export function comunicaZahlenWieOxigraph(DecimalLiteral: { prototype: object }): void {
  const p = DecimalLiteral.prototype as { specificFormatter?: (v: number) => string; __xsd11?: boolean };
  if (p.__xsd11 || typeof p.specificFormatter !== 'function') return;
  const alt = p.specificFormatter;
  p.specificFormatter = function (this: unknown, v: number): string { const s = alt.call(this, v); return kanonischeZahl(s, false) ?? s; };
  p.__xsd11 = true;
}

export interface Ontologie { quads: Quad[]; regeln: Regel[]; formen: Quad[] }

/** Ontologie aus den Turtle-Texten (ivhb.ttl, messung.ttl, sia416.ttl, regeln.ttl, ivhb-zh.ttl, recht-zh.ttl, recht-gemeinden.ttl): die skolemisierten Quads für
 *  den Graphen, die Regeln und die Formen für SHACL (ohne Skolemisierung, wie regeln.mjs sie in shacl-engine lädt). */
export function ladeOntologie(w: Werkzeuge, texte: string[]): Ontologie {
  const quads = texte.flatMap((t, i) => liesSkolemisiert(w.n3, t, `onto${i + 1}`));
  const regeln = leseRegeln(w.n3, new w.n3.Store(quads));
  const formen = new w.n3.Parser().parse(texte.join('\n'));
  return { quads, regeln, formen };
}

export interface Pruefung { graph: Store; ergebnisse: ShaclErgebnis[]; conforms: boolean; zeiten: Zeiten }

/** R0–R1 über Ontologie und Daten, danach R2/R3 (SHACL). `daten` ohne Blank Nodes (sonst vorher liesSkolemisiert). */
export async function pruefeRegeln(w: Werkzeuge, onto: Ontologie, daten: Quad[]): Promise<Pruefung> {
  const graph = new w.n3.Store(zahlenKanonisch(w.n3.DataFactory, [...onto.quads, ...daten]));
  return pruefeGraph(w, graph, onto.regeln, onto.formen);
}

/** Wie pruefeRegeln, aber auf einem fertigen Graphen (Ontologie und Daten schon darin), z. B. dem Eingang von regeln_py.py. */
export async function pruefeGraph(w: Werkzeuge, graph: Store, regeln: Regel[], formen: Quad[]): Promise<Pruefung> {
  const zeiten = await wendeRegelnAn(w, graph, regeln);
  const t = jetzt();
  const b = await pruefeShacl(w, formen, graph.getQuads(null, null, null, null));
  zeiten['R2/R3 validieren'] = { ms: jetzt() - t, meldungen: b.ergebnisse.length };
  return { graph, ergebnisse: b.ergebnisse, conforms: b.conforms, zeiten };
}

export type { ShaclErgebnis, ShaclWerkzeuge } from '../shacl/index.ts';

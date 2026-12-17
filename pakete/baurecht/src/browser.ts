/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.I13: Einstieg für Browser und Viewer, und die eine Stelle, an der Comunica seine Angleichungen bekommt.
 * - comunicaMitAngleichungen(teile): alle Patches in fester Reihenfolge, dann eine QueryEngine. cli/umgebung.mjs (ladeComunica),
 *   der Browser (pruefeImBrowser) und der Viewer rufen nur diese Funktion; die Patches setzen eine Marke und wirken einmal.
 * - pruefeImBrowser(bytes, kontext, werkzeuge): wie cli/pruefe.mjs, aber ohne fs und Netz. Die Bibliotheken kommen als Module
 *   (statische Importe der Hülle), oxigraph und @ifc-lite/wasm schon initialisiert. Engine und Regelmotor werden je Satz Werkzeuge
 *   einmal gebaut und wiederverwendet (TS.I11: ohne Unterschied im Ergebnis).
 */
import { comunicaZahlenWieOxigraph, type Werkzeuge } from './regeln/index.ts';
import { oxigraphMotor, type OxigraphLib, type N3Text } from './regeln/oxigraph.ts';
import { comunicaDoubleWieOxigraph, comunicaDoubleRechnen } from './rezepte/zahlen.ts';
import { fehlerUngebunden, warnungenOhneBindungen, teilabfragenEigeneVariablen, existsMitBindungen, existsZwischenspeicher,
  filterUeberBind, billigeFehler, leereAggregateEineZeile } from './rezepte/laeufer.ts';
import type { MessEngine } from './messen/messe.ts';
import type { MessWerkzeuge } from './pruefen/messen.ts';
import type { Lite } from './fakten/lite.ts';
import type { Wasm2D } from './ebene.ts';
import { pruefe, type Kontext, type Optionen, type Pruefpaket } from './index.ts';

type P<F extends (...a: any[]) => unknown> = Parameters<F>[0];

/** Die Module von Comunica 5.4.1, die gepatcht werden. Wichtig: dieselben Instanzen, die Comunica selbst lädt (im Bündel die
 *  CJS-Datei von traqula, sonst wirkt teilabfragenEigeneVariablen nicht; TS.I10). */
export interface ComunicaTeile {
  /** @comunica/query-sparql-rdfjs-lite */
  QueryEngine: new () => unknown;
  /** @comunica/utils-expression-evaluator */
  auswerter: P<typeof comunicaDoubleRechnen> & P<typeof fehlerUngebunden> & { DecimalLiteral: { prototype: object }; DoubleLiteral: { prototype: object } };
  /** @traqula/algebra-transformations-1-1 (CJS: dist/cjs/lib/index.js) */
  traqula: P<typeof teilabfragenEigeneVariablen>;
  /** @comunica/actor-optimize-query-operation-filter-pushdown */
  pushdown: P<typeof filterUeberBind> & P<typeof existsMitBindungen>['pushdown'];
  /** @comunica/actor-expression-evaluator-factory-default/lib/InternalEvaluator.js */
  internal: P<typeof existsZwischenspeicher> & P<typeof existsMitBindungen>['auswerter'];
  /** @comunica/utils-algebra */
  algebra: P<typeof existsMitBindungen>['algebra'];
  /** @comunica/actor-query-operation-group */
  gruppe: P<typeof leereAggregateEineZeile>;
  /** @comunica/utils-bindings-factory/lib/bindingsToString.js (das Modul, nicht die Funktion) */
  bindingsToString: P<typeof warnungenOhneBindungen>;
  /** @comunica/utils-expression-evaluator/lib/util/Errors.js (das Modul) */
  fehler: P<typeof billigeFehler>;
}

/** Alle Angleichungen von Comunica an Oxigraph und Python, einmal je Prozess, dann eine neue QueryEngine. */
export function comunicaMitAngleichungen(t: ComunicaTeile): MessEngine {
  // Zahlen wie Oxigraph (decimal, double), double/float nach IEEE (TS.G, TS.R)
  comunicaZahlenWieOxigraph(t.auswerter.DecimalLiteral);
  comunicaDoubleWieOxigraph(t.auswerter.DoubleLiteral);
  comunicaDoubleRechnen(t.auswerter);
  // eigene Hilfsvariablen in Teilabfragen, EXISTS mit Bindungen von aussen, leere Aggregate eine Zeile (TS.R)
  teilabfragenEigeneVariablen(t.traqula);
  existsMitBindungen({ pushdown: t.pushdown, auswerter: t.internal, algebra: t.algebra });
  leereAggregateEineZeile(t.gruppe);
  // für die Rezepte (TS.R): Fehler einer geo3d-Funktion = ungebunden, Warnungstext ohne Bindungen
  fehlerUngebunden(t.auswerter);
  warnungenOhneBindungen(t.bindingsToString);
  // nur für die Zeit (TS.MG4), Ergebnis gleich: EXISTS je Abfrage merken, FILTER unter BIND/OPTIONAL/Join, Fehler ohne Stack
  existsZwischenspeicher(t.internal);
  filterUeberBind(t.pushdown);
  billigeFehler(t.fehler);
  return new t.QueryEngine() as MessEngine;
}

/** Bibliotheken für pruefeImBrowser, als Module übergeben. */
export interface BrowserWerkzeuge {
  /** n3 (Parser, Store, Writer, DataFactory) */
  n3: N3Text & Werkzeuge['n3'] & { DataFactory: Kontext['rdf']['fabrik']; Store: Kontext['rdf']['Store'] };
  /** oxigraph (web), schon initialisiert: Regelmotor R0–R1 und Auswahl der Elemente */
  ox: OxigraphLib & MessWerkzeuge['ox'];
  /** shacl-engine: Validator, shacl-engine/sparql.js, rdf-ext */
  Validator: Werkzeuge['Validator']; sparql?: Werkzeuge['sparql']; fabrik: Werkzeuge['fabrik'];
  comunica: ComunicaTeile;
  /** @ifc-lite/parser (alle Exporte) und RelationshipType aus @ifc-lite/data */
  ifclite: Lite;
  /** @ifc-lite/wasm, schon initialisiert */
  wasm: Wasm2D;
  /** @ifc-lite/geometry: GeometryProcessor für die Netze (V2) */
  GeometryProcessor: new () => { init(): Promise<void>; process(b: Uint8Array): Promise<{ meshes: unknown; coordinateInfo: unknown }>; dispose?(): void };
  /** true: Engine und Regelmotor für diese Prüfung neu bauen */
  neueEngine?: boolean;
  /** Tests: die Engine umhüllen (z. B. Zeit je Abfrage messen) */
  umhuelle?: (engine: MessEngine) => MessEngine;
}

/** Kontext als Daten (die Datei aus C:/dev/daten/tsk/kontext2, terrain als TIN-Text), dazu Ontologie und geo3d.ttl. */
export type BrowserKontext = Omit<Kontext, 'ifclite' | 'rdf' | 'werkzeuge' | 'messen' | 'wasm' | 'terrain' | 'ontologie'> & {
  terrain?: string; quellen?: unknown;
  /** ivhb.ttl, messung.ttl, sia416.ttl, regeln.ttl, ivhb-zh.ttl, recht-zh.ttl, recht-gemeinden.ttl, kontext.ttl in dieser Reihenfolge */
  ontologie: Array<{ name: string; turtle: string }>;
  geo3dTtl: string;
  /** V1: Pythons ein.nt statt der Netze; fehlt es, V2 mit den Netzen von ifc-lite */
  eingang?: string;
};

const warm = new WeakMap<object, { engine: MessEngine; motor: ReturnType<typeof oxigraphMotor> }>();

/** Prüfung eines Modells im Browser: IFC-Bytes, Kontext als Daten, Bibliotheken als Module -> Prüfpaket (wie die CLI). */
export async function pruefeImBrowser(bytes: Uint8Array, kontext: BrowserKontext, w: BrowserWerkzeuge, optionen: Optionen = {}): Promise<Pruefpaket> {
  let e = warm.get(w.comunica);
  if (!e || w.neueEngine) warm.set(w.comunica, e = { engine: comunicaMitAngleichungen(w.comunica), motor: oxigraphMotor(w.ox, w.n3) });
  const engine = w.umhuelle ? w.umhuelle(e.engine) : e.engine;
  const { terrain: tin, quellen: _q, ontologie, geo3dTtl, eingang, ...rest } = kontext;
  const netze = async () => {
    const gp = new w.GeometryProcessor();
    try { await gp.init(); const r = await gp.process(bytes); return { netze: r.meshes, koordinaten: r.coordinateInfo }; } finally { gp.dispose?.(); }
  };
  const k: Kontext = {
    ...rest, ontologie, wasm: w.wasm, ifclite: w.ifclite, rdf: { fabrik: w.n3.DataFactory, Store: w.n3.Store },
    werkzeuge: { n3: w.n3, motor: e.motor, motorName: 'oxigraph', Validator: w.Validator, sparql: w.sparql, fabrik: w.fabrik },
    messen: { engine, ox: w.ox, geo3dTtl, ...(eingang === undefined ? { netze: netze as MessWerkzeuge['netze'] } : { eingang }) },
    terrain: async () => tin as string,
  };
  return pruefe(bytes, k, optionen);
}

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// pruefung TS.V8: Bündel für die Testseite. Die Werkzeuge pruefe_baurecht und pruefpaket_lesen aus dem Browser-Einstieg von
// @ifc-lite/mcp (dist/browser.js), der Kern pruefeImBrowser aus @pruefung/baurecht und seine Bibliotheken als statische Importe,
// so wie pakete/baurecht/test/browser/eintrag.mjs (TS.I13) und der Viewer (TS.V2). Kein Netz: die WASM-Dateien liegen neben dem Bündel.
import * as kern from 'pruefung-kern';   // Alias in seite.mjs: <PRUEF_BAURECHT>
import n3m from 'n3';
import { Validator } from 'shacl-engine';
import * as sparql from 'shacl-engine/sparql.js';
import rdf from 'rdf-ext';
import oxInit, * as ox from 'oxigraph';
import { QueryEngine } from '@comunica/query-sparql-rdfjs-lite';
import * as auswerter from '@comunica/utils-expression-evaluator';
import * as traqula from 'traqula-algebra-cjs';   // dieselbe CJS-Instanz, die Comunica lädt (Alias in seite.mjs)
import * as pushdown from '@comunica/actor-optimize-query-operation-filter-pushdown';
import * as internal from '@comunica/actor-expression-evaluator-factory-default/lib/InternalEvaluator.js';
import * as algebra from '@comunica/utils-algebra';
import * as gruppe from '@comunica/actor-query-operation-group';
import bindingsToString from '@comunica/utils-bindings-factory/lib/bindingsToString.js';
import fehlerKlassen from '@comunica/utils-expression-evaluator/lib/util/Errors.js';
import * as P from '@ifc-lite/parser';
import { RelationshipType } from '@ifc-lite/data';
import * as G from '@ifc-lite/geometry';
import wasmInit, * as W from '@ifc-lite/wasm';
import { baurechtBrowserTools, modellAusBytes, browserKontext, rufeWerkzeug } from '@ifc-lite/mcp/browser';

const n3 = n3m.default ?? n3m;
const comunica = {
  QueryEngine, auswerter, traqula, pushdown, internal, algebra, gruppe,
  bindingsToString: bindingsToString.default ?? bindingsToString, fehler: fehlerKlassen.default ?? fehlerKlassen,
};

/** Die Werkzeuge einmal bauen: oxigraph und ifc-lite-WASM initialisieren, BrowserWerkzeuge wie im Kern beschrieben. */
export async function baueWerkzeuge(ontologie, geo3dTtl, datei) {
  await Promise.all([oxInit(), wasmInit()]);
  const werkzeuge = { n3, ox, Validator, sparql, fabrik: rdf, comunica, ifclite: { ...P, RelationshipType }, wasm: W,
    GeometryProcessor: G.GeometryProcessor };
  return baurechtBrowserTools({ kern, werkzeuge, ontologie, geo3dTtl, datei });
}

export { modellAusBytes, browserKontext, rufeWerkzeug };

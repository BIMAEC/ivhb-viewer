/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V2: die einzige Stelle mit Comunica für das Messen im Prüfkern (Rezepte, kontext.messen). Wie cli/umgebung.mjs ladeComunica
 * (pakete/baurecht im Repo pruefung): Comunica 5.4.1 und alle Angleichungen über kern.comunicaMitAngleichungen (TS.V6), einmal je Worker. Kann oxigraph die
 * Rezept-Regeln ausführen (TS: Messrezepte prüft das), fällt diese Datei mit den sechs direkten Einträgen in package.json weg.
 *
 * Die Angleichungen ändern Module, die Comunica selbst lädt; sie müssen dieselben Instanzen treffen:
 *   - die Comunica-Pakete sind CommonJS: der Default-Import ist module.exports (dasselbe Objekt, das Comunica per require bekommt);
 *   - @traqula/algebra-transformations-1-1 hat einen ESM- und einen CJS-Build, Comunica nimmt per require den CJS-Build;
 *     vite.config.ts lenkt darum den Paketnamen auf den CJS-Build (eine Instanz).
 * Ob alles wirkt, zeigt der Vergleich mit der CLI (zeichengleiche Urteile, Messgraph gleich).
 */

import * as kern from '@pruefung/baurecht';
import { QueryEngine } from '@comunica/query-sparql-rdfjs-lite';
import * as auswerterNs from '@comunica/utils-expression-evaluator';
import * as traqulaNs from '@traqula/algebra-transformations-1-1';
import * as pushdownNs from '@comunica/actor-optimize-query-operation-filter-pushdown/lib/index.js';
import * as internalNs from '@comunica/actor-expression-evaluator-factory-default/lib/InternalEvaluator.js';
import * as algebraNs from '@comunica/utils-algebra/lib/index.js';
import * as gruppeNs from '@comunica/actor-query-operation-group/lib/index.js';
import * as bindungsTextNs from '@comunica/utils-bindings-factory/lib/bindingsToString.js';
import * as fehlerNs from '@comunica/utils-expression-evaluator/lib/util/Errors.js';
import { modul } from './comunicaModul';

export { modul };

let engine: QueryEngine | undefined;

/** Comunica mit allen Angleichungen des Kerns, einmal je Worker. Die Reihenfolge der Patches steht nur im Kern
 *  (src/browser.ts comunicaMitAngleichungen, TS.I13), gleich für CLI, MCP und Viewer; hier werden nur die Module übergeben. */
export function comunicaFuerMessen(): QueryEngine {
  engine ??= kern.comunicaMitAngleichungen({
    QueryEngine,
    auswerter: modul(auswerterNs, '@comunica/utils-expression-evaluator'),
    traqula: modul(traqulaNs, '@traqula/algebra-transformations-1-1'),
    pushdown: modul(pushdownNs, 'filter-pushdown'),
    internal: modul(internalNs, 'InternalEvaluator'),
    algebra: modul(algebraNs, '@comunica/utils-algebra'),
    gruppe: modul(gruppeNs, 'actor-query-operation-group'),
    bindingsToString: modul(bindungsTextNs, 'bindingsToString'),
    fehler: modul(fehlerNs, 'utils-expression-evaluator/lib/util/Errors'),
  }) as QueryEngine;
  return engine;
}

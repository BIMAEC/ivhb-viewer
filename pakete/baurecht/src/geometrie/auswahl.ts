/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Die SELECT-Abfragen der Auswahl (rezept_elemente) in oxigraph, wie Python (ein Motor, Oxigraph).
 * Der Faktengraph kommt als N-Triples-Text; oxigraph wird übergeben (dieselbe Bibliothek wie für die Regeln).
 */
import type { Auswahl } from './index.ts';

interface OxTerm { termType: string; value: string }
export interface OxAuswahlLib {
  Store: new () => {
    load(text: string, o: { format: string }): void;
    query(q: string): unknown;
    free?(): void;
  };
}

/** Auswahl über einen eigenen oxigraph-Store; `freigeben` nach der letzten Abfrage. */
export function oxigraphAuswahl(ox: OxAuswahlLib, nTriples: string): Auswahl & { freigeben(): void } {
  const st = new ox.Store();
  st.load(nTriples, { format: 'application/n-triples' });
  const f = (async (q: string) => {
    const r = st.query(q);
    if (!Array.isArray(r)) return [];
    const aus: string[] = [];
    // erste Variable der Projektion (pyoxigraph: r[0]); die Map von oxigraph-JS trägt nur gebundene Variablen
    const v = /\bSELECT\s+(?:DISTINCT\s+|REDUCED\s+)?\?(\w+)/i.exec(q)?.[1];
    for (const z of r as Array<Map<string, OxTerm>>) {
      const t = (v !== undefined ? z.get(v) : z.values().next().value) as OxTerm | undefined;
      if (t && t.termType === 'NamedNode') aus.push(t.value);
    }
    return aus;
  }) as Auswahl & { freigeben(): void };
  f.freigeben = () => st.free?.();
  return f;
}

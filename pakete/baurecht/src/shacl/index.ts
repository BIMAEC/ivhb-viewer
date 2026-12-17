/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.G: R2/R3 und «genau eine Hauptwohnseite» (SHACL Core in ivhb.ttl, regeln.ttl, ivhb-zh.ttl …) mit shacl-engine 1.1.3,
 * wie im Viewer (lib/rdf/shaclPruefen.ts) und in tools/zielbild/regeln.mjs. pyshacl (regeln_py.py) ist die Gegenprobe.
 * shacl-engine, sein SPARQL-Zusatz und die RDF/JS-Fabrik (rdf-ext oder @zazuko/env) werden übergeben; kein fs, kein Netz.
 */

interface Term { termType: string; value: string }
interface Quad { subject: Term; predicate: Term; object: Term; graph?: Term }

/** RDF/JS-Fabrik mit Datasets (rdf-ext, @zazuko/env). */
export interface ShaclFabrik {
  dataset(): { add(q: Quad): unknown };
  quad(s: Term, p: Term, o: Term): Quad;
  fromTerm?(t: Term): Term;
}
interface EngineErgebnis {
  focusNode?: { term?: Term; value?: string };
  path?: Array<{ predicates?: Term[] }>;
  severity?: Term;
  message?: Term[];
  constraintComponent?: Term;
  shape?: { ptr?: { term?: Term } };
  value?: { term?: Term };
}
export interface ShaclValidatorKlasse {
  new (shapes: unknown, o: { factory: ShaclFabrik; validations?: unknown; targetResolvers?: unknown }): {
    validate(o: { dataset: unknown }): Promise<{ conforms: boolean; results: EngineErgebnis[] }>;
  };
}
export interface ShaclWerkzeuge {
  Validator: ShaclValidatorKlasse;
  fabrik: ShaclFabrik;
  /** `shacl-engine/sparql.js` (für sh:sparql; die Formen nutzen es nur in DQ_DachVorhanden, ohne Ziel). Fehlt es, nur SHACL Core. */
  sparql?: { validations: unknown; targetResolvers: unknown };
}

/** Ein Ergebnis in der Form von regeln_py.py (pyshacl): Fokus, erster Pfad, Schwere, Meldungen; dazu Bedingungsart und Wert. */
export interface ShaclErgebnis {
  fokus: string;
  pfad: string;
  schwere: string;
  meldung: string[];
  bedingung?: string;
  form?: string;
  wert?: string;
}

const datensatz = (f: ShaclFabrik, quads: Iterable<Quad>) => {
  const ds = f.dataset(), t = (x: Term) => (f.fromTerm ? f.fromTerm(x) : x);
  for (const q of quads) ds.add(f.quad(t(q.subject), t(q.predicate), t(q.object)));
  return ds;
};

/** Prüft `daten` gegen `formen`. Debug- und Trace-Ergebnisse zählen nicht (wie im Viewer). */
export async function pruefeShacl(w: ShaclWerkzeuge, formen: Iterable<Quad>, daten: Iterable<Quad>): Promise<{ conforms: boolean; ergebnisse: ShaclErgebnis[] }> {
  const v = new w.Validator(datensatz(w.fabrik, formen), {
    factory: w.fabrik, ...(w.sparql ? { validations: w.sparql.validations, targetResolvers: w.sparql.targetResolvers } : {}),
  });
  const b = await v.validate({ dataset: datensatz(w.fabrik, daten) });
  const ergebnisse = b.results.filter((r) => !/#(Debug|Trace)$/.test(r.severity?.value ?? '')).map((r): ShaclErgebnis => ({
    fokus: r.focusNode?.term?.value ?? r.focusNode?.value ?? '',
    pfad: r.path?.[0]?.predicates?.[0]?.value ?? '',
    schwere: r.severity?.value ?? '',
    meldung: (r.message ?? []).map((m) => m.value),
    bedingung: r.constraintComponent?.value,
    form: r.shape?.ptr?.term?.termType === 'NamedNode' ? r.shape.ptr.term.value : undefined,
    wert: r.value?.term?.value,
  }));
  return { conforms: ergebnisse.length === 0, ergebnisse };
}

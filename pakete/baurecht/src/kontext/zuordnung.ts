/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Welche Liste des Kontexts (Ebene eines Geodienstes) als welcher Rohfakt in den Faktengraphen kommt.
 * Die Tabelle steht in der Ontologie (ontologie/kontext.ttl, ivhba:Kontextebene); zuordnungAusQuads liest sie.
 * ZUORDNUNG_VORGABE ist dieselbe Tabelle für Aufrufer, die kontext.ttl (noch) nicht mitgeben (Viewer bis zur Übernahme), seither
 * aus kontext.ttl erzeugt (zuordnung-vorgabe.ts); test/kontext/geo1.test.mjs prüft weiter, dass beide gleich sind.
 */

export interface Kontextebene {
  /** Liste in Kontext.geodienste */
  schluessel: string;
  /** Rohfakt-Klasse (volle IRI) */
  klasse: string;
  /** IRI ohne Kennung: urn:<stamm>:<i> */
  stamm: string;
  /** 0 = eigene Parzelle, sonst Reihenfolge der Listen (wie schreibe_modell) */
  reihenfolge: number;
  kennung?: 'egrid' | 'egid' | 'objid';
  /** Name der Ebene im Dienst */
  ebene?: string;
  /** Begriff (volle IRI), nur Verweis */
  begriff?: string;
  /** Datensatz im Quellenregister (dct:source, ontologie/extern/QUELLEN.ttl) */
  quelle?: string;
  /** Verweise auf amtliche URIs (ivhba:verweis), nach Merkmal und Prädikat sortiert */
  verweise?: Verweis[];
}

/** <Objekt> <praedikat> <stamm + Wert von merkmale[merkmal]> */
export interface Verweis { merkmal: string; praedikat: string; stamm: string }

const IVHBA = 'https://w3id.org/ivhb/ableitung#';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', DCT_SOURCE = 'http://purl.org/dc/terms/source';

// Die Tabelle für Aufrufer ohne kontext.ttl ist erzeugt (tools/zielbild/kontext-uebersetzen.mjs), keine Handkopie mehr
export { ZUORDNUNG_VORGABE } from './zuordnung-vorgabe.ts';

interface T { termType: string; value: string }
interface Q { subject: T; predicate: T; object: T }

/** Die Tabelle aus den Quads von kontext.ttl: jede ivhba:Kontextebene mit Schlüssel, Rohfakt, Stamm und Reihenfolge, nach Reihenfolge. */
export function zuordnungAusQuads(quads: readonly Q[]): Kontextebene[] {
  const je = new Map<string, Map<string, string>>();
  const ebenen = new Set<string>();
  const verweisVon = new Map<string, string[]>();   // ivhba:verweis hat mehrere Werte, die Map `je` hielte nur einen
  for (const q of quads) {
    if (q.predicate.value === RDF_TYPE && q.object.value === IVHBA + 'Kontextebene') ebenen.add(q.subject.value);
    if (q.predicate.value === IVHBA + 'verweis') verweisVon.set(q.subject.value, [...(verweisVon.get(q.subject.value) ?? []), q.object.value]);
    const name = q.predicate.value.startsWith(IVHBA) ? q.predicate.value.slice(IVHBA.length)
      : q.predicate.value === DCT_SOURCE && q.object.termType === 'NamedNode' ? 'quelle' : undefined;
    if (!name) continue;
    const m = je.get(q.subject.value) ?? new Map<string, string>();
    m.set(name, q.object.value);
    je.set(q.subject.value, m);
  }
  const aus: Kontextebene[] = [];
  for (const s of ebenen) {
    const m = je.get(s);
    const schluessel = m?.get('schluessel'), klasse = m?.get('rohfakt'), stamm = m?.get('iriStamm'), r = m?.get('reihenfolge');
    if (!m || !schluessel || !klasse || !stamm || r === undefined) continue;
    const kennung = m.get('kennung');
    if (kennung !== undefined && kennung !== 'egrid' && kennung !== 'egid' && kennung !== 'objid') throw new Error(`kontext.ttl: ${s} ivhba:kennung «${kennung}» unbekannt`);
    aus.push({ schluessel, klasse, stamm, reihenfolge: Number(r), ...(kennung ? { kennung } : {}),
      ...(m.get('ebene') ? { ebene: m.get('ebene') } : {}), ...(m.get('begriff') ? { begriff: m.get('begriff') } : {}),
      ...(m.get('quelle') ? { quelle: m.get('quelle') } : {}) });
    const verweise = (verweisVon.get(s) ?? []).map((v) => {
      const d = je.get(v), merkmal = d?.get('verweisMerkmal'), praedikat = d?.get('verweisPraedikat'), stamm = d?.get('uriStamm');
      if (!merkmal || !praedikat || !stamm) throw new Error(`kontext.ttl: ${s} ivhba:verweis ohne ivhba:verweisMerkmal, ivhba:verweisPraedikat oder ivhba:uriStamm`);
      return { merkmal, praedikat, stamm };
    }).sort((a, b) => (a.merkmal + ' ' + a.praedikat).localeCompare(b.merkmal + ' ' + b.praedikat));
    if (verweise.length) aus[aus.length - 1].verweise = verweise;
  }
  aus.sort((a, b) => a.reihenfolge - b.reihenfolge);
  if (aus[0]?.reihenfolge !== 0 || aus.filter((e) => e.reihenfolge === 0).length !== 1) throw new Error('kontext.ttl: genau eine Ebene mit ivhba:reihenfolge 0 (die eigene Parzelle) erwartet');
  return aus;
}

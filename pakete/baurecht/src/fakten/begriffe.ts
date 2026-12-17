/**
 * Begriffe der Erkennung als rdf:type.
 * Jede Regel mit ivhba:schreibtTyp (erkennung.ttl, Tabelle ERKENNUNG_BEGRIFFE vom Übersetzer) gibt jedem Objekt mit einer ihrer
 * Klassen, das alle Bedingungen erfüllt, ihren Typ. Abfragen, Rezepte und Regeln fragen danach nur noch nach dem Begriff
 * (z. B. ivhb:Aussenwand), nicht mehr nach IFC-Klasse, IsExternal oder PredefinedType. Läuft in V1 (Python-Eingang) und V2 (Fakten).
 */
import { ERKENNUNG_BEGRIFFE, type ErkBegriff } from './erkennung.ts';

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
type Term = { termType: string; value: string; datatype?: { value: string } };
type Q = { subject: Term; predicate: Term; object: Term };
type Fabrik<T> = { quad(s: never, p: never, o: never): T; namedNode(v: string): never };

/** Die zusätzlichen rdf:type-Tripel (ohne die, die schon da sind), sortiert nach Regel und Objekt. */
export function begriffe<T>(quads: readonly Q[], df: Fabrik<T>, regeln: readonly ErkBegriff[] = ERKENNUNG_BEGRIFFE): T[] {
  const typen = new Map<string, Set<string>>();
  const werte = new Map<string, Map<string, Set<string>>>();     // Subjekt -> Prädikat -> Wert|Datentyp
  for (const q of quads) {
    if (q.subject.termType !== 'NamedNode') continue;
    if (q.predicate.value === RDF_TYPE) {
      if (!typen.has(q.subject.value)) typen.set(q.subject.value, new Set());
      typen.get(q.subject.value)!.add(q.object.value);
    } else if (q.object.termType === 'Literal') {
      let m = werte.get(q.subject.value); if (!m) werte.set(q.subject.value, (m = new Map()));
      let s = m.get(q.predicate.value); if (!s) m.set(q.predicate.value, (s = new Set()));
      s.add(q.object.value + '|' + (q.object.datatype?.value ?? 'http://www.w3.org/2001/XMLSchema#string'));
    }
  }
  const aus: T[] = [];
  for (const r of regeln) {
    for (const [s, t] of [...typen].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (t.has(r.typ) || !r.klassen.some((k) => t.has(k))) continue;
      const ok = r.bedingungen.every((b) => {
        if ('ohneKlassen' in b) return !b.ohneKlassen.some((k) => t.has(k));
        const hat = b.praedikate.some((p) => werte.get(s)?.get(p)?.has(b.wert + '|' + b.datentyp));
        return b.nicht ? !hat : hat;
      });
      if (!ok) continue;
      t.add(r.typ);   // ein Begriff kann auf einem anderen aufbauen (Reihenfolge der Tabelle)
      aus.push(df.quad(df.namedNode(s), df.namedNode(RDF_TYPE), df.namedNode(r.typ)));
    }
  }
  return aus;
}

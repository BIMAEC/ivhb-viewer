/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.I14: Variante B, das Soll aus der Atlas-Antwort. Verschoben aus dem Viewer (apps/viewer/src/lib/rdf/zielbildSoll.ts, ts-viewer
 * fda7399dd), damit CLI, MCP und Viewer es gleich machen. Prüfkern und Regeln sind bei A und B gleich; nur kontext.zonen kommt
 * aus einer anderen Quelle: A die Zonendatei in Zielbild-Form, B der Soll-Graph von Atlas in dieselbe Form gebracht.
 *
 * Die flachen SHACL-Shapes des Soll-Graphen werden eine ivhb:Bauzone mit einem ivhb:Grenzwert je Grenze (Bau- und Zonenordnung), in der Form
 * einer Zonendatei (ontologie/gemeinden/zonen). Kein Recht hier: welche Grenze ein Wert ist, sagt die Ontologie (das
 * Mass ist eine ivhb:Pruefgroesse, Paket 4); nur die drei Grenzabstand-Shapes nennen eine Vorlage, weil die alten Shapes die Art in
 * der Zielklasse tragen. Zonenwerte der Nutzungsplanung (GIS-ZH, am Zonenknoten des Ist-Graphen) füllen, was Atlas offen lässt.
 *
 * Einziger Unterschied zum Viewer: n3 und die Ontologie werden übergeben (der Kern importiert nichts); die Prüfgrössen kommen aus
 * ivhb.ttl und ivhb-zh.ttl von kontext.ontologie statt aus ivhbZielbild.generated.
 */
import { ATLAS_DATEIEN } from '../dateien.ts';

interface Term { termType: string; value: string }
interface Quad { subject: Term; predicate: Term; object: Term }
/** RDF/JS DatasetCore (Teil): iterierbar, match */
export interface SollDataset extends Iterable<Quad> { match(s?: Term | null, p?: Term | null, o?: Term | null): Iterable<Quad> }
export interface SollUmgebung {
  n3: { Parser: new () => { parse(text: string): Quad[] } };
  /** wie kontext.ontologie; gelesen werden ivhb.ttl und zuerich.ttl (ATLAS_DATEIEN) */
  ontologie: Array<{ name: string; turtle: string }>;
}

const IVHB = 'https://w3id.org/ivhb#';
const SH = 'http://www.w3.org/ns/shacl#';

/** Zonenwert der Nutzungsplanung (GIS-ZH) am Zonenknoten des Ist-Graphen → Mass (Prüfgrösse). */
const GIS: Record<string, string> = {
  zonenVollgeschosseMax: 'vollgeschossZahl', zonenDachgeschosseMax: 'dachgeschossZahl', zonenAttikageschosseMax: 'attikageschossZahl',
  zonenUntergeschosseMax: 'untergeschossZahl', zonenAusnuetzungszifferMax: 'ausnuetzungsziffer', zonenFassadenhoeheTraufseitigMax: 'fassadenHoehe',
};

const RDF_TYPE_PG = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const pgMerken = new WeakMap<object, Record<string, string>>();
/** Ist-Eigenschaft (lokaler Name) → sie selbst, wenn sie in ivhb.ttl oder zuerich.ttl eine ivhb:Pruefgroesse ist (Paket 4). */
function pgVon(u: SollUmgebung): Record<string, string> {
  let pg = pgMerken.get(u.ontologie);
  if (pg) return pg;
  pg = {};
  const text = u.ontologie.filter((o) => ATLAS_DATEIEN.includes(o.name)).map((o) => o.turtle).join('\n');
  for (const q of new u.n3.Parser().parse(text)) {
    if (q.predicate.value === RDF_TYPE_PG && q.object.value === IVHB + 'Pruefgroesse') pg[q.subject.value.slice(IVHB.length)] = q.subject.value.slice(IVHB.length);
  }
  pgMerken.set(u.ontologie, pg);
  return pg;
}

export interface SollAlsZone {
  gemeinde: string;
  code: string;
  /** Turtle in der Form einer Zonendatei */
  text: string;
  /** Shapes ohne Prüfgrösse im Zielbild (z. B. giebelFassadenHoehe, dort ein Zuschlag): Klasse/Pfad */
  uebergangen: string[];
  /** übernommene Grenzen: von Atlas, von GIS-ZH */
  anzahl: { atlas: number; gis: number };
}

const lokal = (t: Term) => t.value.slice(t.value.lastIndexOf('#') + 1);
const textLit = (s: string) => JSON.stringify(s);

/**
 * Soll-Graph (shapes) und, für die Zonenwerte von GIS-ZH, Ist-Graph (data) → eine Zone in Zielbild-Form.
 * `zone` benennt sie (Gemeinde und Code der Nutzungsplanung); was fehlt, wird «?».
 */
export function sollAlsZonendatei(shapes: SollDataset, ist: SollDataset | undefined, zone: { gemeinde?: string; code?: string }, u: SollUmgebung): SollAlsZone {
  const gemeinde = zone.gemeinde ?? '?', code = zone.code ?? '?';
  const z = '<urn:atlas:zone>';
  const zeilen = [
    '@prefix ivhb: <https://w3id.org/ivhb#> .',
    '@prefix rd: <https://w3id.org/ivhb/regeldatei#> .',
    '@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .',
    '',
    `${z} a ivhb:Bauzone ; ivhb:zonenCode ${textLit(code)} ; rd:gemeinde ${textLit(gemeinde)} ; rd:quelle "Baurechtsbot (Atlas)" .`,   // rd:quelle wie die Zonendateien (ivhb:zonenQuelle gab es nur in der alten Ontologie)
  ];
  const by = new Map<string, Array<{ p: string; o: Term }>>();
  for (const q of shapes) {
    const k = `${q.subject.termType}:${q.subject.value}`;
    by.set(k, [...(by.get(k) ?? []), { p: q.predicate.value, o: q.object }]);
  }
  const von = (t: Term) => by.get(`${t.termType}:${t.value}`) ?? [];
  const uebergangen: string[] = [];
  const sollPg = new Set<string>();
  const pgs = pgVon(u);
  let n = 0;
  const grenzwert = (art: 'vorlage' | 'fuerMass', ziel: string, wert: string, fundstelle: string) => {
    zeilen.push(`<urn:atlas:grenzwert${++n}> a ivhb:Grenzwert ; ivhb:${art} ivhb:${ziel} ; ivhb:festgelegtIn ivhb:BauUndZonenordnung ; ivhb:inZone ${z} ;`,
      `  ivhb:wert "${wert}"^^xsd:decimal ; ivhb:fundstelle ${textLit(fundstelle)} ; ivhb:begruendung ${textLit(fundstelle)}@de .`);   // Atlas-Wert ohne Gesetzesstelle
  };
  for (const ts of by.values()) {
    const tc = ts.find((t) => t.p === SH + 'targetClass')?.o;
    if (!tc) continue;
    const klasse = lokal(tc);
    for (const pr of ts.filter((t) => t.p === SH + 'property')) {
      const b = von(pr.o);
      const pfad = b.find((t) => t.p === SH + 'path')?.o;
      const g = b.find((t) => /(min|max)Inclusive$/.test(t.p))?.o;
      if (!pfad || !g || !pfad.value.startsWith(IVHB)) continue;
      const p = lokal(pfad);
      const wert = Number(g.value);
      if (!Number.isFinite(wert)) continue;
      const fundstelle = `Baurechtsbot (Atlas), ${klasse}/${p}`;
      if (p === 'grenzAbstand' && klasse === 'Hauptwohnseite') grenzwert('vorlage', 'ZH_GrosserGrundabstand', String(wert), fundstelle);
      else if (p === 'grenzAbstand' && klasse === 'AndereGebaeudeseite') grenzwert('vorlage', 'ZH_KleinerGrundabstand', String(wert), fundstelle);
      else if (p === 'kleinbautenGrenzabstand') grenzwert('vorlage', 'ZH_KleinbautenGrenzabstand', String(wert), fundstelle);
      else if (pgs[p]) { grenzwert('fuerMass', pgs[p], String(wert), fundstelle); sollPg.add(pgs[p]); }
      else uebergangen.push(`${klasse}/${p}`);
    }
  }
  const atlas = n;
  // GIS-ZH an der Zone der Parzelle, auf der die Gebäude stehen: nur wo Atlas keinen Wert gab
  if (ist) {
    const nn = (value: string): Term => ({ termType: 'NamedNode', value });
    const grundstuecke = new Set([...ist.match(null, nn(IVHB + 'stehtAuf'))].map((q) => q.object.value));
    const zonen = new Set([...ist.match(null, nn(IVHB + 'liegtInZone'))]
      .filter((q) => grundstuecke.has(q.subject.value)).map((q) => q.object.value));
    const gesehen = new Set<string>();
    for (const q of ist) {
      const pg = GIS[q.predicate.value.slice(IVHB.length)];
      if (!pg || !q.predicate.value.startsWith(IVHB) || !zonen.has(q.subject.value) || sollPg.has(pg) || gesehen.has(pg)) continue;
      if (!Number.isFinite(Number(q.object.value))) continue;
      gesehen.add(pg);
      grenzwert('fuerMass', pg, String(Number(q.object.value)), `GIS-ZH Nutzungsplanung, ${lokal(q.predicate)}`);
    }
  }
  return { gemeinde, code, text: zeilen.join('\n') + '\n', uebergangen, anzahl: { atlas, gis: n - atlas } };
}

/** true, wenn der Soll-Graph mindestens eine flache Shape mit Zielklasse hat */
export function hatSollShapes(shapes: SollDataset | undefined): boolean {
  if (!shapes) return false;
  return [...shapes.match(null, { termType: 'NamedNode', value: SH + 'targetClass' })].length > 0;
}

// TS.LBD2: extract of the IFCtoLBD original (D-016) for EL5324, the part the test lbdOriginal.test.ts compares.
// Run (from apps/viewer): node src/lib/graphvarianten/fixtures/el5324-ifctolbd-auszug.mjs [path to el5324.lbd.ttl]
// Writes el5324-ifctolbd-auszug.json next to this file: per GlobalId the bot:/beo: classes, the relations
// hasBuilding/hasStorey/hasSpace/containsElement/hasSubElement/adjacentElement as GlobalId pairs, and the counts of what is known to differ.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Parser } from 'n3';

const QUELLE = process.argv[2] ?? `${process.env.GRAPH_KONVERTER_DIR ?? 'C:/dev/werkzeuge'}/out/el5324.lbd.ttl`;
const text = readFileSync(QUELLE, 'utf8');
const quads = new Parser({ format: 'Turtle' }).parse(text);
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const BOT = 'https://w3id.org/bot#';
const BEO = 'https://pi.pauwel.be/voc/buildingelement#';
const GUID = 'http://lbd.arch.rwth-aachen.de/props#globalIdIfcRoot_attribute_simple';

const guid = new Map();
for (const q of quads) if (q.predicate.value === GUID) guid.set(q.subject.value, q.object.value);
const klassen = {};
let interfaces = 0;
for (const q of quads) {
  if (q.predicate.value !== RDF_TYPE) continue;
  if (q.object.value === BOT + 'Interface') { interfaces++; continue; }
  const g = guid.get(q.subject.value);
  const k = q.object.value.startsWith(BOT) ? 'bot:' + q.object.value.slice(BOT.length) : q.object.value.startsWith(BEO) ? 'beo:' + q.object.value.slice(BEO.length) : undefined;
  if (!g || !k) continue;
  (klassen[g] ??= []).push(k);
}
for (const g of Object.keys(klassen)) klassen[g].sort();
const beziehungen = {};
for (const p of ['hasBuilding', 'hasStorey', 'hasSpace', 'containsElement', 'hasSubElement', 'adjacentElement']) {
  beziehungen[p] = quads.filter((q) => q.predicate.value === BOT + p)
    .map((q) => [guid.get(q.subject.value), guid.get(q.object.value)])
    .filter(([s, o]) => s && o).map(([s, o]) => `${s} ${o}`).sort();
}
// Openings: bot:Element without a beo class (IfcOpeningElement); the re-implementation leaves them out on purpose.
const oeffnungen = Object.entries(klassen).filter(([, k]) => k.includes('bot:Element') && !k.some((x) => x.startsWith('beo:'))).map(([g]) => g).sort();
const props = new Set(quads.map((q) => q.predicate.value).filter((p) => p.startsWith('http://lbd.arch.rwth-aachen.de/props#')));

const aus = {
  quelle: 'IFCtoLBD (Java, D-016), C:/dev/werkzeuge/out/el5324.lbd.ttl, Modell EFH_EL5324_Grenzabstand_IFC4x3_ohne_Gelaende.ifc',
  sha256Turtle: createHash('sha256').update(readFileSync(QUELLE)).digest('hex'),
  sha256Modell: '7009e88d54cf27d8bd3051e9647e1f6d803848be73032782d8a8849bad0e07d8',
  tripel: quads.length,
  klassen: Object.fromEntries(Object.entries(klassen).sort(([a], [b]) => (a < b ? -1 : 1))),
  beziehungen,
  bekannteUnterschiede: { oeffnungen, interfaces, propsPraedikate: props.size },
};
const ziel = fileURLToPath(new URL('./el5324-ifctolbd-auszug.json', import.meta.url));
writeFileSync(ziel, JSON.stringify(aus, null, 1) + '\n');
console.log(ziel, Object.keys(klassen).length, 'GlobalIds,', Object.entries(beziehungen).map(([p, v]) => `${p} ${v.length}`).join(', '), `, Öffnungen ${oeffnungen.length}, Interfaces ${interfaces}`);

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAtlasZweiteilig, repariereJson, verbindeAntworten, type FetchEinzeln } from './atlasZweiteilig';
import { AtlasIvhbError } from './ivhbApi';
import { SHACL_NAMESPACES, shapesFromJsonLd } from '../rdf/shaclSerialize';

const KONTEXT = { sh: 'http://www.w3.org/ns/shacl#', ivhb: 'http://example.org/ivhb#' };
const shape = (id: string, wert: number) => ({
  '@id': `ivhb:${id}`,
  '@type': 'sh:NodeShape',
  'sh:property': { 'sh:path': 'ivhb:x', 'sh:maxInclusive': wert },
});
const dok = (...knoten: object[]) => JSON.stringify({ '@context': KONTEXT, '@graph': knoten });
const eingabe = (felder: Record<string, unknown>) => ({ '@id': 'ivhb:Eingabedaten', '@type': 'ivhb:Eingabedaten', ...felder });

describe('Antworten verbinden', () => {
  it('joins the shapes of both answers, and keeps the first one where both have the same', () => {
    const r = verbindeAntworten([dok(shape('A', 1), shape('B', 2)), dok(shape('B', 99), shape('C', 3))]);
    assert.ok(r);
    const graph = JSON.parse(r)['@graph'] as Array<Record<string, unknown>>;
    assert.deepEqual(graph.map((k) => k['@id']), ['ivhb:A', 'ivhb:B', 'ivhb:C']);
    assert.equal((graph[1]['sh:property'] as Record<string, unknown>)['sh:maxInclusive'], 2);
    assert.deepEqual(JSON.parse(r)['@context'], SHACL_NAMESPACES);
  });

  it('joins the Eingabedaten field by field: first value, reasons and legal bases added', () => {
    const r = verbindeAntworten([
      dok(eingabe({ 'ivhb:zone': 'WG3', 'ivhb:grundstuecksflaeche': 800, 'ivhb:ohneGrenzwert': 'Kniestock: nicht geregelt (Art. 5)', 'ivhb:rechtsgrundlage': 'Art. 5 BZO' })),
      dok(eingabe({ 'ivhb:zone': 'WG3 (anders)', 'ivhb:ohneGrenzwert': 'Gebäudeabstand: nicht gefunden', 'ivhb:rechtsgrundlage': 'Art. 9 BZO', 'ivhb:extra': 'x' })),
    ]);
    assert.ok(r);
    const e = (JSON.parse(r)['@graph'] as Array<Record<string, unknown>>).find((k) => k['@id'] === 'ivhb:Eingabedaten')!;
    assert.equal(e['ivhb:zone'], 'WG3');
    assert.equal(e['ivhb:grundstuecksflaeche'], 800);
    assert.equal(e['ivhb:ohneGrenzwert'], 'Kniestock: nicht geregelt (Art. 5); Gebäudeabstand: nicht gefunden');
    assert.equal(e['ivhb:rechtsgrundlage'], 'Art. 5 BZO; Art. 9 BZO');
    assert.equal(e['ivhb:extra'], 'x');
  });

  it('adds up the level notes and the special rules of both answers', () => {
    const r = verbindeAntworten([
      dok(eingabe({ 'ivhb:ebene': 'Kniestockhöhe: Kanton (§ 275 Abs. 2 PBG)' })),
      dok(eingabe({ 'ivhb:ebene': 'Gebäudeabstand: Kanton (§ 271 PBG)', 'ivhb:sondersachen': 'Attikazuschlag: +3.3 m (Art. 13)' })),
    ]);
    const e = (JSON.parse(r!)['@graph'] as Array<Record<string, unknown>>)[0];
    assert.equal(e['ivhb:ebene'], 'Kniestockhöhe: Kanton (§ 275 Abs. 2 PBG); Gebäudeabstand: Kanton (§ 271 PBG)');
    assert.equal(e['ivhb:sondersachen'], 'Attikazuschlag: +3.3 m (Art. 13)');
  });

  it('does not repeat a reason that stands already, and fills an empty field from the other answer', () => {
    const r = verbindeAntworten([
      dok(eingabe({ 'ivhb:ohneGrenzwert': '', 'ivhb:rechtsgrundlage': 'Art. 5 BZO' })),
      dok(eingabe({ 'ivhb:ohneGrenzwert': 'ÜZ: nicht geregelt', 'ivhb:rechtsgrundlage': 'Art. 5 BZO' })),
    ]);
    const e = (JSON.parse(r!)['@graph'] as Array<Record<string, unknown>>)[0];
    assert.equal(e['ivhb:ohneGrenzwert'], 'ÜZ: nicht geregelt');
    assert.equal(e['ivhb:rechtsgrundlage'], 'Art. 5 BZO');
  });

  it('treats a node with or without the ivhb: prefix as the same', () => {
    const r = verbindeAntworten([dok({ '@id': 'Eingabedaten', 'ivhb:zone': 'K1' }), dok(eingabe({ 'ivhb:zone': 'W2' }))]);
    assert.equal((JSON.parse(r!)['@graph'] as unknown[]).length, 1);
  });

  it('gives up where an answer is no JSON-LD graph', () => {
    assert.equal(verbindeAntworten([dok(shape('A', 1)), 'kein json']), undefined);
    assert.equal(verbindeAntworten([dok(shape('A', 1)), '{"foo":1}']), undefined);
  });
});

describe('Kontext der Antwort', () => {
  const mitKontext = (kontext: unknown, ...knoten: object[]) => JSON.stringify({ ...(kontext === undefined ? {} : { '@context': kontext }), '@graph': knoten });
  const falsch = { ...KONTEXT, xsd: 'http://www.w3.org/XMLSchema#', ex: 'http://example.org/x#' };

  it('outputs the app context, whatever the answers carry (wrong xsd, unknown prefix, none)', () => {
    const r = verbindeAntworten([mitKontext(falsch, shape('A', 1)), mitKontext(undefined, shape('B', 2))]);
    assert.deepEqual(JSON.parse(r!)['@context'], SHACL_NAMESPACES);
    const nur = verbindeAntworten([mitKontext(undefined, shape('A', 1))]);
    assert.deepEqual(JSON.parse(nur!)['@context'], SHACL_NAMESPACES);
  });

  it('reads the same triples with a wrong xsd or an unknown prefix in the answer as without a context', () => {
    const knoten = { ...shape('A', 1), 'sh:targetClass': 'ivhb:Gebaeude', 'ivhb:ex': 'ex:Q' };
    const a = [...shapesFromJsonLd(mitKontext(falsch, knoten))].filter((q) => q.object.termType !== 'BlankNode' && q.subject.termType !== 'BlankNode').map((q) => q.object.value).sort();
    const b = [...shapesFromJsonLd(mitKontext(undefined, knoten))].filter((q) => q.object.termType !== 'BlankNode' && q.subject.termType !== 'BlankNode').map((q) => q.object.value).sort();
    assert.deepEqual(a, b);
    assert.ok(a.includes('http://example.org/ivhb#Gebaeude'));
  });

  it('says a differing or unknown prefix in the hinweise, and says nothing for a missing or matching context', async () => {
    const ant = (j: string) => ({ address: '', modus: 'prompt' as const, jsonLd: j, durationMs: 5 });
    const lauf = (j1: string, j2: string) => fetchAtlasZweiteilig('', ['eins', 'zwei'], {}, async (_a, o) => ant(o?.prompt === 'eins' ? j1 : j2));
    const r = await lauf(mitKontext(KONTEXT, shape('A', 1)), mitKontext(falsch, shape('B', 2)));
    assert.equal(r.hinweise.length, 2);
    assert.match(r.hinweise[0], /Teil 2: Präfix «xsd»/);
    assert.match(r.hinweise[1], /Teil 2: Unbekanntes Präfix «ex»/);
    const still = await lauf(mitKontext(undefined, shape('A', 1)), mitKontext(KONTEXT, shape('B', 2)));
    assert.deepEqual(still.hinweise, []);
  });
});

describe('JSON reparieren', () => {
  const ok = '{"@context":{"a":"b"},"@graph":[{"@id":"ivhb:Eingabedaten","ivhb:zone":"K2B (100 %)"}]}';

  it('leaves a valid answer as it is', () => {
    assert.equal(repariereJson(ok), ok);
  });

  it('drops a closing bracket too many at the end (the slip of a real answer)', () => {
    const kaputt = '{"@context":{"a":"b"},"@graph":[{"@id":"ivhb:Eingabedaten","ivhb:zone":"K2B (100 %)"}}]}';
    assert.equal(repariereJson(kaputt), ok);
  });

  it('drops text after the closed document', () => {
    assert.equal(repariereJson(`${ok}}`), ok);
    assert.equal(repariereJson(`${ok}]}`), ok);
  });

  it('puts in a closing bracket that is missing at the end', () => {
    const kaputt = '{"@context":{"a":"b"},"@graph":[{"@id":"ivhb:Eingabedaten","ivhb:zone":"K2B (100 %)"}';
    assert.equal(repariereJson(kaputt), ok);
  });

  it('does not take brackets inside a string for structure', () => {
    const mit = '{"@graph":[{"@id":"x","ivhb:ohneGrenzwert":"Kniestock: nicht geregelt (Art. 4 {Abs. 12}; ]"}]}';
    assert.equal(repariereJson(mit), mit);
    assert.equal(repariereJson(`${mit}}`), mit);
  });

  it('gives up on what is not a slip of closing brackets', () => {
    assert.equal(repariereJson('Entschuldigung, das weiss ich nicht.'), undefined);
    assert.equal(repariereJson('{"a": "nicht beendet'), undefined);
    assert.equal(repariereJson('{"a": nope}'), undefined);
  });
});

describe('Abruf in zwei Teilen', () => {
  const antwort0 = (jsonLd: string) => ({ address: '', modus: 'prompt' as const, jsonLd, durationMs: 5 });

  it('repairs a bracket slip in the second answer instead of losing the part, and says so', async () => {
    const heil2 = dok(shape('B', 2));
    const kaputt2 = heil2.slice(0, -2) + '}]}'; // one closing brace too many before «]}»
    const einzeln: FetchEinzeln = async (_a, o) => antwort0(o?.prompt === 'eins' ? dok(shape('A', 1)) : kaputt2);
    const r = await fetchAtlasZweiteilig('', ['eins', 'zwei'], {}, einzeln);
    assert.equal(r.vollstaendig, true);
    assert.deepEqual(r.warnungen, []);
    assert.equal(r.hinweise.length, 1);
    assert.match(r.hinweise[0], /Teil 2/);
    assert.equal((JSON.parse(r.jsonLd)['@graph'] as unknown[]).length, 2);
  });

  const antwort = (jsonLd: string) => ({ address: '', modus: 'prompt' as const, jsonLd, durationMs: 5, promptVersion: 'v1', requestId: 'r1' });

  it('asks every prompt, joins the answers and reports nothing missing', async () => {
    const gesehen: string[] = [];
    const einzeln: FetchEinzeln = async (_a, o) => {
      gesehen.push(o?.prompt ?? '');
      return antwort(o?.prompt === 'eins' ? dok(shape('A', 1)) : dok(shape('B', 2)));
    };
    const r = await fetchAtlasZweiteilig('', ['eins', 'zwei'], { egrid: 'CH123456789012' }, einzeln);
    assert.deepEqual(gesehen.sort(), ['eins', 'zwei']);
    assert.equal(r.vollstaendig, true);
    assert.deepEqual(r.warnungen, []);
    assert.equal((JSON.parse(r.jsonLd)['@graph'] as unknown[]).length, 2);
  });

  it('a failing second request costs only its limits, with a note', async () => {
    const einzeln: FetchEinzeln = async (_a, o) => {
      if (o?.prompt === 'zwei') throw new AtlasIvhbError('timeout', 'Zeitlimit');
      return antwort(dok(shape('A', 1)));
    };
    const r = await fetchAtlasZweiteilig('', ['eins', 'zwei'], {}, einzeln);
    assert.equal(r.vollstaendig, false);
    assert.equal(r.warnungen.length, 1);
    assert.match(r.warnungen[0], /Teil 2/);
    assert.equal((JSON.parse(r.jsonLd)['@graph'] as unknown[]).length, 1);
  });

  it('a failing first request fails the query', async () => {
    const einzeln: FetchEinzeln = async (_a, o) => {
      if (o?.prompt === 'eins') throw new AtlasIvhbError('unauthorized', 'Key falsch');
      return antwort(dok(shape('B', 2)));
    };
    await assert.rejects(fetchAtlasZweiteilig('', ['eins', 'zwei'], {}, einzeln), /Key falsch/);
  });

  it('a second answer that is no JSON-LD leaves the first as it is, with a note', async () => {
    const einzeln: FetchEinzeln = async (_a, o) => antwort(o?.prompt === 'eins' ? dok(shape('A', 1)) : 'Entschuldigung, das weiss ich nicht.');
    const r = await fetchAtlasZweiteilig('', ['eins', 'zwei'], {}, einzeln);
    assert.equal(r.vollstaendig, false);
    assert.match(r.warnungen[0], /nicht mit der ersten verbinden/);
    assert.equal(r.jsonLd, dok(shape('A', 1)));
  });

  it('a cancelled second request cancels the query', async () => {
    const einzeln: FetchEinzeln = async (_a, o) => {
      if (o?.prompt === 'zwei') throw new AtlasIvhbError('cancelled', 'abgebrochen');
      return antwort(dok(shape('A', 1)));
    };
    await assert.rejects(fetchAtlasZweiteilig('', ['eins', 'zwei'], {}, einzeln), /abgebrochen/);
  });
});

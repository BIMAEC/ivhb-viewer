/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapesToTurtle, shapesFromTurtle, shapesToJsonLd, shapesFromJsonLd, parseShapesAutoDetect, extractAuxiliaryInputData, repairSurplusClosers, looksLikeSollGraph } from './shaclSerialize.js';

// ALT.1/D42: the round-trip tests over the shapes of the viewer's own check (buildGraphs, validateAgainstShapes) are gone
// with that check; a small shapes graph stands in where only a graph is needed.
const SHAPES_TTL = '@prefix sh: <http://www.w3.org/ns/shacl#> . @prefix ex: <http://example.org/> . ex:S a sh:NodeShape ; sh:targetClass ex:Haus ; sh:property [ a sh:PropertyShape ; sh:path ex:hoehe ; sh:maxInclusive 18 ] .';

test('shapesFromTurtle throws a clear error on malformed Turtle', () => {
  assert.throws(() => shapesFromTurtle('this is not turtle @@@ <<<'));
});

test('shapesFromJsonLd throws a clear error on malformed JSON', () => {
  assert.throws(() => shapesFromJsonLd('{not json'), /Ungültiges JSON/);
});

test('shapesFromJsonLd throws a clear error on missing @graph', () => {
  assert.throws(() => shapesFromJsonLd('{}'), /@graph/);
});

test('shapesFromJsonLd parses a non-NodeShape @graph entry generically and extractAuxiliaryInputData reads it back', () => {
  const doc = JSON.stringify({
    '@context': { sh: 'http://www.w3.org/ns/shacl#', ivhb: 'http://example.org/ivhb#' },
    '@graph': [
      {
        '@id': 'ivhb:VollgeschosszahlShape',
        '@type': 'sh:NodeShape',
        'sh:targetClass': 'ivhb:Gebaeude',
        'sh:property': { 'sh:path': 'ivhb:vollgeschossZahl', 'sh:maxInclusive': 3, 'sh:message': '...' },
      },
      {
        '@id': 'ivhb:Eingabedaten',
        '@type': 'ivhb:Eingabedaten',
        'ivhb:adresse': 'Musterstrasse 1, 8000 Zürich',
        'ivhb:grundstuecksflaeche': 2776,
        'ivhb:untergeschossAngerechnet': false,
      },
    ],
  });
  const graph = shapesFromJsonLd(doc);
  const aux = extractAuxiliaryInputData(graph);
  assert.equal(aux.adresse, 'Musterstrasse 1, 8000 Zürich');
  assert.equal(aux.grundstuecksflaeche, 2776);
  assert.equal(aux.untergeschossAngerechnet, false);
});

test('extractAuxiliaryInputData works from Turtle too (the same parsed DatasetCore, no shape-specific handling)', () => {
  const turtle = `@prefix ivhb: <http://example.org/ivhb#>.
ivhb:Eingabedaten a ivhb:Eingabedaten;
    ivhb:adresse "Teststrasse 1";
    ivhb:grundstuecksflaeche 450;
    ivhb:untergeschossAngerechnet true.`;
  const aux = extractAuxiliaryInputData(shapesFromTurtle(turtle));
  assert.equal(aux.adresse, 'Teststrasse 1');
  assert.equal(aux.grundstuecksflaeche, 450);
  assert.equal(aux.untergeschossAngerechnet, true);
});

test('extractAuxiliaryInputData still reads the former name kellergeschossAngerechnet (sent by the Atlas API)', () => {
  const turtle = `@prefix ivhb: <http://example.org/ivhb#>.
ivhb:Eingabedaten a ivhb:Eingabedaten;
    ivhb:adresse "Teststrasse 1";
    ivhb:kellergeschossAngerechnet false.`;
  const aux = extractAuxiliaryInputData(shapesFromTurtle(turtle));
  assert.equal(aux.untergeschossAngerechnet, false);
});

test('extractAuxiliaryInputData returns all-undefined when no Eingabedaten node is present', () => {
  const shapes = shapesFromTurtle(SHAPES_TTL);
  const aux = extractAuxiliaryInputData(shapes);
  assert.deepEqual(aux, {});
});

test('parseShapesAutoDetect picks JSON-LD for JSON input and Turtle for everything else', async () => {
  const shapes = shapesFromTurtle(SHAPES_TTL);
  const jsonld = shapesToJsonLd(shapes);
  const turtle = await shapesToTurtle(shapes);

  assert.equal(parseShapesAutoDetect(jsonld).size, shapes.size);
  assert.equal(parseShapesAutoDetect(turtle).size, shapes.size);
});

test('parseShapesAutoDetect surfaces the JSON-LD-specific error for JSON that just has the wrong shape, instead of a confusing Turtle error', () => {
  assert.throws(() => parseShapesAutoDetect('{"foo": "bar"}'), /@graph/);
});

test('an answer with one closing brace too many (as the Baurechtsbot sometimes ends it) is read; other broken JSON still fails', () => {
  const head = '{"@context":{"sh":"http://www.w3.org/ns/shacl#","ivhb":"http://example.org/ivhb#"},"@graph":[{"@id":"ivhb:VollgeschosszahlShape","@type":"sh:NodeShape","sh:targetClass":"ivhb:Gebaeude","sh:property":{"sh:path":"ivhb:vollgeschossZahl","sh:maxInclusive":3}},{"@id":"ivhb:Eingabedaten","@type":"ivhb:Eingabedaten","ivhb:adresse":"x","ivhb:ohneGrenzwert":"Gesamthöhe: nicht festgelegt; Text mit } und ] im String"';
  const ok = `${head}} ]}`;
  assert.deepEqual(extractAuxiliaryInputData(parseShapesAutoDetect(ok)).ohneGrenzwert, 'Gesamthöhe: nicht festgelegt; Text mit } und ] im String');
  const zuviel = `${head}}}]}`;
  const aux = extractAuxiliaryInputData(parseShapesAutoDetect(zuviel));
  assert.equal(aux.ohneGrenzwert, 'Gesamthöhe: nicht festgelegt; Text mit } und ] im String', 'brackets inside strings are kept');
  assert.equal(repairSurplusClosers(ok), undefined, 'a valid document needs no repair');
  assert.throws(() => parseShapesAutoDetect(`${head}} `), /Ungültiges JSON/, 'a missing bracket is not guessed');
});

test('an ivhb: answer is recognised as a Soll-Graph, the classic baurecht: JSON-LD is not (also with a broken bracket)', () => {
  const soll = '{"@context":{"sh":"http://www.w3.org/ns/shacl#"},"@graph":[{"@id":"ivhb:Eingabedaten","@type":"ivhb:Eingabedaten"}]}';
  assert.equal(looksLikeSollGraph(soll), true);
  assert.equal(looksLikeSollGraph(`${soll}}`), true);
  assert.equal(looksLikeSollGraph('@prefix sh: <http://www.w3.org/ns/shacl#>.\nivhb:X a sh:NodeShape.'), true);
  assert.equal(looksLikeSollGraph('{"@type":"bot:Building","baurecht:adresse":"x","baurecht:zulaessigeVollgeschosse":3}'), false);
  assert.equal(looksLikeSollGraph(''), false);
});

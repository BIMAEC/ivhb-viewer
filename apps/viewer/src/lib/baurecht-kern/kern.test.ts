/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V: reine Teile der Anbindung des Prüfkerns (Kasten und TIN des Terrains, Paket als pruefergebnis-v1). Der Kern selbst
 * wird in pakete/baurecht/test/kette gegen Python verglichen; der Lauf im Browser auf M0 gegen die CLI (Meldung TS.V).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { erlaubteKachel, kastenUm, rasterAlsTin } from './kontext';
import { alsPruefergebnis } from './paket';
import { lesePaket } from '@/lib/pruefergebnis/pruefergebnis';

describe('Terrain', () => {
  it('Kasten um die Umrisse plus 6 m', () => {
    assert.deepEqual(kastenUm(['POLYGON Z ((2690590 1254910 0, 2690600 1254910 0, 2690600 1254920 0, 2690590 1254910 0))', 'POINT (2690610 1254905)']),
      [2690584, 1254899, 2690616, 1254926]);
    assert.throws(() => kastenUm(['POLYGON EMPTY']), /keine Umrisse/);
  });
  it('Rasterpunkte an den Zellmitten, zwei Dreiecke je Zelle', () => {
    const tin = rasterAlsTin(100, 200, 2, 2, [1, 2, 3, 4]);
    assert.equal(tin, 'TIN Z (((100.25 199.75 1, 100.75 199.75 2, 100.75 199.25 4, 100.25 199.75 1)), '
      + '((100.25 199.75 1, 100.75 199.25 4, 100.25 199.25 3, 100.25 199.75 1)))');
    assert.throws(() => rasterAlsTin(0, 0, 1, 3, [1, 2, 3]), /kein Terrain/);
  });
});

describe('erlaubteKachel', () => {
  it('nur https://data.geo.admin.ch', () => {
    assert.equal(erlaubteKachel('https://data.geo.admin.ch/ch.swisstopo.swissalti3d/x/swissalti3d_2019_2688-1256_0.5_2056_5728.tif'), true);
    assert.equal(erlaubteKachel('https://boese.example/swissalti3d_0.5_2056_5728.tif'), false);
    assert.equal(erlaubteKachel('http://data.geo.admin.ch/a_0.5_2056_1.tif'), false);
    assert.equal(erlaubteKachel('https://data.geo.admin.ch.boese.example/a.tif'), false);
    assert.equal(erlaubteKachel('kein url'), false);
  });
});

describe('alsPruefergebnis', () => {
  it('liest sich wie ein Paket des Prüfdienstes, fokus wie pruefergebnis.mjs', () => {
    const mess = '<urn:baukoerper:1:seite:2> <http://www.opengis.net/ont/geosparql#asWKT> "<http://www.opengis.net/def/crs/EPSG/0/2056> LINESTRING (0 0, 1 0)" ;\n'
      + '  <https://w3id.org/ivhb#seiteVon> <urn:ifc:3abc> .';
    const p = alsPruefergebnis({
      kopf: { paket: '@pruefung/baurecht', stand: 'TS.K', messweg: 'ts', messgraph: 'python' },
      urteile: [{ mass: 'grenzAbstand', fokus: '1:seite:2', ist: '4.1', grenze: '3.5', verletzt: false }],
      r3: [{ fokus: '0abc', grund: 'x' }], hinweise: [], zustaende: [{ mass: 'm', fokus: 'urn:za:M:parzelle', zustand: 'nichtGeregelt' }],
      schritte: {}, offen: ['messen'],
    }, mess, { modell: 'M', grundlage: 'zonengraph', quelle: 'Zonendatei' });
    const wieder = lesePaket(JSON.stringify(p));
    assert.deepEqual(wieder.fokus, {
      '1:seite:2': { art: 'seite', baukoerper: '1', nr: 2, gebaeude: '3abc', crs: 'EPSG:2056', wkt: 'LINESTRING (0 0, 1 0)' },
      '0abc': { art: 'element', guid: '0abc' },
      'urn:za:M:parzelle': { art: 'parzelle' },
    });
    assert.equal(wieder.kopf.grundlage, 'zonengraph');
  });
});

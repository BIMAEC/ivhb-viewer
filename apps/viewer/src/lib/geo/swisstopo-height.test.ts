/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.H3: Terrainhöhen des Viewers aus swissALTI3D 0.5 m (Code des Prüfkerns). Ohne Netz: nur Schweiz, kein REST-Höhendienst, kein
 * globales Modell. Mit Netz (sonst übersprungen): an 10 Punkten in Richterswil ist die Höhe des Viewers gleich der Höhe im TIN, das
 * die Prüfung misst (kern.terrainStac), ± 1 mm.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import proj4 from 'proj4';
import * as kern from '@pruefung/baurecht';
import { isInSwitzerlandLv95, queryHeightsLv95, SWISSTOPO_SOURCE_LABEL } from './swisstopo-height.js';
import { hoehenLv95, leereTerrainMeldungen, nimmTerrainMeldungen, TERRAIN_NUR_SCHWEIZ, terrainRasterLv95 } from './swissalti3d.js';

test('TS.H4: the messages reach the hints of the check, not only the console (outside CH; terrain not in LN02)', async () => {
  const real = globalThis.fetch;
  const warn = console.warn;
  console.warn = () => {};
  const tif = 'https://data.geo.admin.ch/ch.swisstopo.swissalti3d/swissalti3d_2026_2695-1229/swissalti3d_2026_2695-1229_0.5_2056_5729.tif';
  globalThis.fetch = (async (u: string | URL | Request) => String(u).includes('/api/stac/')
    ? new Response(JSON.stringify({ features: [{ id: 'swissalti3d_2026_2695-1229', properties: { datetime: '2026-01-01T00:00:00Z' }, assets: { t: { href: tif } } }], links: [] }))
    : new Response('', { status: 404 })) as typeof fetch;
  try {
    leereTerrainMeldungen();
    assert.deepEqual(await hoehenLv95([{ e: 100, n: 100 }]), [null]);
    assert.deepEqual(nimmTerrainMeldungen(), [TERRAIN_NUR_SCHWEIZ]);
    assert.deepEqual(nimmTerrainMeldungen(), []);   // genommen = geleert
    await assert.rejects(terrainRasterLv95([2695100, 1229100, 2695110, 1229110]));   // Kachel 404: kein Raster, der Hinweis bleibt
    assert.deepEqual(nimmTerrainMeldungen(), ['Terrain nicht in LN02 (swissalti3d_2026_2695-1229_0.5_2056_5729.tif), Höhen 8–13 cm unsicher']);
  } finally {
    globalThis.fetch = real;
    console.warn = warn;
  }
});

test('outside Switzerland: null and the message, no request at all', async () => {
  const real = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (u: string | URL | Request) => { urls.push(String(u)); return new Response('{}'); }) as typeof fetch;
  try {
    assert.deepEqual(await queryHeightsLv95([{ e: 100, n: 100 }]), [null]);
    assert.equal(urls.length, 0);
    await assert.rejects(terrainRasterLv95([100, 100, 200, 200]), new RegExp(TERRAIN_NUR_SCHWEIZ));
    assert.equal(isInSwitzerlandLv95({ e: 100, n: 100 }), false);
    assert.equal(isInSwitzerlandLv95({ e: 2694550, n: 1240111 }), true);
  } finally {
    globalThis.fetch = real;
  }
});

test('in Switzerland the heights come from the STAC of swissALTI3D, never from the REST height service or Open-Meteo', async () => {
  const real = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (u: string | URL | Request) => { urls.push(String(u)); return new Response('{"features":[]}'); }) as typeof fetch;
  try {
    assert.deepEqual(await queryHeightsLv95([{ e: 2695068, n: 1229333 }]), [null]);   // keine Kachel in der (leeren) Antwort
    assert.ok(urls.length >= 1 && urls.every((u) => u.startsWith('https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items?')), urls.join(' '));
    assert.equal(SWISSTOPO_SOURCE_LABEL, 'swissALTI3D 0.5 m (STAC, neueste Ausgabe)');
  } finally {
    globalThis.fetch = real;
  }
});

test('Richterswil M0: 10 points, viewer height = height in the TIN of the check (kern.terrainStac) ± 1 mm', async (t) => {
  const umriss = 'POLYGON ((2695058 1229333, 2695076 1229333, 2695076 1229346, 2695058 1229346, 2695058 1229333))';
  let tin: string;
  try {
    tin = await kern.terrainStac([umriss], { nachWgs84: (e, n) => proj4(kern.LV95_PROJ4, 'WGS84', [e, n]), geotiff: (await import('geotiff')) as never });
  } catch (err) {
    t.skip(`kein Netz zu data.geo.admin.ch (${String(err).slice(0, 80)})`);
    return;
  }
  const dreiecke = [...tin.matchAll(/\(\(([^()]+)\)\)/g)].map((m) => m[1].split(', ').slice(0, 3).map((p) => p.split(' ').map(Number)));
  const imTin = (x: number, y: number) => {
    for (const [[x1, y1, z1], [x2, y2, z2], [x3, y3, z3]] of dreiecke) {
      const d = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3);
      const l1 = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / d, l2 = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / d, l3 = 1 - l1 - l2;
      if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) return l1 * z1 + l2 * z2 + l3 * z3;
    }
    return undefined;
  };
  const punkte = Array.from({ length: 10 }, (_, k) => ({ e: 2695056.13 + 2.37 * k, n: 1229331.71 + 1.53 * k + (k % 3) * 0.41 }));
  const viewer = await hoehenLv95(punkte);
  for (let k = 0; k < punkte.length; k++) {
    const p = punkte[k], soll = imTin(p.e, p.n), ist = viewer[k];
    assert.ok(soll !== undefined && ist !== null, `Punkt ${k}`);
    assert.ok(Math.abs(ist! - soll!) <= 0.001, `Punkt ${k} (${p.e} ${p.n}): Viewer ${ist} gegen Prüfung ${soll}`);
  }
});

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchParcelByEgrid, parcelFromFindResults, parseEgrid } from './egrid-fetch.js';

const quadrat = {
  properties: { ak: 'ZH', number: '2575', egris_egrid: 'CH771077879906' },
  geometry: { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 20], [0, 20], [0, 0]]] },
};

test('an EGRID is recognised in a text field, also written with spaces or dashes; an address is not', () => {
  assert.equal(parseEgrid('CH771077879906'), 'CH771077879906');
  assert.equal(parseEgrid(' ch 7710 7787 9906 '), 'CH771077879906');
  assert.equal(parseEgrid('CH-771077879906'), 'CH771077879906');
  assert.equal(parseEgrid('Im Boden 3, 8353 Elgg'), null);
  assert.equal(parseEgrid('CH77107787990'), null, 'too short');
  assert.equal(parseEgrid('CH7710778799061'), null, 'too long');
  assert.equal(parseEgrid(''), null);
});

test('number, canton, outline and a point on the parcel come from the find result', () => {
  const p = parcelFromFindResults('CH771077879906', [quadrat]);
  assert.ok(p);
  assert.equal(p.nummer, '2575');
  assert.equal(p.kanton, 'ZH');
  assert.ok(Math.abs(p.punkt.e - 5) < 1e-6 && Math.abs(p.punkt.n - 10) < 1e-6, 'centroid of the 10 x 20 rectangle');
});

test('the largest polygon of a MultiPolygon is the parcel; a result for another EGRID or without outline is ignored', () => {
  const multi = {
    properties: { number: '7', egris_egrid: 'CH000000000001' },
    geometry: {
      type: 'MultiPolygon',
      coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]], [[[100, 100], [140, 100], [140, 140], [100, 140], [100, 100]]]],
    },
  };
  const p = parcelFromFindResults('CH000000000001', [multi]);
  assert.ok(p && Math.abs(p.punkt.e - 120) < 1e-6);
  assert.equal(parcelFromFindResults('CH000000000002', [multi]), null);
  assert.equal(parcelFromFindResults('CH000000000001', [{ properties: { egris_egrid: 'CH000000000001' } }]), null);
});

test('the lookup asks the cadastre for the EGRID and returns the parcel', async () => {
  let url = '';
  const fetchImpl = (async (u: string) => {
    url = String(u);
    return { ok: true, json: async () => ({ results: [quadrat] }) };
  }) as unknown as typeof fetch;
  const p = await fetchParcelByEgrid('CH771077879906', { fetchImpl });
  assert.equal(p.nummer, '2575');
  assert.match(url, /searchField=egris_egrid/);
  assert.match(url, /searchText=CH771077879906/);
});

test('an unknown EGRID or a failing service gives a German message that names the EGRID', async () => {
  const leer = (async () => ({ ok: true, json: async () => ({ results: [] }) })) as unknown as typeof fetch;
  await assert.rejects(fetchParcelByEgrid('CH771077879906', { fetchImpl: leer }), /EGRID CH771077879906 konnte nicht aufgelöst werden: keine Parzelle/);
  const kaputt = (async () => ({ ok: false, status: 500 })) as unknown as typeof fetch;
  await assert.rejects(fetchParcelByEgrid('CH771077879906', { fetchImpl: kaputt }), /HTTP 500/);
});

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAddressNearPoint, pickAnchorAddress, type GwrFeature } from './address-fetch.js';

const POINT = { e: 2707352.8, n: 1261341.4 };

function gwr(over: Record<string, unknown>): GwrFeature {
  return {
    properties: {
      egid: '1',
      strname_deinr: 'Im Boden 3',
      dplz4: '8353',
      dplzname: 'Elgg',
      ggdename: 'Elgg',
      egrid: 'CH478277927021',
      gkode: 2707347.1,
      gkodn: 1261342.4,
      gstat: 1004,
      gbez: '',
      ...over,
    },
  };
}

test('picks the nearest addressed building and formats "Strasse Nr, PLZ Ort"', () => {
  const picked = pickAnchorAddress(
    [
      gwr({ egid: '2', strname_deinr: 'Im Boden 1', gkode: 2707326.7, gkodn: 1261320.8 }),
      gwr({ egid: '3' }),
    ],
    POINT,
  );
  assert.equal(picked?.address, 'Im Boden 3, 8353 Elgg');
  assert.equal(picked?.egid, '3');
  assert.ok((picked?.distanceM ?? 99) < 10);
  assert.deepEqual(picked?.alternatives, ['Im Boden 1, 8353 Elgg']);
});

test('prefers buildings on the target parcel over nearer ones on a neighbour parcel', () => {
  const picked = pickAnchorAddress(
    [
      gwr({ egid: '9', strname_deinr: 'Florastrasse 3a', egrid: 'CH348270779293', gkode: 2707353, gkodn: 1261342 }),
      gwr({ egid: '3', egrid: 'CH478277927021', gkode: 2707340, gkodn: 1261335 }),
    ],
    POINT,
    { targetEgrid: 'CH478277927021' },
  );
  assert.equal(picked?.address, 'Im Boden 3, 8353 Elgg');
});

test('skips underground buildings, demolished buildings and entries without an address', () => {
  const picked = pickAnchorAddress(
    [
      gwr({ egid: '4', strname_deinr: 'Im Boden 1.1', gbez: 'Unterirdisches Gebäude', gkode: 2707352.7, gkodn: 1261341.5 }),
      gwr({ egid: '5', strname_deinr: 'Alte Gasse 2', gstat: 1007, gkode: 2707352.6, gkodn: 1261341.4 }),
      gwr({ egid: '6', strname_deinr: null, gkode: 2707352.5, gkodn: 1261341.4 }),
      gwr({ egid: '3' }),
    ],
    POINT,
  );
  assert.equal(picked?.address, 'Im Boden 3, 8353 Elgg');
});

test('falls back to the municipality name and the PLZ6 column when locality columns are missing', () => {
  const picked = pickAnchorAddress(
    [gwr({ dplz4: undefined, dplzname: undefined, plz_plz6: '8353/835300' })],
    POINT,
  );
  assert.equal(picked?.address, 'Im Boden 3, 8353 Elgg');
});

test('returns null when nothing usable is nearby', () => {
  assert.equal(pickAnchorAddress([], POINT), null);
  assert.equal(pickAnchorAddress([gwr({ strname_deinr: null })], POINT), null);
});

test('fetchAddressNearPoint widens the search once and reports a clear error when still empty', async () => {
  const calls: string[] = [];
  const fetchImpl = (async (url: string) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ results: [] }), { status: 200 });
  }) as unknown as typeof fetch;
  await assert.rejects(() => fetchAddressNearPoint(POINT, { fetchImpl }), /keine Gebäudeadresse/);
  assert.equal(calls.length, 2);
});

test('fetchAddressNearPoint maps HTTP failures to a German "nicht erreichbar" error', async () => {
  const fetchImpl = (async () => new Response('x', { status: 500 })) as unknown as typeof fetch;
  await assert.rejects(() => fetchAddressNearPoint(POINT, { fetchImpl }), /nicht erreichbar/);
});

test('fetchAddressNearPoint returns the picked address on a hit', async () => {
  const fetchImpl = (async () =>
    new Response(JSON.stringify({ results: [gwr({ egid: '3' })] }), { status: 200 })) as unknown as typeof fetch;
  const res = await fetchAddressNearPoint(POINT, { fetchImpl });
  assert.equal(res.address, 'Im Boden 3, 8353 Elgg');
});

test('reports the political municipality separately from the Postort (Ebmatingen belongs to Maur)', () => {
  const picked = pickAnchorAddress([gwr({ dplzname: 'Ebmatingen', dplz4: '8123', ggdename: 'Maur' })], POINT);
  assert.equal(picked?.address, 'Im Boden 3, 8123 Ebmatingen');
  assert.equal(picked?.gemeinde, 'Maur');
});

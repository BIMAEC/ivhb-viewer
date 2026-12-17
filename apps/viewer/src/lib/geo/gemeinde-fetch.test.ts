/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchGemeindeAt, pickGemeinde } from './gemeinde-fetch.js';

const buchs = { attributes: { gemname: 'Buchs (ZH)', gde_nr: 83, kanton: 'ZH', jahr: 1850, is_current_jahr: false } };

test('the municipality, its BFS number and canton are read from the identify result', () => {
  assert.deepEqual(pickGemeinde([buchs]), { name: 'Buchs (ZH)', bfs: 83, kanton: 'ZH' });
});

test('of several (historic) entries the current one wins, else the newest year', () => {
  const alt = { attributes: { gemname: 'Alt', jahr: 1850, is_current_jahr: false } };
  const neu = { attributes: { gemname: 'Neu', jahr: 2024, is_current_jahr: true } };
  assert.equal(pickGemeinde([alt, neu])?.name, 'Neu');
  const a = { attributes: { gemname: 'A', jahr: 1900 } };
  const b = { attributes: { gemname: 'B', jahr: 2020 } };
  assert.equal(pickGemeinde([a, b])?.name, 'B');
});

test('no result or no name gives null, never a made-up municipality', () => {
  assert.equal(pickGemeinde([]), null);
  assert.equal(pickGemeinde([{ attributes: { gemname: '  ' } }, {}]), null);
});

test('the lookup asks the boundaries layer at the point and returns the municipality', async () => {
  let url = '';
  const fetchImpl = (async (u: string) => {
    url = String(u);
    return { ok: true, json: async () => ({ results: [buchs] }) };
  }) as unknown as typeof fetch;
  const g = await fetchGemeindeAt({ e: 2675695, n: 1256408 }, { fetchImpl });
  assert.equal(g.name, 'Buchs (ZH)');
  assert.match(url, /swissboundaries3d-gemeinde-flaeche/);
  assert.match(url, /geometry=2675695%2C1256408/);
});

test('a failing service gives a German message', async () => {
  const fetchImpl = (async () => ({ ok: false, status: 503 })) as unknown as typeof fetch;
  await assert.rejects(fetchGemeindeAt({ e: 1, n: 2 }, { fetchImpl }), /Gemeinde konnte nicht ermittelt werden: HTTP 503/);
  const leer = (async () => ({ ok: true, json: async () => ({ results: [] }) })) as unknown as typeof fetch;
  await assert.rejects(fetchGemeindeAt({ e: 1, n: 2 }, { fetchImpl: leer }), /keine Gemeinde/);
});

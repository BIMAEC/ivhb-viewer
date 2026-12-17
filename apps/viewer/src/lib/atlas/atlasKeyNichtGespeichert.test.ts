/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// SF.1: der Atlas-Schlüssel wird nie im Browser gespeichert; ein alter Eintrag wird gelöscht. Kein Atlas-Aufruf (gefälschtes fetch).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ivhbApi from './ivhbApi';

const ALT = 'ifc-lite.atlasIvhbApiKey';

function falscherSpeicher(anfang: Record<string, string> = {}) {
  const daten = new Map(Object.entries(anfang));
  const geschrieben: string[] = [];
  return {
    daten, geschrieben,
    getItem: (k: string) => daten.get(k) ?? null,
    setItem: (k: string, v: string) => { geschrieben.push(k); daten.set(k, v); },
    removeItem: (k: string) => { daten.delete(k); },
  };
}

test('a key saved by an earlier version is deleted on load', () => {
  const s = falscherSpeicher({ [ALT]: 'alter-klartext-schluessel', anderes: 'bleibt' });
  ivhbApi.atlasApiKeyAltlastLoeschen(s);
  assert.equal(s.daten.has(ALT), false);
  assert.equal(s.daten.get('anderes'), 'bleibt');
});

test('no storage available: deleting does not throw', () => {
  assert.doesNotThrow(() => ivhbApi.atlasApiKeyAltlastLoeschen({ removeItem: () => { throw new Error('gesperrt'); } }));
});

test('a call with a key writes nothing into localStorage; the module has no way to save or load a key', async () => {
  const s = falscherSpeicher();
  (globalThis as unknown as { localStorage: unknown }).localStorage = s;
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    assert.equal((init.headers as Record<string, string>)['x-api-key'], 'nur-im-speicher');
    return new Response('nicht gueltig', { status: 400, headers: { 'content-type': 'text/plain' } });
  }) as unknown as typeof fetch;
  await ivhbApi.fetchAtlasSollGraph('Im Boden 3, 8353 Elgg', { apiKey: 'nur-im-speicher', fetchImpl }).catch(() => undefined);
  assert.deepEqual(s.geschrieben, []);
  assert.equal('saveAtlasApiKey' in ivhbApi, false);
  assert.equal('loadAtlasApiKey' in ivhbApi, false);
  delete (globalThis as unknown as { localStorage?: unknown }).localStorage;
});

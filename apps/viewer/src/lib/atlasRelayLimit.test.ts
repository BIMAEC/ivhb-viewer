/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// RL.1: Begrenzung des Atlas-Relays (Aufrufe pro gleitender Minute). Mit gefälschtem fetch und Uhr, kein echter Atlas-Aufruf.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAtlasIvhbRelayHandler, loadAtlasIvhbRelayConfig } from '../../../../server/sources/atlas-ivhb-relay';

const EGRID = 'CH827786708210';
const post = (body: unknown = { egrid: EGRID }) =>
  new Request('http://localhost:3100/api/atlas-ivhb', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': 'test-schluessel' },
    body: JSON.stringify(body),
  });

function aufbau(max: number | undefined) {
  let zeit = 1_000_000;
  let aufrufe = 0;
  const handler = createAtlasIvhbRelayHandler(
    { upstreamUrl: 'https://atlas.invalid/ivhb', allowedOrigins: [], timeoutMs: 1000, maxCallsPerMinute: max },
    { fetchImpl: (async () => { aufrufe++; return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }); }) as typeof fetch, now: () => zeit },
  );
  return { handler, weiter: (ms: number) => { zeit += ms; }, aufrufe: () => aufrufe };
}

test('the ninth call within a minute gets 429 with Retry-After and does not reach Atlas', async () => {
  const t = aufbau(8);
  for (let i = 0; i < 8; i++) assert.equal((await t.handler(post())).status, 200);
  const r = await t.handler(post());
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '60');
  assert.equal(t.aufrufe(), 8);
});

test('the window slides: after a minute calls pass again, Retry-After counts down', async () => {
  const t = aufbau(2);
  await t.handler(post());
  t.weiter(20_000);
  await t.handler(post());
  t.weiter(10_000);
  const r = await t.handler(post());
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '30'); // the first call leaves the window after 60 s, 30 s are gone
  t.weiter(30_000);
  assert.equal((await t.handler(post())).status, 200);
  assert.equal(t.aufrufe(), 3);
});

test('invalid requests do not use a slot; GET stays 405', async () => {
  const t = aufbau(1);
  assert.equal((await t.handler(post({}))).status, 400);
  assert.equal((await t.handler(new Request('http://localhost:3100/api/atlas-ivhb'))).status, 405);
  assert.equal((await t.handler(post())).status, 200);
  assert.equal((await t.handler(post())).status, 429);
});

test('0 switches the limit off; the default is 8', async () => {
  const aus = aufbau(0);
  for (let i = 0; i < 30; i++) assert.equal((await aus.handler(post())).status, 200);
  const standard = aufbau(undefined);
  for (let i = 0; i < 8; i++) await standard.handler(post());
  assert.equal((await standard.handler(post())).status, 429);
});

test('configuration: ATLAS_IVHB_MAX_CALLS_PER_MINUTE', () => {
  assert.equal(loadAtlasIvhbRelayConfig({}).maxCallsPerMinute, 8);
  assert.equal(loadAtlasIvhbRelayConfig({ ATLAS_IVHB_MAX_CALLS_PER_MINUTE: '5' }).maxCallsPerMinute, 5);
  assert.equal(loadAtlasIvhbRelayConfig({ ATLAS_IVHB_MAX_CALLS_PER_MINUTE: '0' }).maxCallsPerMinute, 0);
  assert.equal(loadAtlasIvhbRelayConfig({ ATLAS_IVHB_MAX_CALLS_PER_MINUTE: 'x' }).maxCallsPerMinute, 8);
});

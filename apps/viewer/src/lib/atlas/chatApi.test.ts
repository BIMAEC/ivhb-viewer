/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { fehlerText, leseSse, metaZeile } from './chatApi';
import { pkceChallenge } from './auth';

function strom(teile: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({ start(c) { for (const t of teile) c.enqueue(enc.encode(t)); c.close(); } });
}

test('leseSse: Heartbeat übersprungen, Frames über Blockgrenzen', async () => {
  const got: [string, unknown][] = [];
  await leseSse(strom([': heartbeat\n\nevent: token\ndata: {"content":"A', 'b"}\n\nevent: done\r\ndata: {"answer":"x"}\r\n\r\n']), (e, d) => got.push([e, d]));
  assert.deepEqual(got, [['token', { content: 'Ab' }], ['done', { answer: 'x' }]]);
});

test('pkceChallenge: RFC 7636 Beispiel', async () => {
  assert.equal(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('Fehlertexte und Metazeile', () => {
  assert.match(fehlerText(429), /warten/);
  assert.equal(metaZeile({ synthesizer_llm: 'gpt-5.5', knowledge_base_version: '2026-12-13' }), 'Modell gpt-5.5 · Wissensbasis 2026-12-13');
});

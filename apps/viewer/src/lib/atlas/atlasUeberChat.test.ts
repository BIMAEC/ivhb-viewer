/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { extrahiereJson, fetchAtlasUeberChat } from './atlasUeberChat';
import { AtlasIvhbError } from './ivhbApi';

test('extrahiereJson: ganze Antwort, ```json-Block, erstes {…} im Fliesstext', () => {
  assert.equal(extrahiereJson('{"a":1}'), '{"a":1}');
  assert.equal(extrahiereJson('```json\n{"a":1}\n```'), '{"a":1}');
  assert.equal(extrahiereJson('Hier das Ergebnis:\n```json\n{"a":[1,2]}\n```\nDanke.'), '{"a":[1,2]}');
  assert.equal(extrahiereJson('Antwort: {"a":"}{","b":2} Ende'), '{"a":"}{","b":2}');
  assert.equal(extrahiereJson('Liste [1,2,3] fertig'), '[1,2,3]');
});

test('extrahiereJson: abgeschnitten oder kein JSON → null', () => {
  assert.equal(extrahiereJson('{"a":[1,2'), null);
  assert.equal(extrahiereJson('Nur Text, nichts Strukturiertes.'), null);
});

test('fetchAtlasUeberChat ohne Anmeldung: Hinweis, kein Aufruf', async () => {
  await assert.rejects(
    () => fetchAtlasUeberChat('', { egrid: 'CH827786708210', prompt: 'Frage' }),
    (e: unknown) => e instanceof AtlasIvhbError && e.kind === 'unauthorized' && /Mit Atlas anmelden/.test(e.message),
  );
});

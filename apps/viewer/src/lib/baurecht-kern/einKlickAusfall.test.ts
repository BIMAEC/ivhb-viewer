/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// API.1: Parzelle und Zone ohne Antwort einmal wiederholt, dann ein Fehler mit Dienst (nicht still «keine Zone»)
import test from 'node:test';
import assert from 'node:assert/strict';
import { einmalWiederholt } from './einKlick';

test('einmalWiederholt: ein Fehler, dann Antwort -> Antwort; zwei Fehler -> Fehler; nicht wiederholbar -> sofort', async () => {
  let n = 0;
  assert.equal(await einmalWiederholt(async () => { if (n++ === 0) throw new Error('timeout'); return 'ok'; }, () => true), 'ok');
  assert.equal(n, 2);
  n = 0;
  await assert.rejects(einmalWiederholt(async () => { n++; throw new Error('timeout'); }, () => true), /timeout/);
  assert.equal(n, 2);
  n = 0;
  await assert.rejects(einmalWiederholt(async () => { n++; throw new Error('keine Parzelle'); }, () => false), /keine Parzelle/);
  assert.equal(n, 1);
});

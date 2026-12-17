/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textTeile } from './elementLinks';

const links = (t: ReturnType<typeof textTeile>) => t.filter((x) => x.id).map((x) => `${x.id}:${x.text}`);

test('Namen im Text werden Links, der längere zuerst', () => {
  const t = textTeile('An 2 Räumen: Zimmer 2, Zimmer.', [{ id: 'a', name: 'Zimmer' }, { id: 'b', name: 'Zimmer 2' }]);
  assert.deepEqual(links(t), ['b:Zimmer 2', 'a:Zimmer']);
  assert.equal(t.map((x) => x.text).join(''), 'An 2 Räumen: Zimmer 2, Zimmer.');
});

test('ohne Namen: das Geschoss dazu; kommt es im Text nicht vor, hängt der Link hinten', () => {
  assert.deepEqual(links(textTeile('Raum ohne Namen hat keinen Zugang.', [{ id: 'a', name: '' }], () => 'EG')), ['a:ohne Namen (EG)']);
  assert.deepEqual(links(textTeile('Kein Zugang.', [{ id: 'a', name: '' }])), ['a:Raum ohne Namen']);
});

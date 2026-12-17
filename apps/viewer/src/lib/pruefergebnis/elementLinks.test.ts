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
  assert.deepEqual(links(textTeile('Raum ohne Namen hat keinen Zugang.', [{ id: 'a', name: '' }], () => 'EG')), ['a:ohne Namen im Geschoss «EG»']);
  assert.deepEqual(links(textTeile('Kein Zugang.', [{ id: 'a', name: '' }])), ['a:Raum ohne Namen']);
});

test('RN.1: Name aus dem Modell statt «ohne Namen», mit Geschoss', () => {
  const t = textTeile('Raum ohne Namen hat keinen Zugang (keine Tür).', [{ id: 'a', name: '' }], () => 'Attika', (id) => (id === 'a' ? 'Attika Wohnen' : undefined));
  assert.equal(t.map((x) => x.text).join(''), 'Raum «Attika Wohnen» im Geschoss «Attika» hat keinen Zugang (keine Tür).');
  assert.deepEqual(links(t), ['a:«Attika Wohnen» im Geschoss «Attika»']);
  // ohne Geschoss nur der Name; ohne Namen im Modell wie bisher
  assert.deepEqual(links(textTeile('Raum ohne Namen.', [{ id: 'a', name: '' }], undefined, () => 'Bad')), ['a:«Bad»']);
  assert.deepEqual(links(textTeile('Raum ohne Namen.', [{ id: 'a', name: '' }], () => 'EG', () => undefined)), ['a:ohne Namen im Geschoss «EG»']);
});

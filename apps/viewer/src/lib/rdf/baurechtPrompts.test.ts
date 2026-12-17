/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// ONT.2 (6.12.2026): the tests of the removed prompt builders are gone with them; what remains of baurechtPrompts.ts is
// tested here and through promptVorlagen.test.ts (parcelLine in the templates).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parzellenBezeichnung } from './baurechtPrompts.js';

test('without parcel information there is no parcel name; with coordinates only, the parcel is named by them', () => {
  assert.equal(parzellenBezeichnung(undefined), '');
  assert.equal(parzellenBezeichnung({}), '');
  assert.match(parzellenBezeichnung({ lv95: { e: 2600000.4, n: 1200000.6 } }), /Parzelle bei LV95 E 2600000 \/ N 1200001/);
});

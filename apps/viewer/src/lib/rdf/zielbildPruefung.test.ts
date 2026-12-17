/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// The Regeldatei of a zone for the Prüfkern. ALT.1/D42: the tests of the viewer's own Zielbild check are gone with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zielbildZonendatei } from './zielbildPruefung.js';
import { ontologieAusDateien } from './ontologieAusDateien.testhilfe';

await ontologieAusDateien();

test('Zielbild: a zone without Regeldatei is not found', () => {
  assert.equal(zielbildZonendatei('Zürich', 'W3'), undefined);
  assert.ok(zielbildZonendatei('Bassersdorf', 'W2L 1.5'));
});

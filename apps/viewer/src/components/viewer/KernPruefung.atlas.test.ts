/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anmeldenUndPruefen, useEinKlick } from './KernPruefung';

test('ATL.5: ohne Anmeldewunsch wird nichts geöffnet; scheitert die Anmeldung, steht der Grund da und der Knopf bleibt', async () => {
  let aufrufe = 0;
  await anmeldenUndPruefen(async () => { aufrufe++; });
  assert.equal(aufrufe, 0);
  useEinKlick.getState().setze({ fehler: 'x', anmelden: { wahl: 'auto' } });
  await anmeldenUndPruefen(async () => { aufrufe++; throw new Error('Anmeldung fehlgeschlagen.'); });
  assert.equal(aufrufe, 1);
  assert.equal(useEinKlick.getState().fehler, 'Anmeldung fehlgeschlagen.');
  assert.deepEqual(useEinKlick.getState().anmelden, { wahl: 'auto' });
  assert.equal(useEinKlick.getState().laeuft, undefined);
});

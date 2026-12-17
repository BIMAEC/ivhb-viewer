/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** TS.V4: modul() gibt module.exports zurück und scheitert laut, wenn der Default-Export fehlt oder kein Objekt ist. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { modul } from './comunicaModul';

describe('modul (Comunica-Instanz für die Angleichungen)', () => {
  it('Objekt oder Funktion als default: genau dieses', () => {
    const exp = { A: 1 }, fn = () => 0;
    assert.equal(modul({ default: exp }, 'x'), exp);
    assert.equal(modul({ default: fn }, 'x'), fn);
  });
  it('default fehlt, ist null oder ein Primitiv: Fehler mit dem Namen', () => {
    assert.throws(() => modul({ A: 1 }, 'paket-a'), /paket-a ohne module\.exports/);
    assert.throws(() => modul({ default: null }, 'paket-b'), /paket-b/);
    assert.throws(() => modul({ default: 3 }, 'paket-c'), /paket-c/);
  });
});

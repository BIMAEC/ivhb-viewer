/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { egridAusUrl, ganzGeladen } from './baurechtAutostart';

describe('egridAusUrl (TS.V10)', () => {
  it('nimmt nur CH und zwölf Ziffern', () => {
    assert.equal(egridAusUrl('CH123456789012'), 'CH123456789012');
    assert.equal(egridAusUrl(' CH123456789012 '), 'CH123456789012');
    for (const e of [null, '', 'CH12345678901', 'CH1234567890123', 'ch123456789012', 'CH12345678901x', 'CH123456789012<script>', 'Bahnhofstrasse 1']) {
      assert.equal(egridAusUrl(e), '', String(e));
    }
  });
});

describe('ganzGeladen (ALT.1/D42: Autostart erst mit Geometrie)', () => {
  const m = (daten: boolean, netze: number) => ({ ifcDataStore: daten ? {} : null, geometryResult: netze ? { meshes: new Array(netze) } : null });
  const map = (...x: ReturnType<typeof m>[]) => new Map(x.map((v, i) => [String(i), v])) as never;
  it('erst wenn Daten und Netze da sind und nichts mehr lädt', () => {
    assert.equal(ganzGeladen(map(), false), false);
    assert.equal(ganzGeladen(map(m(true, 0)), false), false);
    assert.equal(ganzGeladen(map(m(true, 3)), true), false);
    assert.equal(ganzGeladen(map(m(false, 3)), false), false);
    assert.equal(ganzGeladen(map(m(false, 0), m(true, 3)), false), true);
  });
});

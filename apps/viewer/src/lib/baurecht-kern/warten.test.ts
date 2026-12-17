/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// API.1 Nachtrag: offene Quellen während eines Laufs («warte auf …») und das Band nach 90 s
import test from 'node:test';
import assert from 'node:assert/strict';
import { beobachte, LAUF_LANG_MS, useWarten, warteText } from './warten';

test('beobachte: offen während der Anfrage, danach weg (auch bei Fehler)', async () => {
  let fertig!: () => void;
  const p = beobachte('Baulinien', 'maps.zh.ch', () => new Promise<void>((r) => { fertig = r; }), () => 1000);
  assert.deepEqual(useWarten.getState().offen.map((o) => [o.name, o.dienst, o.seit]), [['Baulinien', 'maps.zh.ch', 1000]]);
  assert.deepEqual(warteText(useWarten.getState().offen, 13_400), ['maps.zh.ch (Baulinien) … 12 s']);
  fertig(); await p;
  assert.deepEqual(useWarten.getState().offen, []);
  await assert.rejects(beobachte('Terrain swissALTI3D', 'data.geo.admin.ch', async () => { throw new Error('TimeoutError'); }));
  assert.deepEqual(useWarten.getState().offen, []);
});

test('warteText: gleiche Quelle einmal (die älteste), älteste zuerst; Band ab 90 s', () => {
  const offen = [{ id: 1, name: 'Baulinien', dienst: 'maps.zh.ch', seit: 5000 }, { id: 2, name: 'Baulinien', dienst: 'maps.zh.ch', seit: 2000 },
    { id: 3, name: 'Terrain swissALTI3D', dienst: 'data.geo.admin.ch', seit: 1000 }];
  assert.deepEqual(warteText(offen, 21_000), ['data.geo.admin.ch (Terrain swissALTI3D) … 20 s', 'maps.zh.ch (Baulinien) … 19 s']);
  assert.equal(LAUF_LANG_MS, 90_000);
});

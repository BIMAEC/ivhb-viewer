/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { azGeschosseAusPruefpaket, azStatusVonRaum, NICHT_IM_PRUEFPAKET } from './azRaeume';

const geschosse = [
  { guid: 'U', name: 'UG', art: 'Untergeschoss' },
  { guid: 'E', name: 'EG', art: 'Vollgeschoss' },
  { guid: 'D', name: 'DG', art: 'Dachgeschoss' },
];

describe('azStatusVonRaum (D60: nur Angaben des Prüfpakets)', () => {
  const eg = { guid: 'E', name: 'EG', art: 'Vollgeschoss', status: 'voll' as const, grund: '' };
  it('anrechenbar: wie das Geschoss; nicht anrechenbar: zählt nicht; unbekannt oder ohne Geschoss: nicht im Prüfpaket', () => {
    assert.equal(azStatusVonRaum({ anrechenbar: true }, eg), 'voll');
    assert.equal(azStatusVonRaum({ anrechenbar: false }, eg), 'nicht');
    assert.equal(azStatusVonRaum({ anrechenbar: undefined }, eg), 'fehlt');
    assert.equal(azStatusVonRaum({ anrechenbar: true }, undefined), 'fehlt');
  });
});

describe('azGeschosseAusPruefpaket (TS.V10: die Werte des Kerns, keine eigene Rechnung)', () => {
  it('übernimmt Fläche, angerechneten Teil und Geschossart aus dem Prüfpaket', () => {
    const kern = {
      geschosse: [
        { guid: 'U', art: 'Untergeschoss', flaecheM2: 74.5, angerechnetM2: 0 },
        { guid: 'E', art: 'Vollgeschoss', flaecheM2: 90, angerechnetM2: 90 },
        { guid: 'D', art: 'Dachgeschoss', flaecheM2: 120, angerechnetM2: 20 },
        { guid: 'A', name: 'Attika', art: 'Attikageschoss', flaecheM2: 0, angerechnetM2: 0 },
      ],
    };
    const g = azGeschosseAusPruefpaket(geschosse, kern);
    assert.deepEqual(g.map((x) => [x.name, x.art, x.status, x.flaecheM2, x.zaehltM2]), [
      ['UG', 'Untergeschoss', 'nicht', 74.5, 0],
      ['EG', 'Vollgeschoss', 'voll', 90, 90],
      ['DG', 'Dachgeschoss', 'teilweise', 120, 20],
      ['Attika', 'Attikageschoss', 'nicht', 0, 0],
    ]);
    assert.match(g[2].grund, /nur 20,0 m² von 120,0 m².*Prüfpaket/);
  });

  it('die Geschossart des Kerns gilt, nicht die der Anzeige', () => {
    const g = azGeschosseAusPruefpaket([{ guid: 'U', name: 'UG', art: 'Untergeschoss' }], { geschosse: [{ guid: 'U', art: 'Vollgeschoss', flaecheM2: 50, angerechnetM2: 50 }] });
    assert.equal(g[0].art, 'Vollgeschoss');
    assert.equal(g[0].status, 'voll');
  });

  it('ohne Wert im Prüfpaket: «nicht im Prüfpaket», keine Fläche', () => {
    for (const kern of [undefined, { geschosse: [] }, { geschosse: [{ guid: 'E', flaecheM2: 90 }] }]) {
      const g = azGeschosseAusPruefpaket(geschosse, kern);
      assert.ok(g.every((x) => x.status === 'fehlt' && x.zaehltM2 === undefined && x.grund.includes(NICHT_IM_PRUEFPAKET)));
    }
  });
});

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bauzonenAnteil, istBauzone, type ParcelZones } from './nutzungsplanung.js';

const zone = (bezeichnung: string, anteil: number) => ({ code: bezeichnung.slice(0, 3), bezeichnung, limits: {}, anteil, flaecheM2: anteil * 1000 });
const parzelle = (...zonen: ReturnType<typeof zone>[]): ParcelZones => ({ zonen, parzellenFlaecheM2: 1000 });

describe('Bauzonenanteil (anrechenbare Grundstücksfläche)', () => {
  it('knows the zones that are no Bauzone', () => {
    for (const name of ['Freihaltezone', 'Landwirtschaftszone', 'Erholungszone', 'Reservezone', 'Wald', 'Übriges Gemeindegebiet']) {
      assert.equal(istBauzone({ code: 'x', bezeichnung: name }), false, name);
    }
    for (const name of ['Wohnzone W 40', 'Kernzone K2', 'Zentrumszone', 'Industriezone', 'Zone für öffentliche Bauten', 'Quartiererhaltungszone']) {
      assert.equal(istBauzone({ code: 'x', bezeichnung: name }), true, name);
    }
  });

  it('is 1 for a parcel wholly in Bauzonen, and without zones', () => {
    assert.equal(bauzonenAnteil(parzelle(zone('Wohnzone W 40', 0.6), zone('Kernzone K2', 0.4))), 1);
    assert.equal(bauzonenAnteil(null), 1);
    assert.equal(bauzonenAnteil(parzelle()), 1);
  });

  it('is the share in Bauzonen where part of the parcel is in a Freihaltezone', () => {
    const a = bauzonenAnteil(parzelle(zone('Wohnzone W 40', 0.7), zone('Freihaltezone', 0.3)));
    assert.ok(Math.abs(a - 0.7) < 1e-9, `anteil ${a}`);
  });
});

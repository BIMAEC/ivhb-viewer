/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearZoneCache,
  computeZoneShares,
  fetchZonesForRing,
  mainZone,
  parseZoneFeatures,
  ringArea,
  zoneMatchesText,
  type ZoneFeature,
} from './nutzungsplanung.js';
import type { Pt } from './grenzabstand-geometry.js';

const square = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const zone = (code: string, poly: Pt[]): ZoneFeature => ({
  info: { code, bezeichnung: `Wohnzone ${code}`, limits: {} },
  polygons: [[poly]],
});

// A real answer of the WFS (Egg, W40), trimmed to the fields that matter.
const WFS_EGG = {
  features: [
    {
      geometry: { type: 'Polygon', coordinates: [[[2694547.3, 1240137.4], [2694555.5, 1240121.6], [2694600, 1240130], [2694547.3, 1240137.4]]] },
      properties: {
        rechtsstatus: 'inKraft',
        ausnuetzungsziffer_max: 40,
        vollgeschosse_max: 2,
        fassadenhoehe_traufseitig: 8.1,
        typ_gde_abkuerzung: 'W40',
        typ_gde_bezeichnung: 'Wohnzone W 40',
        typ_zh_abkuerzung: 'W2',
        typ_gemeindename: 'Egg',
      },
    },
    { geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, properties: { rechtsstatus: 'inRevision', typ_gde_abkuerzung: 'X' } },
  ],
};

describe('computeZoneShares', () => {
  it('a parcel fully in one zone gets 100 %', () => {
    const parcel = square(0, 0, 20, 30);
    const r = computeZoneShares(parcel, [zone('W2', square(-10, -10, 50, 50))]);
    assert.equal(r.zonen.length, 1);
    assert.ok(Math.abs(r.zonen[0].anteil - 1) < 1e-9);
    assert.ok(Math.abs(r.parzellenFlaecheM2 - 600) < 1e-9);
  });

  it('a parcel across two zones gets the shares of the split, largest first', () => {
    const parcel = square(0, 0, 20, 30);
    const r = computeZoneShares(parcel, [zone('K1', square(0, 0, 20, 12)), zone('WG3', square(0, 12, 20, 30))]);
    assert.deepEqual(r.zonen.map((z) => z.code), ['WG3', 'K1']);
    assert.ok(Math.abs(r.zonen[0].anteil - 0.6) < 0.03, String(r.zonen[0].anteil));
    assert.ok(Math.abs(r.zonen[1].anteil - 0.4) < 0.03, String(r.zonen[1].anteil));
    assert.equal(mainZone(r)?.code, 'WG3');
  });

  it('several polygons of the same zone are merged', () => {
    const parcel = square(0, 0, 20, 20);
    const r = computeZoneShares(parcel, [zone('W2', square(0, 0, 20, 8)), zone('W2', square(0, 12, 20, 20))]);
    assert.equal(r.zonen.length, 1);
    assert.ok(Math.abs(r.zonen[0].anteil - 0.8) < 0.03, String(r.zonen[0].anteil)); // 8 m + 8 m of 20 m
  });

  it('a hole in the zone polygon is not counted', () => {
    const parcel = square(0, 0, 20, 20);
    const withHole: ZoneFeature = { info: { code: 'W2', bezeichnung: 'W2', limits: {} }, polygons: [[square(-5, -5, 25, 25), square(5, 5, 15, 15)]] };
    const r = computeZoneShares(parcel, [withHole]);
    assert.ok(Math.abs(r.zonen[0].anteil - 0.75) < 0.03, String(r.zonen[0].anteil));
  });

  it('ringArea', () => assert.equal(ringArea(square(0, 0, 10, 5)), 50));
});

describe('parseZoneFeatures', () => {
  it('reads the limits the zone carries and converts the Ausnützungsziffer percent to a ratio', () => {
    const z = parseZoneFeatures(WFS_EGG.features);
    assert.equal(z.length, 1, 'inRevision zones are ignored');
    assert.equal(z[0].info.code, 'W40');
    assert.equal(z[0].info.limits.ausnuetzungsziffer, 0.4);
    assert.equal(z[0].info.limits.vollgeschosse, 2);
    assert.equal(z[0].info.limits.fassadenHoeheTraufseitig, 8.1);
    assert.equal(z[0].info.gemeinde, 'Egg');
  });
});

describe('fetchZonesForRing', () => {
  const parcel = square(2694552, 1240126, 2694562, 1240131);
  const fake = (body: unknown, ok = true): typeof fetch => (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as typeof fetch;

  it('returns the zones with their share and limits', async () => {
    clearZoneCache();
    const r = await fetchZonesForRing(parcel, { fetchImpl: fake(WFS_EGG), noCache: true });
    assert.ok(r);
    assert.equal(r.zonen[0].code, 'W40');
    assert.ok(r.zonen[0].anteil > 0.9);
    assert.equal(r.zonen[0].limits.vollgeschosse, 2);
  });

  it('is null when the service knows no zone (outside the canton); API.1: throws when the service fails', async () => {
    await assert.rejects(fetchZonesForRing(parcel, { fetchImpl: fake({}, false), noCache: true }), /maps\.zh\.ch: HTTP/);
    assert.equal(await fetchZonesForRing(parcel, { fetchImpl: fake({ features: [] }), noCache: true }), null);
  });
});

describe('zoneMatchesText', () => {
  it('finds the plan code or name in the free text of the bot', () => {
    const z = { code: 'W 2.5', bezeichnung: 'Wohnzone W 2.5' };
    assert.equal(zoneMatchesText(z, 'Wohnzone 2.5 (W 2.5) (100 %)'), true);
    assert.equal(zoneMatchesText({ code: 'W40', bezeichnung: 'Wohnzone W 40' }, 'W40 (Wohnzone W 40)'), true);
    assert.equal(zoneMatchesText({ code: 'W40', bezeichnung: 'Wohnzone W 40' }, 'Kernzone K2'), false);
    assert.equal(zoneMatchesText({ code: 'W40', bezeichnung: 'Wohnzone W 40' }, ''), true, 'nothing to compare');
  });
});

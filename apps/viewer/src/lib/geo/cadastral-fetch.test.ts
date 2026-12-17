/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert';

import { buildParcelGeoJsonText, fetchParcelGeoJsonText, CADASTRAL_NEIGHBOR_BUFFER_M } from './cadastral-fetch.js';
import { parseParcelGeoJson } from './parcel-geojson.js';

const SAMPLE_GEOMETRY = {
  type: 'Polygon',
  coordinates: [[[2683000, 1247000], [2683010, 1247000], [2683010, 1247010], [2683000, 1247010], [2683000, 1247000]]],
};

describe('buildParcelGeoJsonText', () => {
  it('marks the target parcel and maps egrid/label to the names parseParcelGeoJson recognizes', () => {
    const target = { egrid: 'CH123', label: 'ZH AA1', geometry: SAMPLE_GEOMETRY };
    const neighbor = { egrid: 'CH456', label: 'ZH AA2', geometry: SAMPLE_GEOMETRY };
    const text = buildParcelGeoJsonText(target, [neighbor]);

    // Round-trips cleanly through the existing parser (regression guard: this
    // is exactly the property-name pitfall the plan flagged — geo.admin.ch's
    // own `egris_egrid` is NOT one of the aliases parseParcelGeoJson checks).
    const parcels = parseParcelGeoJson(text);
    assert.strictEqual(parcels.length, 2);
    const own = parcels.find((p) => p.isTargetParcel);
    const neigh = parcels.find((p) => !p.isTargetParcel);
    assert.strictEqual(own?.egrid, 'CH123');
    assert.strictEqual(own?.label, 'ZH AA1');
    assert.strictEqual(neigh?.egrid, 'CH456');
  });

  it('handles missing egrid/label gracefully (undefined, not a crash)', () => {
    const target = { geometry: SAMPLE_GEOMETRY };
    const neighbor = { geometry: SAMPLE_GEOMETRY };
    const text = buildParcelGeoJsonText(target, [neighbor]);
    const parcels = parseParcelGeoJson(text);
    assert.strictEqual(parcels.length, 2);
    assert.strictEqual(parcels[0].egrid, undefined);
  });

  it('produces valid JSON with exactly one FeatureCollection containing target + all neighbors', () => {
    const target = { egrid: 'CH1', geometry: SAMPLE_GEOMETRY };
    const neighbors = [
      { egrid: 'CH2', geometry: SAMPLE_GEOMETRY },
      { egrid: 'CH3', geometry: SAMPLE_GEOMETRY },
    ];
    const parsed = JSON.parse(buildParcelGeoJsonText(target, neighbors));
    assert.strictEqual(parsed.type, 'FeatureCollection');
    assert.strictEqual(parsed.features.length, 3);
    assert.strictEqual(parsed.features[0].properties.is_target_parcel, true);
    assert.strictEqual(parsed.features[1].properties.is_target_parcel, false);
  });
});

// Real-network integration tests against the live geo.admin.ch API, for the
// exact point verified live during planning: 2683000,1247000 (central
// Zurich) resolves to egrid CH219170997776 with real neighbors within the
// 30 m buffer. Per AGENTS.md's fixture convention ("must skip, never fail,
// when unavailable") and the same pattern already used for
// queryTerrainElevationBatch's live tests, these skip rather than fail when
// the environment has no network access.
describe('fetchParcelGeoJsonText (live geo.admin.ch API)', () => {
  it('resolves the verified Zurich point to its known EGRID with real neighbors', async (t) => {
    let text: string;
    try {
      text = await fetchParcelGeoJsonText({ e: 2683000, n: 1247000 });
    } catch (err) {
      t.skip(`no network access to api3.geo.admin.ch: ${err instanceof Error ? err.message : err}`);
      return;
    }
    const parcels = parseParcelGeoJson(text);
    const own = parcels.find((p) => p.isTargetParcel);
    assert.strictEqual(own?.egrid, 'CH219170997776');
    assert.ok(parcels.filter((p) => !p.isTargetParcel).length > 0, 'should find at least one neighbor');
  });

  it(`finds neighbors within the documented ${CADASTRAL_NEIGHBOR_BUFFER_M} m buffer, none duplicating the target's EGRID`, async (t) => {
    let text: string;
    try {
      text = await fetchParcelGeoJsonText({ e: 2683000, n: 1247000 });
    } catch (err) {
      t.skip(`no network access to api3.geo.admin.ch: ${err instanceof Error ? err.message : err}`);
      return;
    }
    const parcels = parseParcelGeoJson(text);
    const ownEgrid = parcels.find((p) => p.isTargetParcel)?.egrid;
    const neighborEgrids = parcels.filter((p) => !p.isTargetParcel).map((p) => p.egrid);
    assert.ok(!neighborEgrids.includes(ownEgrid), 'target EGRID must not also appear as a neighbor');
  });

  it('throws a clear, user-facing error for a point with no cadastral coverage', async (t) => {
    // Far outside Switzerland's LV95 valid range — live-verified to return
    // an empty {"results": []}, not an error, from the point query.
    try {
      await fetchParcelGeoJsonText({ e: 1000000, n: 5000000 });
      assert.fail('expected fetchParcelGeoJsonText to throw for an uncovered point');
    } catch (err) {
      if (err instanceof assert.AssertionError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      if (message.startsWith('geo.admin.ch nicht erreichbar')) {
        t.skip('no network access to api3.geo.admin.ch');
        return;
      }
      assert.match(message, /Keine Katasterdaten/);
    }
  });
});

describe('parcel of an EGRID as target', () => {
  it('names the parcel as the cadastre does (canton + number), with its own outline', async () => {
    const { rawParcelOfEgrid } = await import('./cadastral-fetch.js');
    const raw = rawParcelOfEgrid({ egrid: 'CH1', nummer: '2575', kanton: 'ZH', ring: [[0, 0], [10, 0], [10, 20], [0, 0]], punkt: { e: 5, n: 7 } });
    assert.strictEqual(raw.label, 'ZH 2575');
    assert.strictEqual(raw.egrid, 'CH1');
    assert.strictEqual(raw.geometry.type, 'Polygon');
  });

  it('the search square covers the whole parcel plus the neighbour buffer', async () => {
    const { suchfeldUmParzelle } = await import('./cadastral-fetch.js');
    const f = suchfeldUmParzelle([[100, 200], [160, 200], [160, 230], [100, 230], [100, 200]]);
    assert.strictEqual(f.e, 130);
    assert.strictEqual(f.n, 215);
    assert.strictEqual(f.halbM, 30 + CADASTRAL_NEIGHBOR_BUFFER_M, 'half of the longer edge (60 m) plus the buffer');
  });
});

describe('only the parcels that touch the target are neighbours', () => {
  const quadrat = (x: number, y: number, kante = 10) => ({
    type: 'Polygon',
    coordinates: [[[x, y], [x + kante, y], [x + kante, y + kante], [x, y + kante], [x, y]]],
  });
  const parzelle = (egrid: string, x: number, y: number, kante?: number) => ({ egrid, label: egrid, geometry: quadrat(x, y, kante) });

  it('keeps the parcels sharing a boundary, also by corner or a T-junction, and drops the ones further away', async () => {
    const { nurAngrenzende } = await import('./cadastral-fetch.js');
    const ziel = parzelle('Z', 0, 0);
    const nachbarn = [
      parzelle('OST', 10, 0), // shared edge
      parzelle('NORD', 0, 10), // shared edge
      parzelle('ECKE', 10, 10), // corner only
      parzelle('T', 10, 3, 4), // its edge lies on the target's east edge, vertices on the boundary
      parzelle('WEIT', 30, 0), // 20 m away: not adjacent
      parzelle('DAHINTER', 10, 20), // behind a neighbour
      parzelle('LUECKE', 13, 0), // 3 m gap: not touching
    ];
    const egrids = nurAngrenzende(ziel, [ziel, ...nachbarn]).map((p) => p.egrid).sort();
    assert.deepStrictEqual(egrids, ['ECKE', 'NORD', 'OST', 'T']);
  });

  it('never returns the target itself, whatever the order', async () => {
    const { nurAngrenzende } = await import('./cadastral-fetch.js');
    const ziel = parzelle('Z', 0, 0);
    assert.deepStrictEqual(nurAngrenzende(ziel, [parzelle('Z', 0, 0)]), []);
  });

  it('a large parcel with a neighbour touching only a part of its edge is found', async () => {
    const { nurAngrenzende } = await import('./cadastral-fetch.js');
    const ziel = parzelle('GROSS', 0, 0, 100);
    const klein = parzelle('KLEIN', 100, 40, 10); // vertices on the target's east edge
    assert.deepStrictEqual(nurAngrenzende(ziel, [klein]).map((p) => p.egrid), ['KLEIN']);
  });
});

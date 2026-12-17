/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import type { MapConversion, ProjectedCRS } from '@ifc-lite/parser';
import type { CoordinateInfo } from '@ifc-lite/geometry';
import { queryTerrainElevationBatch, reprojectLv95ToPoint, reprojectModelCenterToLv95, reprojectPointToLv95 } from './lv95.js';

const close = (a: number, b: number, eps: number) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

describe('reprojectLv95ToPoint (inverse of reprojectPointToLv95)', () => {
  // Zurich-area LV95 (EPSG:2056) point, metres.
  const LV95_E = 2683000;
  const LV95_N = 1247000;
  const metreCrs: ProjectedCRS = { id: 18, name: 'EPSG:32760', mapUnit: 'METRE', mapUnitScale: 1 };
  const mmCrs: ProjectedCRS = { id: 18, name: 'EPSG:32760', mapUnit: 'MILLIMETRE', mapUnitScale: 0.001 };

  it('round-trips LV95 -> CRS -> LV95 for a metre CRS', async () => {
    const point = await reprojectLv95ToPoint(LV95_E, LV95_N, metreCrs, 1);
    assert.ok(point, 'should resolve for a bundled UTM code');
    const back = await reprojectPointToLv95(point!.eastings, point!.northings, metreCrs, 1);
    assert.ok(back, 'should reproject back');
    close(back!.e, LV95_E, 1e-3);
    close(back!.n, LV95_N, 1e-3);
  });

  it('honours the map-unit scale: results agree in mm vs. metre CRS variants', async () => {
    const fromMetre = await reprojectLv95ToPoint(LV95_E, LV95_N, metreCrs, 1);
    const fromMm = await reprojectLv95ToPoint(LV95_E, LV95_N, mmCrs, 0.001);
    assert.ok(fromMetre && fromMm);
    close(fromMetre!.eastings * 1000, fromMm!.eastings, 1e-3);
    close(fromMetre!.northings * 1000, fromMm!.northings, 1e-3);
  });

  it('returns null (never throws) for an unresolvable CRS', async () => {
    const unknown: ProjectedCRS = { id: 1, name: 'TOTALLY_UNKNOWN_CRS' };
    const point = await reprojectLv95ToPoint(LV95_E, LV95_N, unknown, 1);
    assert.strictEqual(point, null);
  });
});

describe('queryTerrainElevationBatch', () => {
  it('resolves to an empty array without making a request for zero points', async () => {
    const result = await queryTerrainElevationBatch([]);
    assert.deepStrictEqual(result, []);
  });

  it('TS.H3: points in Switzerland ask the STAC of swissALTI3D 0.5 m, never Open-Meteo or the REST height service', async () => {
    const urls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (u: string | URL | Request) => {
      urls.push(String(u));
      return new Response(JSON.stringify({ features: [] }), { status: 200 });
    }) as typeof fetch;
    try {
      // Richterswil M0, next to the house (about E 2695068, N 1229333); the empty STAC answer has no tile, so null
      const result = await queryTerrainElevationBatch([{ lat: 47.20686, lon: 8.69350 }]);
      assert.deepStrictEqual(result, [null]);
      assert.ok(urls.length >= 1);
      assert.ok(urls.every((u) => u.startsWith('https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items?')), urls.join(' '));
    } finally {
      globalThis.fetch = real;
    }
  });

  it('TS.H3: outside Switzerland null without any request (no global fallback model)', async () => {
    const urls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (u: string | URL | Request) => { urls.push(String(u)); return new Response('{}'); }) as typeof fetch;
    try {
      const deadSea = { lat: 31.5, lon: 35.5 };
      const everest = { lat: 27.988, lon: 86.925 };
      assert.deepStrictEqual(await queryTerrainElevationBatch([deadSea, everest]), [null, null]);
      assert.strictEqual(urls.length, 0);
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('reprojectModelCenterToLv95', () => {
  it('an identity map conversion (E 0 / N 0) with the building at absolute LV95 coordinates: the centre is where the building is', async () => {
    const crs: ProjectedCRS = { id: 1, name: 'EPSG:2056', mapUnit: 'METRE', mapUnitScale: 1 };
    const conversion: MapConversion = {
      id: 2, sourceCRS: 10, targetCRS: 1, eastings: 0, northings: 0, orthogonalHeight: 0, xAxisAbscissa: 1, xAxisOrdinate: 0, scale: 1,
    };
    // Geometry centre at E 2 675 695 / N 1 256 408 (viewer Y-up: z = -N), no origin shift.
    const coordinateInfo: CoordinateInfo = {
      originShift: { x: 0, y: 0, z: 0 },
      originalBounds: { min: { x: 2675645, y: 400, z: -1256458 }, max: { x: 2675745, y: 410, z: -1256358 } },
      shiftedBounds: { min: { x: 2675645, y: 400, z: -1256458 }, max: { x: 2675745, y: 410, z: -1256358 } },
      hasLargeCoordinates: true,
    };
    const lv95 = await reprojectModelCenterToLv95(conversion, crs, coordinateInfo, 1);
    assert.ok(lv95);
    close(lv95!.e, 2675695, 1);
    close(lv95!.n, 1256408, 1);
    // The IFC origin itself is not in Switzerland: that is why the centre is needed.
    const ursprung = await reprojectPointToLv95(conversion.eastings, conversion.northings, crs, 1);
    assert.ok(ursprung && ursprung.e < 1000);
  });

  it('a conversion at the building (usual case): the centre stays close to the conversion origin', async () => {
    const crs: ProjectedCRS = { id: 1, name: 'EPSG:2056', mapUnit: 'METRE', mapUnitScale: 1 };
    const conversion: MapConversion = {
      id: 2, sourceCRS: 10, targetCRS: 1, eastings: 2681452, northings: 1248936, orthogonalHeight: 0, xAxisAbscissa: 1, xAxisOrdinate: 0, scale: 1,
    };
    const lv95 = await reprojectModelCenterToLv95(conversion, crs, undefined, 1);
    assert.ok(lv95);
    close(lv95!.e, 2681452, 1);
    close(lv95!.n, 1248936, 1);
  });
});

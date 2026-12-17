/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import type { CoordinateInfo } from '@ifc-lite/geometry';
import { viewerPointToProjected, type MapGeoreference } from './pick-to-geo.js';
import { projectedPointToViewer } from './projected-to-viewer.js';

const BUILDING_ARCH_EASTINGS = 729013348.8297004;
const BUILDING_ARCH_NORTHINGS = 9063992684.697363;
const BUILDING_ARCH_ORTHO_HEIGHT = 1300.0000000000011;
const BUILDING_ARCH_ABSCISSA = 0.4999999999999999; // cos 60 deg
const BUILDING_ARCH_ORDINATE = 0.8660254037844387; // sin 60 deg

function buildingArchGeoref(): MapGeoreference {
  return {
    hasGeoreference: true,
    source: 'mapConversion',
    projectedCRS: { id: 18, name: 'EPSG:32760', mapUnit: 'MILLIMETRE', mapUnitScale: 0.001 },
    mapConversion: {
      id: 19,
      sourceCRS: 11,
      targetCRS: 18,
      eastings: BUILDING_ARCH_EASTINGS,
      northings: BUILDING_ARCH_NORTHINGS,
      orthogonalHeight: BUILDING_ARCH_ORTHO_HEIGHT,
      xAxisAbscissa: BUILDING_ARCH_ABSCISSA,
      xAxisOrdinate: BUILDING_ARCH_ORDINATE,
      scale: 1,
    },
    lengthUnitScale: 0.001,
  };
}

function metreCrsGeoref(): MapGeoreference {
  return {
    hasGeoreference: true,
    source: 'mapConversion',
    projectedCRS: { id: 1, name: 'EPSG:32631', mapUnit: 'METRE', mapUnitScale: 1 },
    mapConversion: {
      id: 2,
      sourceCRS: 10,
      targetCRS: 1,
      eastings: 500000,
      northings: 5000000,
      orthogonalHeight: 100,
      xAxisAbscissa: 1,
      xAxisOrdinate: 0,
      scale: 1,
    },
    lengthUnitScale: 1,
  };
}

describe('projectedPointToViewer (inverse of viewerPointToProjected)', () => {
  const near = (a: number, b: number, label: string) =>
    assert.ok(Math.abs(a - b) < 1e-6, `${label}: expected ${b}, got ${a}`);

  it('round-trips through viewerPointToProjected for a rotated, mm-scaled CRS', () => {
    const eff = buildingArchGeoref();
    const originViewer = { x: 12.5, y: -4, z: 7 };
    const point = { x: 20.3, y: 1.7, z: -9.1 };
    const proj = viewerPointToProjected(point, eff, originViewer);
    const back = projectedPointToViewer(proj, eff, originViewer);
    near(back.x, point.x, 'x');
    near(back.y, point.y, 'y');
    near(back.z, point.z, 'z');
  });

  it('round-trips for a no-rotation metre CRS at a non-zero anchor origin', () => {
    const eff = metreCrsGeoref();
    const originViewer = { x: 10, y: 5, z: -20 };
    const point = { x: 13, y: 7, z: -24 };
    const proj = viewerPointToProjected(point, eff, originViewer);
    const back = projectedPointToViewer(proj, eff, originViewer);
    near(back.x, point.x, 'x');
    near(back.y, point.y, 'y');
    near(back.z, point.z, 'z');
  });

  it('round-trips for map-absolute geometry (#2526 guard applies to both directions)', () => {
    const mapAbsInfo: CoordinateInfo = {
      originShift: { x: 0, y: 0, z: 0 },
      originalBounds: { min: { x: -1, y: -1, z: -1 }, max: { x: 1, y: 1, z: 1 } },
      shiftedBounds: { min: { x: -1, y: -1, z: -1 }, max: { x: 1, y: 1, z: 1 } },
      hasLargeCoordinates: false,
      wasmRtcOffset: { x: 312000, y: 5996150, z: 10 },
    };
    const eff: MapGeoreference = {
      hasGeoreference: true,
      source: 'mapConversion',
      projectedCRS: { id: 1, name: 'EPSG:25833', mapUnit: 'METRE', mapUnitScale: 1 },
      mapConversion: {
        id: 2, sourceCRS: 10, targetCRS: 1,
        eastings: 312000, northings: 5996150, orthogonalHeight: 0,
        xAxisAbscissa: 0, xAxisOrdinate: 1, scale: 1,
      },
      lengthUnitScale: 1,
      coordinateInfo: mapAbsInfo,
    };
    const originViewer = { x: -312000, y: -10, z: 5996150 };
    const point = { x: 10, y: 2, z: 10 };
    const proj = viewerPointToProjected(point, eff, originViewer);
    const back = projectedPointToViewer(proj, eff, originViewer);
    near(back.x, point.x, 'x');
    near(back.y, point.y, 'y');
    near(back.z, point.z, 'z');
  });

  it('omitting height places the point at originViewer\'s own height', () => {
    const eff = metreCrsGeoref();
    const originViewer = { x: 0, y: 5, z: 0 };
    const out = projectedPointToViewer({ eastings: 500003, northings: 5000004 }, eff, originViewer);
    assert.strictEqual(out.y, originViewer.y);
  });
});

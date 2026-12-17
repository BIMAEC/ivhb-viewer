/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { allePunkte, imTerrain, liesTerrainlinien, linienListen, terrainMesh } from './terrainlinien.js';

const datei = JSON.stringify({
  gemeinde: 'probe', crs: 'EPSG:2056+5728', quelle: 'swissALTI3D', methode: 'cs2bim',
  linien: [
    { art: 'grenzeEigene', id: 'g', status: 'inKraft', punkte: [[100, 200, 400], [100.5, 200, 400.1], [101, 200, null]] },
    { art: 'abstandslinie', id: 'a', status: 'inKraft', punkte: [[100, 201, 401], [100.5, 201, 401.2], [110, 201, 402]] },
  ],
  terrain: { e0: 100, n0: 200, schritt: 2, zeilen: [[1, 2, null], [3, 4, 5]] },
});
// LV95 → viewer (y up): x = e, y = h, z = -n
const ab = (e: number, n: number, h: number) => ({ x: e, y: h, z: -n });

describe('terrainlinien (DL.1)', () => {
  it('rejects a file without lines', () => {
    assert.throws(() => liesTerrainlinien('{"a":1}'));
  });
  it('lists line points with height and grid points with height', () => {
    const d = liesTerrainlinien(datei);
    assert.strictEqual(allePunkte(d).length, 5 + 5);
  });
  it('clips to the terrain mesh: a point outside every full cell ends no segment', () => {
    const d = liesTerrainlinien(datei);
    assert.strictEqual(imTerrain(d, 101, 201), true);
    assert.strictEqual(imTerrain(d, 103, 201), false);  // cell (1,0) has a corner without height
    assert.strictEqual(imTerrain(d, 110, 201), false);  // beyond the grid
  });
  it('draws segments only between points with height on the mesh, own boundary apart, lifted by heben', () => {
    const { eigene, andere, segmente } = linienListen(liesTerrainlinien(datei), ab, 0.05);
    assert.strictEqual(segmente, 2);
    assert.strictEqual(eigene.length, 6);
    assert.strictEqual(andere.length, 6);
    assert.ok(Math.abs(eigene[1] - 400.05) < 1e-3);
  });
  it('meshes only cells with four heights (missing tile → hole)', () => {
    const m = terrainMesh(liesTerrainlinien(datei), ab, [1, 1, 1, 1], 7);
    assert.strictEqual(m.indices.length, 6);
    assert.strictEqual(m.positions.length, 4 * 3);
    assert.strictEqual(m.expressId, 7);
  });
});

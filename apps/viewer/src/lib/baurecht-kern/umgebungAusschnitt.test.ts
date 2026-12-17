/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UMG.6 (CHK.3 A1): Umgebungsgelände unter dem Modellgelände (IfcSite) weglassen. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MeshData } from '@ifc-lite/geometry';
import { gelaende, unterModellWeg } from './umgebungAnzeige';

/** Ein Raster aus Quadraten (je zwei Dreiecke) von 0 bis n Meter in x und z, Höhe 0, Viewer-Lage. */
function raster(n: number): MeshData {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) pos.push(i, 0, j);
  const k = (i: number, j: number) => i * (n + 1) + j;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) idx.push(k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j), k(i + 1, j + 1), k(i, j + 1));
  return { expressId: 1, positions: new Float32Array(pos), normals: new Float32Array(pos.length), indices: new Uint32Array(idx), color: [1, 1, 1, 1] };
}

describe('Umgebungsgelände unter dem Modellgelände (UMG.6, A1)', () => {
  it('ganz darunter fällt weg, am Rand und ausserhalb bleibt; dasselbe Netz', () => {
    const m = raster(10);   // 200 Dreiecke
    // Modellgelände 1.99 … 6.01 m in x und z, etwas höher (eine Ecke genau auf seinem Rand zählt als ausserhalb)
    const modell = gelaende(Float64Array.from([1.99, 0.3, 1.99, 6.01, 0.3, 1.99, 6.01, 0.3, 6.01, 1.99, 0.3, 1.99, 6.01, 0.3, 6.01, 1.99, 0.3, 6.01]));
    const vorher = m.indices;
    const n = unterModellWeg(m, modell);
    assert.equal(n, 32);   // die 4 × 4 Quadrate innen, je zwei Dreiecke
    assert.equal(m.indices.length, (200 - 32) * 3);
    assert.notEqual(m.indices, vorher);
    assert.equal(unterModellWeg(raster(3), gelaende(Float64Array.from([20, 0, 20, 21, 0, 20, 21, 0, 21]))), 0);
  });
});

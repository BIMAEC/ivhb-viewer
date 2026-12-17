/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** ONT.2: the tests of the Bezugsebene ±0.00 from gebaeudeMessung.test.ts, unchanged (the last one measured with messeGeometrie, which is removed). */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MeshData } from '@ifc-lite/geometry';
import { bestimmeBezugsebene } from './bezugsebene.js';

/** A closed box (12 triangles) as a mesh. */
function box(ifcType: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, expressId = 1): MeshData {
  const v = [
    [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
    [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
  ];
  const f = [
    [0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6],
    [0, 4, 5], [0, 5, 1], [1, 5, 6], [1, 6, 2],
    [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0],
  ];
  return { expressId, ifcType, positions: new Float32Array(v.flat()), indices: new Uint32Array(f.flat()) } as unknown as MeshData;
}

const nahe = (ist: number | undefined, soll: number, toleranz: number, was: string) =>
  assert.ok(ist !== undefined && Math.abs(ist - soll) <= toleranz, `${was}: ${ist} statt ${soll} (±${toleranz})`);

describe('Bezugsebene ±0.00', () => {
  /** A wall as a mesh with an express id, from y0 to y1. */
  const wand = (id: number, y0: number, y1: number, origin?: number[]): MeshData =>
    ({ ...box('IfcWall', 0, y0, 0, 5, y1, 0.3, id), ...(origin ? { origin } : {}) }) as unknown as MeshData;

  it('a model built at local heights keeps the IFC origin as ±0.00', () => {
    const r = bestimmeBezugsebene({
      nullpunktRenderY: 0,
      storeys: [{ elevation: 0, elementIds: [1] }, { elevation: 3, elementIds: [2] }],
      meshes: [wand(1, 0, 3), wand(2, 3, 6)],
    });
    assert.deepEqual({ y: r.renderY, aus: r.aus }, { y: 0, aus: 'nullpunkt' });
  });

  it('absolute heights in the placements (storey elevation 0, walls at 466.2 m): ±0.00 is the floor of the lowest storey', () => {
    const r = bestimmeBezugsebene({
      nullpunktRenderY: 0,
      storeys: [{ elevation: 0, elementIds: [1] }, { elevation: 3, elementIds: [2] }],
      meshes: [wand(1, 466.2, 469.2), wand(2, 469.2, 472.2)],
    });
    assert.equal(r.aus, 'geschoss');
    nahe(r.renderY, 466.2, 1e-3, '±0.00');
    nahe(r.abweichungM, 466.2, 1e-3, 'Abweichung');
  });

  it('a basement is the lowest storey: its walls start at its own elevation, so nothing changes at local heights, and at absolute heights the reference is still the ±0.00 floor', () => {
    const lokal = bestimmeBezugsebene({
      nullpunktRenderY: 0,
      storeys: [{ elevation: -2.8, elementIds: [1] }, { elevation: 0, elementIds: [2] }],
      meshes: [wand(1, -2.8, 0), wand(2, 0, 3)],
    });
    assert.equal(lokal.aus, 'nullpunkt');
    const absolut = bestimmeBezugsebene({
      nullpunktRenderY: 0,
      storeys: [{ elevation: -2.8, elementIds: [1] }, { elevation: 0, elementIds: [2] }],
      meshes: [wand(1, 463.4, 466.2), wand(2, 466.2, 469.2)],
    });
    nahe(absolut.renderY, 466.2, 1e-3, '±0.00');
  });

  it('a mesh origin offset is applied, and without walls or storeys the origin stays', () => {
    const mitOrigin = bestimmeBezugsebene({
      nullpunktRenderY: 0,
      storeys: [{ elevation: 0, elementIds: [1] }],
      meshes: [wand(1, 0, 3, [0, 466.2, 0])],
    });
    nahe(mitOrigin.renderY, 466.2, 1e-3, '±0.00 mit Mesh-Ursprung');
    assert.equal(bestimmeBezugsebene({ nullpunktRenderY: 7, storeys: [{ elevation: 0, elementIds: [1] }], meshes: [] }).renderY, 7);
    assert.equal(bestimmeBezugsebene({ nullpunktRenderY: 7, storeys: [], meshes: [wand(1, 0, 3)] }).renderY, 7);
  });
});

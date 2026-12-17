/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert';

import { buildTerrainMeshData, type TerrainGridPoint } from './terrain-mesh.js';

const COLOR: [number, number, number, number] = [0.55, 0.47, 0.36, 0.5];

function makeFlatGrid(rows: number, cols: number, spacing = 10, y = 0): TerrainGridPoint[][] {
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({ x: c * spacing, y, z: r * spacing })),
  );
}

describe('buildTerrainMeshData', () => {
  it('builds the expected vertex/index/normal counts for a 10x10 grid', () => {
    const mesh = buildTerrainMeshData(makeFlatGrid(10, 10), COLOR, 0x71000000);
    assert.strictEqual(mesh.positions.length, 10 * 10 * 3);
    assert.strictEqual(mesh.normals.length, 10 * 10 * 3);
    // 9x9 cells, 2 triangles/cell, 3 indices/triangle.
    assert.strictEqual(mesh.indices.length, 9 * 9 * 2 * 3);
    assert.strictEqual(mesh.expressId, 0x71000000);
    assert.deepStrictEqual(mesh.color, COLOR);
  });

  it('every index stays within the vertex count (no out-of-range triangle refs)', () => {
    const mesh = buildTerrainMeshData(makeFlatGrid(5, 7), COLOR, 1);
    const vertexCount = mesh.positions.length / 3;
    for (const idx of mesh.indices) {
      assert.ok(idx >= 0 && idx < vertexCount, `index ${idx} out of range [0, ${vertexCount})`);
    }
  });

  it('produces flat up-facing [0,1,0] normals for every vertex', () => {
    const mesh = buildTerrainMeshData(makeFlatGrid(3, 3), COLOR, 1);
    for (let i = 0; i < mesh.normals.length; i += 3) {
      assert.deepStrictEqual([mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]], [0, 1, 0]);
    }
  });

  it('places each vertex at its grid point, row-major', () => {
    const grid = makeFlatGrid(2, 3, 5, 1.5);
    const mesh = buildTerrainMeshData(grid, COLOR, 1);
    // grid[1][2] is the 6th point (row-major), at index 5.
    const i = 5 * 3;
    assert.strictEqual(mesh.positions[i], grid[1][2].x);
    assert.strictEqual(mesh.positions[i + 1], grid[1][2].y);
    assert.strictEqual(mesh.positions[i + 2], grid[1][2].z);
  });

  it('returns an empty mesh (not a throw) for a grid too small to triangulate', () => {
    const mesh = buildTerrainMeshData(makeFlatGrid(1, 1), COLOR, 1);
    assert.strictEqual(mesh.positions.length, 0);
    assert.strictEqual(mesh.indices.length, 0);
  });

  it('returns an empty mesh for an empty grid', () => {
    const mesh = buildTerrainMeshData([], COLOR, 1);
    assert.strictEqual(mesh.positions.length, 0);
    assert.strictEqual(mesh.indices.length, 0);
  });
});

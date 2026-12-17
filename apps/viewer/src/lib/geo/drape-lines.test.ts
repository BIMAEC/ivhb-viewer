/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { drapeLines, drapeSegment, indexTerrain } from './drape-lines';

/** Two triangles over x 0–10, y 0–10: height 0 at (0,0), 1 at (10,0), 2 at (10,10), 3 at (0,10); they share the diagonal. */
const CORNERS = [0, 0, 0, 10, 0, 1, 10, 10, 2, 0, 0, 0, 10, 10, 2, 0, 10, 3];
const TERRAIN = indexTerrain(Float64Array.from(CORNERS));
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} instead of ${b}`);
/** Segments as [x, y, z, x, y, z], rounded to 1 µm. */
const segments = (l: number[]) => Array.from({ length: l.length / 6 }, (_, i) => l.slice(i * 6, i * 6 + 6).map((x) => Math.round(x * 1e6) / 1e6 + 0));

describe('drapeLines', () => {
  it('splits at the triangle edge and lies on both triangles', () => {
    const r = drapeLines([0, 5, 9, 10, 5, 9], TERRAIN, { lift: 0.05 });
    assert.deepEqual(segments(r.segments), [[0, 5, 1.55, 5, 5, 1.05], [5, 5, 1.05, 10, 5, 1.55]]);
    near(r.lengthOnTerrain, 10);
    near(r.maxLift, 0.05);
  });

  it('EPSG:2056 coordinates: same pieces far from the origin', () => {
    const shift = (v: number[]) => v.map((x, i) => x + [2708900, 1260400, 480][i % 3]);
    const r = drapeLines(shift([0, 5, 9, 10, 5, 9]), indexTerrain(Float64Array.from(shift(CORNERS))));
    assert.deepEqual(segments(r.segments), [shift([0, 5, 1.5, 5, 5, 1]), shift([5, 5, 1, 10, 5, 1.5])]);
  });

  it('terrain edge: outside, a piece keeps its own height or is dropped; nothing is extended', () => {
    const line = [-4, 5, 9, 14, 5, 9], keep = drapeLines(line, TERRAIN), drop = drapeLines(line, TERRAIN, { outside: 'drop' });
    assert.deepEqual(segments(keep.segments).map((s) => [s[0], s[3]]), [[-4, 0], [0, 5], [5, 10], [10, 14]]);
    assert.deepEqual([0, 3].flatMap((i) => [segments(keep.segments)[i][2], segments(keep.segments)[i][5]]), [9, 9, 9, 9]);
    assert.deepEqual(segments(drop.segments).map((s) => [s[0], s[3]]), [[0, 5], [5, 10]]);
    near(keep.lengthOnTerrain, 10);
    near(keep.length, 18);
  });

  it('a hole in the terrain: only the piece over a triangle gets a height; no terrain at all', () => {
    const half = indexTerrain(Float64Array.from(CORNERS.slice(0, 9)));
    assert.deepEqual(segments(drapeLines([0, 5, 9, 10, 5, 9], half).segments).map((s) => s[2]), [9, 1]);
    assert.deepEqual(segments(drapeLines([0, 5, 9, 10, 5, 9], indexTerrain(new Float64Array(0))).segments), [[0, 5, 9, 10, 5, 9]]);
    assert.deepEqual(drapeLines([], TERRAIN).segments, []);
  });

  it('overlapping terrains: the highest counts, whichever starts first', () => {
    const flat = (x0: number, x1: number, z: number) => [x0, 0, z, x1, 0, z, x1, 10, z, x0, 0, z, x1, 10, z, x0, 10, z];
    const heights = (t: number[]) => segments(drapeLines([0, 5, 9, 20, 5, 9], indexTerrain(Float64Array.from(t))).segments).map((q) => [q[0], q[3], q[2]]);
    const spans = heights([...flat(0, 12, 1), ...flat(8, 20, 2)]);
    assert.ok(spans.every(([x0, , z]) => z === (x0 < 8 ? 1 : 2)), JSON.stringify(spans));
    const lower = heights([...flat(0, 12, 2), ...flat(8, 20, 1)]);
    assert.ok(lower.every(([x0, , z]) => z === (x0 < 12 ? 2 : 1)), JSON.stringify(lower));
  });

  it('a segment on a shared edge, on the border, touching a corner, without length', () => {
    assert.equal(drapeSegment([0, 0, 9, 10, 10, 9], TERRAIN).length, 1);
    assert.equal(drapeSegment([0, 0, 9, 10, 0, 9], TERRAIN).length, 1);
    assert.equal(drapeSegment([-5, 5, 9, 5, -5, 9], TERRAIN).length, 0);
    assert.equal(drapeSegment([5, 5, 9, 5, 5, 9], TERRAIN).length, 0);
  });

  it('an occluder above lifts the drawn line only; below it changes nothing', () => {
    const at = (z: number) => indexTerrain(Float64Array.from([-50, -50, z, 50, -50, z, 0, 50, z]));
    const r = drapeLines([0, 5, 0, 10, 5, 0], TERRAIN, { lift: 0.05, occluder: at(2) });
    assert.deepEqual([...new Set(segments(r.segments).flatMap((s) => [s[2], s[5]]))], [2.05]);
    near(r.maxLift, 1.05);
    assert.deepEqual(drapeLines([0, 5, 0, 10, 5, 0], TERRAIN, { occluder: at(-5) }).segments, drapeLines([0, 5, 0, 10, 5, 0], TERRAIN).segments);
    assert.deepEqual(segments(drapeLines([12, 0, 0, 15, 0, 0], TERRAIN, { lift: 0.05, occluder: at(2) }).segments), [[12, 0, 2.05, 15, 0, 2.05]]);
    assert.deepEqual(segments(drapeLines([0, 5, 7, 10, 5, 7], TERRAIN, { flat: true, lift: 0.05, occluder: at(2) }).segments), [[0, 5, 7, 10, 5, 7]]);
  });

  it('a raster of many triangles: the index finds every one, heights follow the plane', () => {
    const t: number[] = [], z = (x: number, y: number) => 0.1 * x + 0.2 * y;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
      const [a, b, c, d] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, y]) => [x, y, z(x, y)]);
      t.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
    const r = drapeLines([0.3, 0.2, 99, 39.6, 38.9, 99], indexTerrain(Float64Array.from(t)));
    near(r.lengthOnTerrain, r.length);
    for (const s of segments(r.segments)) { near(s[2], z(s[0], s[1])); near(s[5], z(s[3], s[4])); }
  });
});

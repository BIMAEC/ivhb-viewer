/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** TS.V2: Netze für das Messen im Kern: Kopie (eigene Puffer), nur die Felder des Kerns, nur-instanzierte Elemente gezählt. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { netzeAusGeometrie } from './netze';

describe('netzeAusGeometrie', () => {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint32Array([0, 1, 2]);
  const g = {
    meshes: [
      { expressId: 7, ifcType: 'IfcWall', positions, indices, origin: new Float64Array([1, 2, 3]), normals: new Float32Array(9), color: [1, 1, 1, 1] },
      { expressId: 9, positions, indices },
    ],
    coordinateInfo: { originShift: { x: 0, y: 0, z: 0 }, wasmRtcOffset: { x: 2690597, y: 1254913.88, z: 487.4 }, hasLargeCoordinates: true },
    instancedGeometryHashes: new Map([[11, 1n], [12, 2n]]),
  };

  it('kopiert Positionen und Indizes in eigene Puffer, nur die Felder des Kerns', () => {
    const { daten, nurInstanziert } = netzeAusGeometrie(g);
    assert.equal(daten.netze.length, 2);
    const [a, b] = daten.netze;
    assert.deepEqual(Object.keys(a).sort(), ['expressId', 'ifcType', 'indices', 'origin', 'positions']);
    assert.deepEqual(Object.keys(b).sort(), ['expressId', 'indices', 'positions']);
    assert.notEqual(a.positions.buffer, positions.buffer);
    assert.notEqual(a.positions.buffer, b.positions.buffer);
    assert.deepEqual([...a.positions], [...positions]);
    assert.deepEqual(a.origin, [1, 2, 3]);
    assert.deepEqual(daten.koordinaten, { wasmRtcOffset: { x: 2690597, y: 1254913.88, z: 487.4 }, originShift: { x: 0, y: 0, z: 0 } });
    assert.equal(nurInstanziert, 2);
  });

  it('die Kopie lässt sich übertragen, ohne die Netze des Viewers zu leeren', () => {
    const { daten } = netzeAusGeometrie(g);
    const { port1 } = new MessageChannel();
    port1.postMessage(null, daten.netze.flatMap((n) => [n.positions.buffer, n.indices.buffer]) as ArrayBuffer[]);
    port1.close();
    assert.equal(daten.netze[0].positions.length, 0);   // übertragen
    assert.equal(positions.length, 9);                   // Original bleibt
  });
});

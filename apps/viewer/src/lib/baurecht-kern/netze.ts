/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V2: Netze für das Messen im Kern (V2) aus dem schon geladenen geometryResult, als Kopie (der Viewer behält seine Netze;
 * die Kopie wird an den Worker übertragen). Nur, was der Kern liest (LiteNetz, LiteKoordinaten in src/geometrie/lite.ts).
 * Elemente, die nur als GPU-Instanz vorliegen, stehen nicht in meshes: sie werden gezählt und gemeldet, nicht ergänzt.
 */

import type { NetzDaten } from '@/workers/baurecht.worker';

interface Vec3 { x: number; y: number; z: number }
export interface GeometrieQuelle {
  meshes: ReadonlyArray<{ expressId: number; ifcType?: string; positions: Float32Array; indices: Uint32Array; origin?: ArrayLike<number> }>;
  coordinateInfo?: { originShift?: Vec3; wasmRtcOffset?: Vec3 };
  instancedGeometryHashes?: ReadonlyMap<number, unknown>;
}

const v3 = (v?: Vec3) => (v ? { x: v.x, y: v.y, z: v.z } : undefined);

export function netzeAusGeometrie(g: GeometrieQuelle): { daten: NetzDaten; nurInstanziert: number } {
  const netze = g.meshes.map((m) => ({
    expressId: m.expressId,
    ...(m.ifcType ? { ifcType: m.ifcType } : {}),
    positions: m.positions.slice(),
    indices: m.indices.slice(),
    ...(m.origin ? { origin: Array.from(m.origin) } : {}),
  }));
  const k = g.coordinateInfo;
  const koordinaten = { ...(v3(k?.wasmRtcOffset) ? { wasmRtcOffset: v3(k?.wasmRtcOffset) } : {}), ...(v3(k?.originShift) ? { originShift: v3(k?.originShift) } : {}) };
  return { daten: { netze, koordinaten }, nurInstanziert: g.instancedGeometryHashes?.size ?? 0 };
}

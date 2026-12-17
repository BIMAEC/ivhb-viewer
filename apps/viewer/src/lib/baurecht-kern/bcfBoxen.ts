/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** BCF.1: the extent of each element in render space (Y up) from the viewer's meshes; pure (the panel maps GlobalIds to express ids). */

import type { BcfBox } from './bcf';

export type BoxMesh = { expressId: number; positions: ArrayLike<number>; origin?: ArrayLike<number> };

export function boxenAusMeshes(meshes: ReadonlyArray<BoxMesh>): Map<number, BcfBox> {
  const boxen = new Map<number, BcfBox>();
  for (const m of meshes) {
    const b = boxen.get(m.expressId) ?? { x0: Infinity, x1: -Infinity, lo: Infinity, hi: -Infinity, z0: Infinity, z1: -Infinity };
    const o = m.origin ?? [0, 0, 0];
    for (let i = 0; i + 2 < m.positions.length; i += 3) {
      const x = m.positions[i] + o[0], y = m.positions[i + 1] + o[1], z = m.positions[i + 2] + o[2];
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x);
      b.lo = Math.min(b.lo, y); b.hi = Math.max(b.hi, y);
      b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z);
    }
    boxen.set(m.expressId, b);
  }
  return boxen;
}

/**
 * GlobalId → extent: each element with geometry by its own boxes, each building (no mesh of its own) by the union of its
 * elements, so that a Seite (which points to its building) also gets a view.
 */
export function boxVonGuidAus(
  meshes: ReadonlyArray<BoxMesh>,
  guidVon: (expressId: number) => string | undefined,
  gebaeude: ReadonlyArray<{ expressId: number; elementIds: ReadonlySet<number> }>,
): Map<string, BcfBox> {
  const boxen = boxenAusMeshes(meshes);
  const aus = new Map<string, BcfBox>();
  for (const [id, b] of boxen) { const g = guidVon(id); if (g) aus.set(g, b); }
  for (const h of gebaeude) {
    const g = guidVon(h.expressId);
    if (!g || aus.has(g)) continue;
    const eigene = [...h.elementIds].flatMap((e) => { const b = boxen.get(e); return b ? [b] : []; });
    if (eigene.length === 0) continue;
    aus.set(g, eigene.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), lo: Math.min(a.lo, b.lo), hi: Math.max(a.hi, b.hi), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) })));
  }
  return aus;
}

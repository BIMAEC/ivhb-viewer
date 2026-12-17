/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ONT.2 (6.12.2026): the part of gebaeudeMessung.ts that is still called (IvhbRueckmeldung, umgebungAnzeige), unchanged:
 * the Bezugsebene ±0.00 and the IFC classes that are not part of the building envelope. The rest of the building
 * measurement had no caller left and was removed.
 */
import type { MeshData } from '@ifc-lite/geometry';

/** Not part of the building envelope: the site and the room volumes. */
export const FOOTPRINT_EXCLUDE_TYPES: ReadonlySet<string> = new Set(['IfcSite', 'IfcSpace']);

/** IFC classes that form the facade plane. */
const FACADE_WALL_TYPES: ReadonlySet<string> = new Set([
  'IfcWall',
  'IfcWallStandardCase',
  'IfcWallElementedCase',
  'IfcCurtainWall',
]);

// ── Bezugsebene ±0.00 ────────────────────────────────────────────────────────

export interface Bezugsebene {
  /** Render Y of the storey elevation 0. */
  renderY: number;
  /** `nullpunkt`: the IFC origin (the usual case); `geschoss`: derived from the lowest storey's walls. */
  aus: 'nullpunkt' | 'geschoss';
  /** How far the storeys sit above the IFC origin (m), when they do not sit at it. */
  abweichungM: number;
}

/** Up to this much the storeys may sit off the IFC origin before the reference is taken from them (slab thickness, rounding). */
export const BEZUGSEBENE_TOLERANZ_M = 3;

/**
 * The height of «Erdgeschoss ±0.00» in render space. The IFC origin (z = 0) is right for models built at local
 * heights. Models with absolute heights (the building at 466.2 m a.s.l. in its placements) keep the storey
 * `Elevation` attribute at 0: the storeys then sit hundreds of metres above the origin. The reference is then the
 * floor of the lowest storey: the lowest wall vertex of that storey minus its elevation.
 */
export function bestimmeBezugsebene(args: {
  nullpunktRenderY: number;
  storeys: ReadonlyArray<{ elevation: number; elementIds: readonly number[] }>;
  meshes: readonly MeshData[];
}): Bezugsebene {
  const { nullpunktRenderY, meshes } = args;
  const behalte: Bezugsebene = { renderY: nullpunktRenderY, aus: 'nullpunkt', abweichungM: 0 };
  const waende = meshes.filter((m) => FACADE_WALL_TYPES.has(m.ifcType ?? ''));
  if (waende.length === 0) return behalte;
  for (const s of [...args.storeys].sort((a, b) => a.elevation - b.elevation)) {
    const ids = new Set(s.elementIds);
    let minY = Infinity;
    for (const m of waende) {
      if (!ids.has(m.expressId)) continue;
      const oy = m.origin ? m.origin[1] : 0;
      for (let i = 1; i < m.positions.length; i += 3) minY = Math.min(minY, m.positions[i] + oy);
    }
    if (!Number.isFinite(minY)) continue;
    const kandidat = minY - s.elevation;
    const abweichung = kandidat - nullpunktRenderY;
    return Math.abs(abweichung) <= BEZUGSEBENE_TOLERANZ_M ? behalte : { renderY: kandidat, aus: 'geschoss', abweichungM: abweichung };
  }
  return behalte;
}

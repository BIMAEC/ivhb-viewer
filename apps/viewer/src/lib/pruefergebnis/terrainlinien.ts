/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DL.1 (David 25.11.2026): lines on the terrain, display only. The Prüfweg drapes the parcel boundaries and the Abstandslinien
 * onto swissALTI3D 0.5 m (pruefung/tools/dispatcher/linien_terrain.py, method after cs2bim, idibau/cs2bim docs/concepts.md;
 * Schildknecht et al. 2025) and writes one file per parcel with 3D points in LV95/LN02 and a 2 m terrain grid. This module
 * only turns that file into a line list and a mesh in viewer space; the caller supplies the LV95→viewer mapping.
 */

import type { MeshData } from '@ifc-lite/geometry';

export interface Terrainlinie { art: string; id: string; status: string; punkte: Array<[number, number, number | null]> }
export interface Terrainlinien {
  gemeinde: string;
  crs: string;
  quelle: string;
  methode: string;
  linien: Terrainlinie[];
  terrain: { e0: number; n0: number; schritt: number; zeilen: Array<Array<number | null>> };
}

export type Punkt3 = { x: number; y: number; z: number };
/** LV95/LN02 (m) → viewer space; the caller resolves it beforehand (reprojection is async). */
export type Abbildung = (e: number, n: number, h: number) => Punkt3 | undefined;

export function liesTerrainlinien(text: string): Terrainlinien {
  const d = JSON.parse(text);
  if (!Array.isArray(d?.linien) || !d?.terrain?.zeilen) throw new Error('Keine Terrainlinien-Datei.');
  return d;
}

/** Every LV95 point the display needs (line points and terrain grid points with a height), for resolving the mapping in advance. */
export function allePunkte(d: Terrainlinien): Array<[number, number, number]> {
  const p: Array<[number, number, number]> = [];
  for (const l of d.linien) for (const [e, n, h] of l.punkte) if (h !== null) p.push([e, n, h]);
  const { e0, n0, schritt, zeilen } = d.terrain;
  zeilen.forEach((z, j) => z.forEach((h, i) => { if (h !== null) p.push([e0 + i * schritt, n0 + j * schritt, h]); }));
  return p;
}

/** True when (e, n) lies in a grid cell whose four corners have a height, i.e. on the terrain mesh of `terrainMesh`. */
export function imTerrain(d: Terrainlinien, e: number, n: number): boolean {
  const { e0, n0, schritt, zeilen } = d.terrain;
  const i = Math.floor((e - e0) / schritt), j = Math.floor((n - n0) / schritt);
  const ok = (h: number | null | undefined) => h !== null && h !== undefined;
  return ok(zeilen[j]?.[i]) && ok(zeilen[j]?.[i + 1]) && ok(zeilen[j + 1]?.[i]) && ok(zeilen[j + 1]?.[i + 1]);
}

/** Line lists (pairs of points) in viewer space: the own parcel boundary, and everything else (neighbour boundaries,
 *  Abstandslinien). A segment is drawn only where both ends have a height and (Orchestrator 25.11.) both ends lie on the
 *  terrain mesh, so no line hangs in the air beyond it; `heben` lifts the lines a little above the mesh (viewer space, y up). */
export function linienListen(d: Terrainlinien, ab: Abbildung, heben = 0.05): { eigene: Float32Array; andere: Float32Array; segmente: number } {
  const eigene: number[] = [], andere: number[] = [];
  let segmente = 0;
  for (const l of d.linien) {
    const ziel = l.art === 'grenzeEigene' ? eigene : andere;
    for (let k = 0; k + 1 < l.punkte.length; k++) {
      const [ea, na, ha] = l.punkte[k], [eb, nb, hb] = l.punkte[k + 1];
      if (ha === null || hb === null || !imTerrain(d, ea, na) || !imTerrain(d, eb, nb)) continue;
      const a = ab(ea, na, ha), b = ab(eb, nb, hb);
      if (!a || !b) continue;
      ziel.push(a.x, a.y + heben, a.z, b.x, b.y + heben, b.z);
      segmente++;
    }
  }
  return { eigene: new Float32Array(eigene), andere: new Float32Array(andere), segmente };
}

/** Terrain mesh from the grid: two triangles per cell whose four corners all have a height (no tile → hole, not a spike). */
export function terrainMesh(d: Terrainlinien, ab: Abbildung, color: [number, number, number, number], expressId: number): MeshData {
  const { e0, n0, schritt, zeilen } = d.terrain;
  const index = new Map<string, number>();
  const pos: number[] = [];
  const idx: number[] = [];
  const ecke = (i: number, j: number): number | undefined => {
    const h = zeilen[j]?.[i];
    if (h === null || h === undefined) return undefined;
    const k = `${i},${j}`;
    if (!index.has(k)) {
      const p = ab(e0 + i * schritt, n0 + j * schritt, h);
      if (!p) return undefined;
      index.set(k, pos.length / 3);
      pos.push(p.x, p.y, p.z);
    }
    return index.get(k);
  };
  for (let j = 0; j + 1 < zeilen.length; j++) {
    for (let i = 0; i + 1 < zeilen[j].length; i++) {
      if ([zeilen[j][i], zeilen[j][i + 1], zeilen[j + 1]?.[i], zeilen[j + 1]?.[i + 1]].some((h) => h === null || h === undefined)) continue;
      const a = ecke(i, j), b = ecke(i + 1, j), c = ecke(i, j + 1), e = ecke(i + 1, j + 1);
      if (a === undefined || b === undefined || c === undefined || e === undefined) continue;
      idx.push(a, c, b, b, c, e);
    }
  }
  const normals = new Float32Array(pos.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  return { expressId, positions: new Float32Array(pos), normals, indices: new Uint32Array(idx), color };
}

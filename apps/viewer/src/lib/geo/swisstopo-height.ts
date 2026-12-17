/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Terrain height for Swiss LV95 points, for the 3D display (the viewer's own measurement, gebaeudeMessung, is removed with ONT.2).
 *
 * TS.H3 (David 30.11.): the heights come from the same terrain the check measures against — swissALTI3D 0.5 m, newest edition per
 * tile, read through STAC with the code of the Prüfkern (`./swissalti3d`, `terrainRasterStac` / `hoeheImRaster`), interpolated in
 * the same triangles. Before it was the geo.admin.ch `height` REST service (2 m grid, rounded to 0.1 m), measured +4.8 cm above the
 * 0.5 m grid in the median (TS.H1).
 * What the value is and is not:
 *   - Accuracy of swissALTI3D (swisstopo): 0.3–0.5 m (1σ) below 2000 m a.s.l. where LiDAR data exist.
 *   - It is the CURRENT ground. The IVHB "massgebendes Terrain" is the naturally grown ground; where excavations or fills changed
 *     the site, the two differ and the measured height is only a stand-in.
 *   - Switzerland only: outside, `null` (no global fallback model).
 */

import { hoehenLv95, inDerSchweiz, SWISSALTI3D_QUELLE } from './swissalti3d';

export interface Lv95Point {
  e: number;
  n: number;
}

/** Spacing of the sampling grid of the viewer's measurement and the run file (agreed with «IFC zu Graph», 19.11.), metres. The
 *  heights at these nodes come from the 0.5 m terrain. */
export const SWISSTOPO_GRID_M = 2;
/** Documented accuracy to quote next to a value, metres (1σ, LiDAR areas below 2000 m). */
export const SWISSTOPO_ACCURACY_M = 0.5;
export const SWISSTOPO_SOURCE_LABEL = SWISSALTI3D_QUELLE;

export function isInSwitzerlandLv95(p: Lv95Point): boolean {
  return inDerSchweiz(p);
}

/** Terrain heights (m a.s.l., LN02) for LV95 points from swissALTI3D 0.5 m, `null` outside Switzerland or when it does not load. */
export async function queryHeightsLv95(points: readonly Lv95Point[]): Promise<(number | null)[]> {
  return hoehenLv95(points);
}

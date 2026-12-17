/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Builds the Grenzabstand check's terrain-surface overlay mesh from a grid of
 * points already placed in viewer space (`useBaurechtCheck.ts` does the
 * geo work: reading the swissALTI3D 0.5 m raster (TS.H3) and reprojecting each grid point
 * via `reprojectLv95ToPoint`/`projectedPointToViewer`). Pure geometry only —
 * no network, no CRS math — so it stays trivially testable.
 */

import type { MeshData } from '@ifc-lite/geometry';

/**
 * Sentinel express id for the terrain overlay mesh — one mesh, so unlike
 * Space Sketch's `GHOST_ID_BASE` band (0x70000000, used for potentially many
 * simultaneous draft-room ghosts) this is a single fixed id, chosen well
 * clear of that band and of `FederationRegistry.MAX_SAFE_OFFSET` (2e9).
 * `Viewport.tsx`'s `removableOverlayIds` still guards its removal against a
 * real federated model ever colliding with it, same as the ghost band.
 */
export const TERRAIN_OVERLAY_EXPRESS_ID = 0x71000000;

export interface TerrainGridPoint {
  x: number;
  y: number;
  z: number;
}

/**
 * Triangulates a `[row][col]` grid of viewer-space points into one MeshData:
 * two triangles per cell, flat `[0,1,0]` normals (v1 — real slope-following
 * normals are a later polish item, not needed for a semi-transparent ground
 * plane), and a single uniform RGBA colour for the whole surface.
 *
 * `grid` must be rectangular (every row the same length) with at least 2
 * rows and 2 columns — anything smaller has no cells to triangulate and
 * returns an empty mesh (`positions`/`indices` both zero-length) rather than
 * throwing, matching the rest of the Grenzabstand pipeline's "silently
 * produce nothing usable" convention for degenerate input.
 */
export function buildTerrainMeshData(
  grid: TerrainGridPoint[][],
  color: [number, number, number, number],
  expressId: number,
): MeshData {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;

  if (rows < 2 || cols < 2) {
    return {
      expressId,
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      indices: new Uint32Array(0),
      color,
    };
  }

  const positions = new Float32Array(rows * cols * 3);
  const normals = new Float32Array(rows * cols * 3);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = (r * cols + c) * 3;
      const p = grid[r][c];
      positions[i] = p.x;
      positions[i + 1] = p.y;
      positions[i + 2] = p.z;
      normals[i] = 0;
      normals[i + 1] = 1;
      normals[i + 2] = 0;
    }
  }

  const indices = new Uint32Array((rows - 1) * (cols - 1) * 6);
  let ii = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const topLeft = r * cols + c;
      const topRight = topLeft + 1;
      const bottomLeft = topLeft + cols;
      const bottomRight = bottomLeft + 1;
      indices[ii++] = topLeft;
      indices[ii++] = bottomLeft;
      indices[ii++] = topRight;
      indices[ii++] = topRight;
      indices[ii++] = bottomLeft;
      indices[ii++] = bottomRight;
    }
  }

  return { expressId, positions, normals, indices, color };
}

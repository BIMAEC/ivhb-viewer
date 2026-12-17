/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.K1 (D17): aus apps/viewer/src/lib/geo/grenzabstand-geometry.ts in den Kern verschoben, unverändert.
 * Pure 2D geometry primitives for the Grenzabstand (boundary/setback
 * distance) check — no I/O, no React, direct ports of the point-to-segment
 * math used by the standalone ArchiCAD PoC (`pt_seg_dist`/`pt_seg_orth` in
 * `archicad_grenzcheck.py`). The 3D equivalent of the clamped-projection
 * math already exists as `closestPointOnSegment` in
 * `packages/renderer/src/raycaster.ts:261-271`; this is that same idea
 * dropped to 2D, since no 2D point-to-segment distance existed anywhere in
 * the repo.
 */

export type Pt = [number, number];

/** Clamped projection of `p` onto segment `[a, b]`, i.e. the closest point on
 *  the segment (not the infinite line) to `p`. */
export function closestPointOnSegment2D(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return a;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  return [a[0] + t * dx, a[1] + t * dy];
}

/** Shortest distance from `p` to segment `[a, b]`, including its endpoints —
 *  the general-purpose point-to-segment distance (mirrors `pt_seg_dist`). */
export function pointSegmentDistance(p: Pt, a: Pt, b: Pt): number {
  const c = closestPointOnSegment2D(p, a, b);
  return Math.hypot(p[0] - c[0], p[1] - c[1]);
}

/**
 * Orthogonal distance from `p` to segment `[a, b]`, valid ONLY when the foot
 * of the perpendicular actually lands on the segment (`t` in `[0, 1]`) —
 * returns `null` otherwise. This is the fachlich correct definition of a
 * rechtwinklig gemessener Grenzabstand (mirrors `pt_seg_orth`): the shortest
 * distance to an ENDPOINT does not count as "the" boundary distance for that
 * segment.
 */
export function pointSegmentOrthogonalDistance(p: Pt, a: Pt, b: Pt): number | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return null;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq;
  if (t < 0 || t > 1) return null;
  const cx = a[0] + t * dx;
  const cy = a[1] + t * dy;
  return Math.hypot(p[0] - cx, p[1] - cy);
}

/** Consecutive boundary segments of a closed ring. GeoJSON rings repeat the
 *  first point at the end — dropped before pairing, matching
 *  `ring_boundary_segments` in the Python PoC. */
export function ringToSegments(ring: Pt[]): [Pt, Pt][] {
  const pts = ring.length >= 2 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
    ? ring.slice(0, -1)
    : ring;
  const n = pts.length;
  return pts.map((p, i) => [p, pts[(i + 1) % n]] as [Pt, Pt]);
}

/** TS.K1: konvexe Hülle wie apps/viewer/src/lib/wall-rects-from-meshes.ts convexHull (Andrew, CCW), für den Umriss der CLI. */
export function convexHull(pts: Pt[]): Pt[] {
  const uniq = [...new Map(pts.map((p) => [`${p[0].toFixed(5)},${p[1].toFixed(5)}`, p])).values()]
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (uniq.length < 3) return uniq;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const p of uniq) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = uniq.length - 1; i >= 0; i--) {
    const p = uniq[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

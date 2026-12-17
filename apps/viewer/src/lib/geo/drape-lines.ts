/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Drapes line segments over a terrain made of triangles: each segment is split
 * where it crosses a triangle edge, and every piece lies exactly on its triangle.
 *
 * Any metric frame with a horizontal plan (x, y) and a height z works, for
 * example EPSG:2056 eastings and northings with LN02 heights. Lines and terrain
 * must share the frame. No dependencies, no network, no rendering.
 */

/** Flat list of segments, 6 numbers each: x0, y0, z0, x1, y1, z1. */
export type Segments = ArrayLike<number>;
/** Flat list of triangles, 9 numbers each: three corners x, y, z. */
export type Triangles = Float64Array;

/** The part of a segment over one triangle: `t` in [0, 1] along the segment, heights at both ends (linear between). */
export interface DrapedPiece { t0: number; t1: number; z0: number; z1: number }

/** Pieces shorter than this (metres in plan) are dropped: a segment that only touches a corner. */
export const MIN_PIECE = 1e-6;

/** Triangles with a uniform plan grid, so a segment is tested against nearby triangles only. */
export interface Terrain {
  readonly triangles: Triangles;
  /** Triangles (by index) whose plan box may touch the given box. */
  near(x0: number, y0: number, x1: number, y1: number): Iterable<number>;
}

/** Index triangles for draping. Vertical and degenerate triangles have no height and are ignored. */
export function indexTerrain(triangles: Triangles): Terrain {
  const n = Math.floor(triangles.length / 9);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n * 9; i += 3) {
    minX = Math.min(minX, triangles[i]); maxX = Math.max(maxX, triangles[i]);
    minY = Math.min(minY, triangles[i + 1]); maxY = Math.max(maxY, triangles[i + 1]);
  }
  const side = Math.max(1, Math.min(512, Math.ceil(Math.sqrt(n / 2))));
  const sizeX = (maxX - minX) / side || 1, sizeY = (maxY - minY) / side || 1;
  const cell = (v: number, min: number, size: number) => Math.min(side - 1, Math.max(0, Math.floor((v - min) / size)));
  const cells = new Map<number, number[]>();
  const eachCell = (x0: number, y0: number, x1: number, y1: number, visit: (key: number) => void) => {
    const cx1 = cell(x1, minX, sizeX), cy1 = cell(y1, minY, sizeY);
    for (let cx = cell(x0, minX, sizeX); cx <= cx1; cx++) {
      for (let cy = cell(y0, minY, sizeY); cy <= cy1; cy++) visit(cx * side + cy);
    }
  };
  for (let k = 0; k < n; k++) {
    const [ax, ay, , bx, by, , cx, cy] = triangles.subarray(k * 9, k * 9 + 9);
    if (Math.abs((by - cy) * (ax - cx) + (cx - bx) * (ay - cy)) < 1e-12) continue;
    eachCell(Math.min(ax, bx, cx), Math.min(ay, by, cy), Math.max(ax, bx, cx), Math.max(ay, by, cy), (key) => {
      const list = cells.get(key);
      if (list) list.push(k); else cells.set(key, [k]);
    });
  }
  return {
    triangles,
    near(x0, y0, x1, y1) {
      const found = new Set<number>();
      if (n && x1 >= minX && x0 <= maxX && y1 >= minY && y0 <= maxY) {
        eachCell(x0, y0, x1, y1, (key) => { for (const k of cells.get(key) ?? []) found.add(k); });
      }
      return found;
    },
  };
}

/** Every piece of segment `s` over a triangle of `terrain`, unsorted; overlapping triangles give overlapping pieces. */
export function piecesOver(s: Segments, terrain: Terrain): DrapedPiece[] {
  const [ax, ay, bx, by] = [s[0], s[1], s[3], s[4]], length = Math.hypot(bx - ax, by - ay), out: DrapedPiece[] = [];
  const [x0, x1, y0, y1] = [Math.min(ax, bx), Math.max(ax, bx), Math.min(ay, by), Math.max(ay, by)];
  for (const k of terrain.near(x0, y0, x1, y1)) {
    const [Ax, Ay, Az, Bx, By, Bz, Cx, Cy, Cz] = terrain.triangles.subarray(k * 9, k * 9 + 9);
    if (Math.max(Ax, Bx, Cx) < x0 || Math.min(Ax, Bx, Cx) > x1 || Math.max(Ay, By, Cy) < y0 || Math.min(Ay, By, Cy) > y1) continue;
    const den = (By - Cy) * (Ax - Cx) + (Cx - Bx) * (Ay - Cy);
    const weights = (x: number, y: number) => {
      const u = ((By - Cy) * (x - Cx) + (Cx - Bx) * (y - Cy)) / den, v = ((Cy - Ay) * (x - Cx) + (Ax - Cx) * (y - Cy)) / den;
      return [u, v, 1 - u - v];
    };
    const g0 = weights(ax, ay), g1 = weights(bx, by);
    let t0 = 0, t1 = 1;
    for (let i = 0; i < 3 && t0 <= t1; i++) {   // each weight is linear in t: keep the part where it is >= 0
      const a = g0[i] + 1e-9, slope = g1[i] - g0[i];
      if (a < 0 && a + slope < 0) t1 = -1;
      else if (a < 0) t0 = Math.max(t0, -a / slope);
      else if (a + slope < 0) t1 = Math.min(t1, -a / slope);
    }
    if ((t1 - t0) * length < MIN_PIECE) continue;
    const z = (t: number) => (g0[0] + t * (g1[0] - g0[0])) * Az + (g0[1] + t * (g1[1] - g0[1])) * Bz + (g0[2] + t * (g1[2] - g0[2])) * Cz;
    out.push({ t0, t1, z0: z(t0), z1: z(t1) });
  }
  return out;
}

const heightAt = (p: DrapedPiece, t: number) => p.z0 + ((t - p.t0) / (p.t1 - p.t0)) * (p.z1 - p.z0);

/** The draped segment: ordered pieces without overlap. Where triangles overlap, the highest counts, so the line stays visible. No terrain, no piece. */
export function drapeSegment(s: Segments, terrain: Terrain): DrapedPiece[] {
  const length = Math.hypot(s[3] - s[0], s[4] - s[1]), out: DrapedPiece[] = [];
  const pieces = piecesOver(s, terrain);
  let t0 = 0;
  for (const t1 of pieces.flatMap((p) => [p.t0, p.t1]).sort((a, b) => a - b)) {
    if ((t1 - t0) * length < MIN_PIECE) continue;
    const mid = (t0 + t1) / 2, over = pieces.filter((p) => p.t0 < mid && mid < p.t1), z = (t: number) => Math.max(...over.map((p) => heightAt(p, t)));
    if (over.length) out.push({ t0, t1, z0: z(t0), z1: z(t1) });
    t0 = t1;
  }
  return out;
}

export interface DrapeOptions {
  /** Draw this much above the terrain (metres), so lines and surface do not flicker. Default 0. */
  lift?: number;
  /** Where there is no terrain: keep the segment's own height (`keep`, the default) or leave the piece out (`drop`). */
  outside?: 'keep' | 'drop';
  /** Another surface that would hide the lines (a model's own ground): where it is higher, the drawn line lies `lift` above it. */
  occluder?: Terrain;
  /** Do not drape: segments keep their own height; only `occluder` applies. */
  flat?: boolean;
}

export interface DrapeResult {
  /** Drawn segments, 6 numbers each. */
  segments: number[];
  /** Plan length of the input, and of the part over the terrain (metres). */
  length: number;
  lengthOnTerrain: number;
  /** Largest drawn height above the terrain. */
  maxLift: number;
}

export function drapeLines(lines: Segments, terrain: Terrain, options: DrapeOptions = {}): DrapeResult {
  const { lift = 0, outside = 'keep', occluder, flat = false } = options;
  const r: DrapeResult = { segments: [], length: 0, lengthOnTerrain: 0, maxLift: 0 };
  for (let o = 0; o + 5 < lines.length; o += 6) {
    const s = [lines[o], lines[o + 1], lines[o + 2], lines[o + 3], lines[o + 4], lines[o + 5]];
    const [ax, ay, az, bx, by, bz] = s, length = Math.hypot(bx - ax, by - ay);
    r.length += length;
    const on = flat ? [] : drapeSegment(s, terrain), above = occluder ? piecesOver(s, occluder) : [];
    r.lengthOnTerrain += on.reduce((sum, p) => sum + (p.t1 - p.t0) * length, 0);
    const cuts = [0, 1, ...on.flatMap((p) => [p.t0, p.t1]), ...above.flatMap((p) => [p.t0, p.t1])].sort((a, b) => a - b);
    let t0 = 0;
    for (const t1 of cuts) {
      if ((t1 - t0) * length < MIN_PIECE) continue;
      const mid = (t0 + t1) / 2, inside = (p: DrapedPiece) => p.t0 < mid && mid < p.t1;
      const p = on.find(inside), over = above.filter(inside);
      if (p || flat || outside === 'keep') {
        const z = (t: number) => {
          const own = p ? heightAt(p, t) : az + t * (bz - az);
          const drawn = Math.max(p ? own + lift : own, ...over.map((q) => heightAt(q, t) + lift));
          if (p) r.maxLift = Math.max(r.maxLift, drawn - own);
          return drawn;
        };
        r.segments.push(ax + t0 * (bx - ax), ay + t0 * (by - ay), z(t0), ax + t1 * (bx - ax), ay + t1 * (by - ay), z(t1));
      }
      t0 = t1;
    }
  }
  return r;
}

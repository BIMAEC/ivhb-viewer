/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Höhenraster und überdeckte Teile, übernommen aus einem Prototyp (reports/drafts/ts1/ueberdeckt.ts, dort Bit für Bit gegen
// baukasten.op_hoehenraster, _rastere, op_rastermaske, op_ueberdeckte_teile geprüft). Neu: zellenPolygone (Ringe zu Polygonen).

export interface Raster { oben: Float64Array; boden: Float64Array; e0: number; n0: number; zelle: number; nx: number; ny: number }
export type BodenFn = (e: number, n: number) => number;

/** Terrain wie geo3d._boden: linear im Dreieck, ausserhalb kein Wert. Dreiecke T (k*9), Gitter zum Suchen. */
export function boden(T: Float64Array): BodenFn {
  const m = T.length / 9;
  let e0 = Infinity, n0 = Infinity, e1 = -Infinity, n1 = -Infinity;
  for (let i = 0; i < T.length; i += 3) { e0 = Math.min(e0, T[i]); e1 = Math.max(e1, T[i]); n0 = Math.min(n0, T[i + 1]); n1 = Math.max(n1, T[i + 1]); }
  const w = Math.max((e1 - e0) / 64, (n1 - n0) / 64, 1e-6), gx = Math.floor((e1 - e0) / w) + 1, gy = Math.floor((n1 - n0) / w) + 1;
  const zellen: number[][] = Array.from({ length: gx * gy }, () => []);
  for (let t = 0; t < m; t++) {
    const o = t * 9;
    const a = Math.min(T[o], T[o + 3], T[o + 6]), b = Math.max(T[o], T[o + 3], T[o + 6]);
    const c = Math.min(T[o + 1], T[o + 4], T[o + 7]), d = Math.max(T[o + 1], T[o + 4], T[o + 7]);
    for (let j = Math.floor((c - n0) / w); j <= Math.floor((d - n0) / w); j++)
      for (let i = Math.floor((a - e0) / w); i <= Math.floor((b - e0) / w); i++) zellen[j * gx + i].push(t);
  }
  return (e, n) => {
    const i = Math.floor((e - e0) / w), j = Math.floor((n - n0) / w);
    if (i >= 0 && j >= 0 && i < gx && j < gy) {
      for (const t of zellen[j * gx + i]) {
        const o = t * 9;
        const ax = T[o], ay = T[o + 1], bx = T[o + 3], by = T[o + 4], cx = T[o + 6], cy = T[o + 7];
        const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (det === 0) continue;
        const l1 = ((by - cy) * (e - cx) + (cx - bx) * (n - cy)) / det;
        const l2 = ((cy - ay) * (e - cx) + (ax - cx) * (n - cy)) / det;
        const l3 = 1 - l1 - l2;
        if (l1 >= -1e-12 && l2 >= -1e-12 && l3 >= -1e-12) return l1 * T[o + 2] + l2 * T[o + 5] + l3 * T[o + 8];
      }
    }
    throw new Error(TERRAIN_DECKT_NICHT);
  };
}

export function zj(r: Raster, n: number) { return Math.min(Math.max(Math.floor((n - r.n0) / r.zelle), 0), r.ny - 1); }
export function zi(r: Raster, e: number) { return Math.min(Math.max(Math.floor((e - r.e0) / r.zelle), 0), r.nx - 1); }

/** baukasten._rastere: hoehe=true hebt ziel auf die höchste Stelle an den Zellmitten, sonst 1 an Mitten und Kanten. */
export function rastere(T: Float64Array, r: Raster, bf: BodenFn, ziel: Float64Array | Uint8Array, hoehe: boolean) {
  const m = T.length / 9, nx = r.nx, z = r.zelle;
  for (let t = 0; t < m; t++) {
    const o = t * 9;
    const ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8];
    const se = (ax + bx + cx) / 3, sn = (ay + by + cy) / 3; // T.mean(1): (a+b+c)/3
    if (!(Math.max(az, bz, cz) > bf(se, sn))) continue;
    if (!hoehe) {
      const K = [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]];
      for (const [x0, y0, x1, y1] of K) {
        const st = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (z * 0.5)));
        for (let k = 0; k <= st; k++) {
          const f = k / st;
          ziel[zj(r, y0 + (y1 - y0) * f) * nx + zi(r, x0 + (x1 - x0) * f)] = 1;
        }
      }
    }
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(det) < 1e-9) continue;
    const j0 = zj(r, Math.min(ay, by, cy)), j1 = zj(r, Math.max(ay, by, cy));
    const i0 = zi(r, Math.min(ax, bx, cx)), i1 = zi(r, Math.max(ax, bx, cx));
    for (let j = j0; j <= j1; j++) {
      const pn = r.n0 + (j + 0.5) * z;
      for (let i = i0; i <= i1; i++) {
        const pe = r.e0 + (i + 0.5) * z;
        const l1 = ((by - cy) * (pe - cx) + (cx - bx) * (pn - cy)) / det;
        const l2 = ((cy - ay) * (pe - cx) + (ax - cx) * (pn - cy)) / det;
        const l3 = 1 - l1 - l2;
        if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) {
          const k = j * nx + i;
          if (hoehe) { const h = l1 * az + l2 * bz + l3 * cz; if (h > ziel[k]) ziel[k] = h; } else ziel[k] = 1;
        }
      }
    }
  }
}

export function hoehenraster(T: Float64Array, bf: BodenFn, zmin: number, zmax: number, nmax: number): Raster | null {
  let e0 = Infinity, e1 = -Infinity, n0 = Infinity, n1 = -Infinity, k = 0;
  for (let v = 0; v < T.length; v += 3) {
    if (T[v + 2] > bf(T[v], T[v + 1])) {
      k++;
      e0 = Math.min(e0, T[v]); e1 = Math.max(e1, T[v]); n0 = Math.min(n0, T[v + 1]); n1 = Math.max(n1, T[v + 1]);
    }
  }
  if (k === 0) return null;
  const zelle = Math.min(zmax, Math.max(zmin, Math.max(Math.max(e1 - e0, 1e-6), Math.max(n1 - n0, 1e-6)) / nmax));
  const nx = Math.max(1, Math.ceil((e1 - e0) / zelle) + 1), ny = Math.max(1, Math.ceil((n1 - n0) / zelle) + 1);
  const b = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) b[j * nx + i] = bf(e0 + (i + 0.5) * zelle, n0 + (j + 0.5) * zelle);
  const r: Raster = { oben: Float64Array.from(b), boden: b, e0, n0, zelle, nx, ny };
  rastere(T, r, bf, r.oben, true);
  return r;
}

export function rastermaske(T: Float64Array, r: Raster, bf: BodenFn): Uint8Array | null {
  const m = new Uint8Array(r.nx * r.ny);
  rastere(T, r, bf, m, false);
  return m.some((x) => x) ? m : null;
}

/** op_ueberdeckte_teile: Teile (4 Nachbarn, Nummern in Rasterfolge wie scipy.ndimage.label), Randkanten und davon an der Maske. */
export function ueberdeckteTeile(r: Raster, maske: Uint8Array) {
  const { nx, ny } = r, N = nx * ny;
  const ueber = new Uint8Array(N), frei = new Uint8Array(N), nr = new Int32Array(N);
  for (let k = 0; k < N; k++) { ueber[k] = r.oben[k] - r.boden[k] > 0 ? 1 : 0; frei[k] = ueber[k] && !maske[k] ? 1 : 0; }
  // ndimage.label: zwei Durchgänge mit Äquivalenzen, danach Nummern nach dem ersten Auftreten in Rasterfolge
  const eltern: number[] = [0];
  const wurzel = (a: number) => { while (eltern[a] !== a) a = eltern[a] = eltern[eltern[a]]; return a; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (!frei[k]) continue;
    const l = i > 0 && frei[k - 1] ? nr[k - 1] : 0, o = j > 0 && frei[k - nx] ? nr[k - nx] : 0;
    if (!l && !o) { eltern.push(eltern.length); nr[k] = eltern.length - 1; }
    else if (l && o) { const a = wurzel(l), b = wurzel(o); nr[k] = Math.min(a, b); eltern[Math.max(a, b)] = Math.min(a, b); }
    else nr[k] = l || o;
  }
  const neu = new Int32Array(eltern.length);
  let n = 0;
  for (let k = 0; k < N; k++) if (nr[k]) { const w = wurzel(nr[k]); if (!neu[w]) neu[w] = ++n; nr[k] = neu[w]; }
  const kanten = new Float64Array(n + 1), an = new Float64Array(n + 1);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (!frei[k]) continue;
    for (const [dj, di] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const jj = j + dj, ii = i + di, aus = jj < 0 || ii < 0 || jj >= ny || ii >= nx;
      const kk = jj * nx + ii, nbM = !aus && maske[kk] !== 0, nbU = !aus && ueber[kk] === 1;
      if (aus || nbM || !nbU) kanten[nr[k]]++;
      if (nbM) an[nr[k]]++;
    }
  }
  return { nr, n, kanten, an };
}

/** Umriss der Zellen eines Teils als Ringe (Kanten zwischen Teil und Nicht-Teil, gerade Stücke zusammengelegt). */
export function zellenRinge(r: Raster, nr: Int32Array, teil: number): number[][][] {
  const { nx, ny, e0, n0, zelle } = r;
  const drin = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && nr[j * nx + i] === teil;
  const nach = new Map<string, [number, number][]>(); // gerichtete Kanten, Teil links (gegen den Uhrzeigersinn)
  const add = (a: [number, number], b: [number, number]) => { const s = a.join(); (nach.get(s) ?? nach.set(s, []).get(s)!).push(b); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!drin(i, j)) continue;
    if (!drin(i, j - 1)) add([i, j], [i + 1, j]);
    if (!drin(i + 1, j)) add([i + 1, j], [i + 1, j + 1]);
    if (!drin(i, j + 1)) add([i + 1, j + 1], [i, j + 1]);
    if (!drin(i - 1, j)) add([i, j + 1], [i, j]);
  }
  const ringe: number[][][] = [];
  for (const [s0, z0] of nach) {
    while (z0.length) {
      const start = s0.split(',').map(Number) as [number, number];
      const ring: [number, number][] = [start];
      let p = z0.pop()!;
      while (p.join() !== s0) { ring.push(p); const z = nach.get(p.join())!; p = z.pop()!; }
      const k = ring.filter((q, x) => { // Ecken nur, wo die Richtung wechselt
        const a = ring[(x - 1 + ring.length) % ring.length], b = ring[(x + 1) % ring.length];
        return (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]) !== 0;
      });
      ringe.push(k.map(([i, j]) => [e0 + i * zelle, n0 + j * zelle]));
    }
  }
  return ringe;
}

/** baukasten.zellen_polygon: die Zellen eines Teils als Polygone (äussere Ringe gegen den Uhrzeigersinn, Löcher im Uhrzeigersinn
 *  dem umgebenden äusseren Ring zugeordnet). */
export function zellenPolygone(r: Raster, nr: Int32Array, teil: number): number[][][][] {
  const ringe = zellenRinge(r, nr, teil).map((q) => [...q, q[0]]);
  const fl = (q: number[][]) => { let s = 0; const [x0, y0] = q[0]; for (let i = 0; i + 1 < q.length; i++) s += (q[i][0] - x0) * (q[i + 1][1] - y0) - (q[i + 1][0] - x0) * (q[i][1] - y0); return s / 2; };
  const aussen = ringe.filter((q) => fl(q) > 0).map((q) => [q]);
  for (const h of ringe.filter((q) => fl(q) < 0)) {
    // Loch: in welchem äusseren Ring liegt ein Punkt eine Viertelzelle neben seiner ersten Kante (im Teil, nicht im Loch)
    const [a, b] = [h[0], h[1]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, s = r.zelle * 0.25 / L; // links der Kante = im Teil
    const p = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * s, (a[1] + b[1]) / 2 + (b[0] - a[0]) * s];
    const drin = (q: number[][]) => { let c = false; for (let i = 0; i + 1 < q.length; i++) { const [u, v] = [q[i], q[i + 1]]; if ((u[1] > p[1]) !== (v[1] > p[1]) && p[0] < u[0] + (p[1] - u[1]) * (v[0] - u[0]) / (v[1] - u[1])) c = !c; } return c; };
    const kand = aussen.filter((P) => drin(P[0])).sort((x, y) => fl(x[0]) - fl(y[0]));
    (kand[0] ?? aussen[0]).push(h);
  }
  return aussen;
}

// ---------------------------------------------------------------------------- TS.M: lotrechte Strahlen und Terrain-TIN

/** baukasten._nz: |n_z| je Dreieck (0 bei entarteten Dreiecken). */
export function nzVon(T: Float64Array): Float64Array {
  const m = T.length / 9, out = new Float64Array(m);
  for (let t = 0; t < m; t++) {
    const o = t * 9;
    const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2];
    const vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ln = Math.sqrt(nx * nx + ny * ny + nz * nz); // np.linalg.norm
    out[t] = ln > 0 ? Math.abs(nz) / ln : 0;
  }
  return out;
}

/** Ein Dreieck t aus T gegen (e, n), Formeln wie baukasten._baryz (Toleranz −1e-7); NaN, wenn der Strahl es nicht trifft. */
export function baryEins(T: Float64Array, t: number, e: number, n: number): number {
  const o = t * 9, ax = T[o], ay = T[o + 1];
  const v0x = T[o + 3] - ax, v0y = T[o + 4] - ay, v1x = T[o + 6] - ax, v1y = T[o + 7] - ay, v2x = e - ax, v2y = n - ay;
  const d00 = v0x * v0x + v0y * v0y, d01 = v0x * v1x + v0y * v1y, d11 = v1x * v1x + v1y * v1y;
  const d20 = v2x * v0x + v2y * v0y, d21 = v2x * v1x + v2y * v1y;
  const den = d00 * d11 - d01 * d01;
  if (!(Math.abs(den) > 1e-12)) return NaN;
  const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den, u = 1 - v - w;
  if (!(u >= -1e-7 && v >= -1e-7 && w >= -1e-7)) return NaN;
  return u * T[o + 2] + v * T[o + 5] + w * T[o + 8];
}

/** Dreiecke mit Gitter zum Suchen; `treffer(e, n)` gibt die Indizes der Dreiecke (aufsteigend), die der Strahl treffen kann. */
export class Suchgitter {
  readonly T: Float64Array;
  private e0 = Infinity; private n0 = Infinity; private w = 1; private gx = 1; private gy = 1;
  private zellen: Int32Array[] = [];
  constructor(T: Float64Array, rand = 1e-3) {
    this.T = T;
    const m = T.length / 9;
    let e1 = -Infinity, n1 = -Infinity;
    for (let i = 0; i < T.length; i += 3) { this.e0 = Math.min(this.e0, T[i]); e1 = Math.max(e1, T[i]); this.n0 = Math.min(this.n0, T[i + 1]); n1 = Math.max(n1, T[i + 1]); }
    if (!m) return;
    this.e0 -= rand; this.n0 -= rand; e1 += rand; n1 += rand;
    const k = Math.max(1, Math.ceil(Math.sqrt(m / 2)));
    this.w = Math.max((e1 - this.e0) / k, (n1 - this.n0) / k, 1e-6);
    this.gx = Math.floor((e1 - this.e0) / this.w) + 1; this.gy = Math.floor((n1 - this.n0) / this.w) + 1;
    const L: number[][] = Array.from({ length: this.gx * this.gy }, () => []);
    for (let t = 0; t < m; t++) {
      const o = t * 9;
      const a = Math.min(T[o], T[o + 3], T[o + 6]) - rand, b = Math.max(T[o], T[o + 3], T[o + 6]) + rand;
      const c = Math.min(T[o + 1], T[o + 4], T[o + 7]) - rand, d = Math.max(T[o + 1], T[o + 4], T[o + 7]) + rand;
      for (let j = this.zj(c); j <= this.zj(d); j++) for (let i = this.zi(a); i <= this.zi(b); i++) L[j * this.gx + i].push(t);
    }
    this.zellen = L.map((x) => Int32Array.from(x));
  }
  private zi(e: number) { return Math.min(this.gx - 1, Math.max(0, Math.floor((e - this.e0) / this.w))); }
  private zj(n: number) { return Math.min(this.gy - 1, Math.max(0, Math.floor((n - this.n0) / this.w))); }
  treffer(e: number, n: number): Int32Array {
    if (!this.zellen.length) return new Int32Array(0);
    const i = Math.floor((e - this.e0) / this.w), j = Math.floor((n - this.n0) / this.w);
    if (i < 0 || j < 0 || i >= this.gx || j >= this.gy) return new Int32Array(0);
    return this.zellen[j * this.gx + i];
  }
  /** DK.2: alle Dreiecke aus den Zellen, die das Quadrat ±tol um den Punkt berühren (ohne Doppel). */
  trefferUm(e: number, n: number, tol: number): number[] {
    if (!this.zellen.length) return [];
    const i0 = Math.max(0, Math.floor((e - tol - this.e0) / this.w)), i1 = Math.min(this.gx - 1, Math.floor((e + tol - this.e0) / this.w));
    const j0 = Math.max(0, Math.floor((n - tol - this.n0) / this.w)), j1 = Math.min(this.gy - 1, Math.floor((n + tol - this.n0) / this.w));
    const s = new Set<number>();
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const t of this.zellen[j * this.gx + i]) s.add(t);
    return [...s];
  }
  /** Höhen aller getroffenen Dreiecke (wie _baryz: in Dreiecksfolge). */
  hoehen(e: number, n: number): number[] {
    const out: number[] = [];
    for (const t of this.treffer(e, n)) { const z = baryEins(this.T, t, e, n); if (z === z) out.push(z); }
    return out;
  }
  /** Höhen mit Dreiecksnummer. */
  hoehenMit(e: number, n: number): [number, number][] {
    const out: [number, number][] = [];
    for (const t of this.treffer(e, n)) { const z = baryEins(this.T, t, e, n); if (z === z) out.push([z, t]); }
    return out;
  }
}

/** Ein Punkt in keinem Dreieck hat keine Höhe; der Fehler lässt den Wert der
 *  geo3d-Funktion ungebunden (wie in Python). */
export const TERRAIN_DECKT_NICHT = 'geo3d: Terrain deckt den Punkt nicht';

/** geo3d._TerrainTIN: Höhe = erstes Dreieck des Literals, das der Strahl trifft (_baryz), sonst keine. */
export class TerrainTIN {
  readonly S: Suchgitter;
  constructor(T: Float64Array) { this.S = new Suchgitter(T); }
  /** NaN in keinem Dreieck */
  hoeheOderNaN(e: number, n: number): number {
    for (const t of this.S.treffer(e, n)) { const z = baryEins(this.S.T, t, e, n); if (z === z) return z; }
    return NaN;
  }
  hoehe(e: number, n: number): number {
    const z = this.hoeheOderNaN(e, n);
    if (z !== z) throw new Error(TERRAIN_DECKT_NICHT);
    return z;
  }
}

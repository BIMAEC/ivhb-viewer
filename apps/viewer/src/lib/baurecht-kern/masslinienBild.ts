/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DAR.3: how the dimension lines are drawn over the canvas (IvhbRueckmeldung, `Masslinien3D`). Display only.
 * - Occlusion (A3): the lines are drawn over the 3D view, so the building does not hide them; a line on the terrain behind the house
 *   seemed to lie on the roof. A piece of a line that the building hides from the eye is drawn faint and dashed. Only the building
 *   hides (walls, slabs, roofs ...), not the terrain: the lines lie on it and stay visible there; doors, windows and other small parts
 *   do not hide either.
 * - Labels (A2): labels that overlap are moved apart, the line keeps its place.
 */

/** Triangles in viewer space (y up): per triangle three corners x, y, z; with the box of each part to skip it fast. */
export interface Verdecker { teile: Array<{ min: [number, number, number]; max: [number, number, number]; dreiecke: Float64Array }> }
export interface P3 { x: number; y: number; z: number }

/** Parts that do not hide a line: no building surface (Site, spaces, openings), or small and open (doors, windows, railings ...). */
export const NICHT_VERDECKEND = new Set([
  'IfcSite', 'IfcSpace', 'IfcOpeningElement', 'IfcDoor', 'IfcWindow', 'IfcRailing', 'IfcStair', 'IfcStairFlight', 'IfcRamp', 'IfcRampFlight',
  'IfcFurnishingElement', 'IfcFurniture', 'IfcAnnotation', 'IfcGrid', 'IfcVirtualElement', 'IfcGeographicElement', 'IfcSystemFurnitureElement',
]);

/** The hiding parts of the meshes (viewer space = positions + origin, as the lines). */
export function verdeckerAus(meshes: ReadonlyArray<{ ifcType?: string; positions: ArrayLike<number>; indices: ArrayLike<number>; origin?: ArrayLike<number>; color?: ArrayLike<number> }>): Verdecker {
  const teile: Verdecker['teile'] = [];
  for (const m of meshes) {
    if (m.ifcType && NICHT_VERDECKEND.has(m.ifcType)) continue;
    if (m.color && (m.color[3] ?? 1) < 0.5) continue;   // see-through
    const n = m.indices.length;
    if (n < 3) continue;
    const d = new Float64Array(n * 3);
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < n * 3; k++) {
      const a = k % 3, v = m.positions[m.indices[(k - a) / 3] * 3 + a] + (m.origin?.[a] ?? 0);
      d[k] = v;
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
    teile.push({ min, max, dreiecke: d });
  }
  return { teile };
}

/** Ray o + t·r, 0 ≤ t ≤ tMax, against a box (slabs). */
function trifftKasten(o: P3, r: P3, tMax: number, min: readonly number[], max: readonly number[]): boolean {
  let t0 = 0, t1 = tMax;
  const oo = [o.x, o.y, o.z], rr = [r.x, r.y, r.z];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(rr[a]) < 1e-12) { if (oo[a] < min[a] || oo[a] > max[a]) return false; continue; }
    let u = (min[a] - oo[a]) / rr[a], v = (max[a] - oo[a]) / rr[a];
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

/** Möller–Trumbore: does the ray hit the triangle at 0 < t < tMax? */
function trifftDreieck(o: P3, r: P3, tMax: number, d: Float64Array, i: number): boolean {
  const e1x = d[i + 3] - d[i], e1y = d[i + 4] - d[i + 1], e1z = d[i + 5] - d[i + 2];
  const e2x = d[i + 6] - d[i], e2y = d[i + 7] - d[i + 1], e2z = d[i + 8] - d[i + 2];
  const px = r.y * e2z - r.z * e2y, py = r.z * e2x - r.x * e2z, pz = r.x * e2y - r.y * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return false;
  const inv = 1 / det, sx = o.x - d[i], sy = o.y - d[i + 1], sz = o.z - d[i + 2];
  const u = (sx * px + sy * py + sz * pz) * inv;
  if (u < 0 || u > 1) return false;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = (r.x * qx + r.y * qy + r.z * qz) * inv;
  if (v < 0 || u + v > 1) return false;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t > 1e-6 && t < tMax;
}

/** Spare: a line on a surface (a facade) is not hidden by that surface; only what lies more than this in front of the point hides. */
export const VERDECKT_AB_M = 0.3;

/**
 * Is the point hidden from the eye? `auge`: the camera; with `richtung` (orthographic view) the rays are parallel to it and start far
 * in front of the point.
 */
export function verdeckt(v: Verdecker, punkt: P3, auge: P3, richtung?: P3): boolean {
  const o = richtung ? { x: punkt.x - richtung.x * 1e4, y: punkt.y - richtung.y * 1e4, z: punkt.z - richtung.z * 1e4 } : auge;
  const dx = punkt.x - o.x, dy = punkt.y - o.y, dz = punkt.z - o.z, l = Math.hypot(dx, dy, dz);
  if (l <= VERDECKT_AB_M) return false;
  const r = { x: dx / l, y: dy / l, z: dz / l }, tMax = l - VERDECKT_AB_M;
  for (const t of v.teile) {
    if (!trifftKasten(o, r, tMax, t.min, t.max)) continue;
    for (let i = 0; i < t.dreiecke.length; i += 9) if (trifftDreieck(o, r, tMax, t.dreiecke, i)) return true;
  }
  return false;
}

/**
 * David 18.12.: eine Bodenfläche (Grenzabstand, Streifen ...) in Zellen: wo das Gebäude sie vom Auge verdeckt, soll sie blasser sein.
 * Gibt die Streifen der Zellen zurück, die man sieht (Ecken im Raum); undefined, wenn keine Zelle verdeckt ist. Auch Zellen ausserhalb
 * des Rings werden geprüft: der Rand der Fläche liegt in Randzellen.
 */
export function sichtStreifen(v: Verdecker, ringe: ReadonlyArray<ReadonlyArray<P3>>, auge: P3, richtung?: P3, n = 20): P3[][] | undefined {
  const pts = ringe.flat();
  if (pts.length < 3) return undefined;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  // eine Linie (Fassadenlinie) ist ein flacher Ring: das Feld um sie herum wenigstens 0,6 m breit
  if (x1 - x0 < 0.6) { const m = (x0 + x1) / 2; x0 = m - 0.3; x1 = m + 0.3; }
  if (z1 - z0 < 0.6) { const m = (z0 + z1) / 2; z0 = m - 0.3; z1 = m + 0.3; }
  const dx = (x1 - x0) / n, dz = (z1 - z0) / n;
  if (!(dx > 0 && dz > 0)) return undefined;
  const hoehe = (x: number, z: number) => { let b = pts[0]!, d = Infinity; for (const p of pts) { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; b = p; } } return b.y; };
  const drin = (x: number, z: number) => {
    let in_ = false;
    for (const r of ringe) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i]!, b = r[j]!;
      if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) in_ = !in_;
    }
    return in_;
  };
  const streifen: P3[][] = [];
  let versteckt = 0;
  for (let j = 0; j < n; j++) {
    const z = z0 + (j + 0.5) * dz;
    let start = -1;
    for (let i = 0; i <= n; i++) {
      let sicht = false;
      if (i < n) {
        const x = x0 + (i + 0.5) * dx;
        sicht = true;
        if (verdeckt(v, { x, y: hoehe(x, z) + 0.1, z }, auge, richtung)) { sicht = false; versteckt++; }
      }
      if (sicht && start < 0) start = i;
      if (!sicht && start >= 0) {
        const xa = x0 + start * dx, xb = x0 + i * dx, za = z0 + j * dz, zb = za + dz;
        streifen.push([{ x: xa, y: hoehe(xa, za), z: za }, { x: xb, y: hoehe(xb, za), z: za }, { x: xb, y: hoehe(xb, zb), z: zb }, { x: xa, y: hoehe(xa, zb), z: zb }]);
        start = -1;
      }
    }
  }
  return versteckt > 0 ? streifen : undefined;
}

/** A piece of a line, from a to b as share of the line (0..1), seen or hidden. */
export interface Stueck { a: number; b: number; sichtbar: boolean }

/** The line in pieces seen and hidden, tested at `n` + 1 points; a point decides the half step around it. */
export function stuecke(v: Verdecker, von: P3, bis: P3, auge: P3, richtung?: P3, n = 24): Stueck[] {
  const aus: Stueck[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n, p = { x: von.x + (bis.x - von.x) * s, y: von.y + (bis.y - von.y) * s, z: von.z + (bis.z - von.z) * s };
    const sichtbar = !verdeckt(v, p, auge, richtung);
    const a = Math.max(0, (i - 0.5) / n), b = Math.min(1, (i + 0.5) / n);
    const letzt = aus.at(-1);
    if (letzt && letzt.sichtbar === sichtbar) letzt.b = b;
    else aus.push({ a, b, sichtbar });
  }
  return aus;
}

/** Where the label of a line sits (share 0..1): the middle of its longest seen piece; the middle of the line if none is seen. */
export function beschriftungsStelle(s: readonly Stueck[]): number {
  const g = s.filter((x) => x.sichtbar).sort((p, q) => q.b - q.a - (p.b - p.a))[0];
  return g ? (g.a + g.b) / 2 : 0.5;
}

/**
 * DAR.4: the line in pieces inside and outside a frame on the screen (`sichtbar` = inside), tested at `n` + 1 points. `bei(s)` is
 * the point at share s of the line on the screen (null: not on the screen, e.g. behind the camera). The frame is the canvas less half
 * a label on each side, so a label placed inside stays whole in the picture.
 */
export function imRahmen(bei: (s: number) => { x: number; y: number } | null, rahmen: { x0: number; y0: number; x1: number; y1: number }, n = 48): Stueck[] {
  // DAR.5: both ends in the frame: the whole line is (the picture of a line in front of the camera is a line, the frame is convex);
  // so the usual case needs 2 points, not n + 1
  const drinnen = (p: { x: number; y: number } | null) => !!p && p.x >= rahmen.x0 && p.x <= rahmen.x1 && p.y >= rahmen.y0 && p.y <= rahmen.y1;
  if (drinnen(bei(0)) && drinnen(bei(1))) return [{ a: 0, b: 1, sichtbar: true }];
  const aus: Stueck[] = [];
  for (let i = 0; i <= n; i++) {
    const drin = drinnen(bei(i / n));
    const a = Math.max(0, (i - 0.5) / n), b = Math.min(1, (i + 0.5) / n);
    const letzt = aus.at(-1);
    if (letzt && letzt.sichtbar === drin) letzt.b = b;
    else aus.push({ a, b, sichtbar: drin });
  }
  return aus;
}

/** DAR.4: the pieces seen in both lists (each list covers 0..1). */
export function beide(p: readonly Stueck[], q: readonly Stueck[]): Stueck[] {
  const aus: Stueck[] = [];
  for (const x of p) for (const y of q) {
    const a = Math.max(x.a, y.a), b = Math.min(x.b, y.b);
    if (b > a) aus.push({ a, b, sichtbar: x.sichtbar && y.sichtbar });
  }
  return aus.sort((u, v) => u.a - v.a);
}

/**
 * DAR.4: where the label of a line sits, now also inside the picture: the middle of the longest piece that is both seen (not hidden
 * by the building) and in the frame; else the longest piece in the frame (hidden, still on the screen); else as before.
 */
export function stelleImBild(gesehen: readonly Stueck[] | undefined, rahmen: readonly Stueck[]): number {
  const ganz: Stueck[] = [{ a: 0, b: 1, sichtbar: true }];
  if (beide(gesehen ?? ganz, rahmen).some((x) => x.sichtbar)) return beschriftungsStelle(beide(gesehen ?? ganz, rahmen));
  if (rahmen.some((x) => x.sichtbar)) return beschriftungsStelle(rahmen);
  return gesehen ? beschriftungsStelle(gesehen) : 0.5;
}

/** DAR.5: width of a label as drawn (7 px a character, 12 px margin; 0 without text) and its height. */
export const schildBreite = (text: string) => (text === '' ? 0 : text.length * 7 + 12);
export const SCHILD_HOEHE = 20;

/** DAR.5: the frame a label's place may lie in: the canvas (`breite` × `hoehe`, canvas pixels) less half the label on each side. */
export function schildRahmen(text: string, breite: number, hoehe: number): { x0: number; y0: number; x1: number; y1: number } {
  const b = schildBreite(text) / 2, h = SCHILD_HOEHE / 2;
  return { x0: b, y0: h, x1: breite - b, y1: hoehe - h };
}

/** David 16.12.: das Etikett neben die Linie statt darauf: senkrecht zur Linie (nach oben, bei senkrechten Linien nach rechts) so weit,
 *  dass Linie und Endmarken frei bleiben. Gibt die Verschiebung der Mitte in Pixeln. */
export function neben(dx: number, dy: number, text: string, luft = 6): { x: number; y: number } {
  const len = Math.hypot(dx, dy);
  if (text === '') return { x: 0, y: 0 };
  let nx = len ? -dy / len : 0, ny = len ? dx / len : -1;
  if (ny > 1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)) { nx = -nx; ny = -ny; }
  const weit = Math.abs(nx) * schildBreite(text) / 2 + Math.abs(ny) * SCHILD_HOEHE / 2 + luft;
  // eine kurze Strecke ist schon frei, wenn das Etikett ganz darüber liegt: dann näher als senkrecht zur (verlängert gedachten) Linie
  const darueber = Math.abs(dy) / 2 + SCHILD_HOEHE / 2 + luft;
  return darueber < weit ? { x: 0, y: -darueber } : { x: nx * weit + 0, y: ny * weit + 0 };
}

/** A label on the screen: middle and size in pixels. */
export interface Schild { x: number; y: number; b: number; h: number }

/**
 * A2: moves labels apart so that none covers another (with `luft` pixels between). In order of the list (the first keeps its place);
 * a label that hits one already placed goes the shorter way up or down, until free. Returns the new middles.
 * David 16.12.: höchstens zwei Schildhöhen weit; sonst bleibt es an seiner Linie (lieber überdeckt als eine Säule in der Luft).
 */
export function entflechte(schilder: readonly Schild[], luft = 2): Array<{ x: number; y: number }> {
  const gesetzt: Schild[] = [];
  const deckt = (p: Schild, q: Schild) => Math.abs(p.x - q.x) < (p.b + q.b) / 2 + luft && Math.abs(p.y - q.y) < (p.h + q.h) / 2 + luft;
  for (const s of schilder) {
    let best = s;
    if (gesetzt.some((q) => deckt(s, q))) {
      // the candidates: right above or below each placed label it could touch, nearest first
      const kandidaten = [s.y, ...gesetzt.flatMap((q) => [q.y - (q.h + s.h) / 2 - luft, q.y + (q.h + s.h) / 2 + luft])]
        .sort((a, b) => Math.abs(a - s.y) - Math.abs(b - s.y));
      const y = kandidaten.find((y) => Math.abs(y - s.y) <= 2 * (s.h + luft) && !gesetzt.some((q) => deckt({ ...s, y }, q)));
      best = { ...s, y: y ?? s.y };
    }
    gesetzt.push(best);
  }
  return gesetzt.map(({ x, y }) => ({ x, y }));
}

/** The label of a drawn line: anchor (sx, sy) and text; size as drawn (7 px a character, 12 px margin, 20 px high; none without text). */
export function schildVon(l: { sx: number; sy: number; text: string }): Schild {
  return { x: l.sx, y: l.sy, b: schildBreite(l.text), h: l.text === '' ? 0 : SCHILD_HOEHE };
}

/**
 * UI.1b: moves the labels of the drawn lines apart and writes each new place (lx, ly) to its own line. The labels are built from the
 * same list, so line and place cannot get out of step.
 */
export function entflechteBeschriftungen<T extends { sx: number; sy: number; text: string; lx: number; ly: number }>(linien: T[], luft = 2): void {
  const lagen = entflechte(linien.map(schildVon), luft);
  if (lagen.length !== linien.length) throw new Error(`entflechte: ${lagen.length} Lagen für ${linien.length} Beschriftungen`);
  linien.forEach((l, i) => { l.lx = lagen[i].x; l.ly = lagen[i].y; });
}

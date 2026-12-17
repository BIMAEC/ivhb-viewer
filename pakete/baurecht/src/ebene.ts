/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Geometrie im Grundriss: Mengenoperationen über die 2D-Booleans der ifc-lite-WASM (Rust i_overlay; `union2d`,
 * `difference2d`, `intersection2d`, `resolve2d`), dazu eigener Code für Abstand, Enthaltensein, Linien schneiden und Puffer.
 * Vorbild ist jeweils die GEOS-Funktion, die geo3d.py über shapely ruft; die Gegenprobe steht in test/.
 */
import type { Geom, Pos } from './wkt.ts';

export type Ring = number[][]; // [[x, y], …], geschlossen (erster = letzter Punkt)
export type Poly = Ring[]; // äusserer Ring, dann Löcher

/** Die Teile der ifc-lite-WASM, die hier gebraucht werden (wird von aussen übergeben, das Paket lädt nichts). */
export interface Wasm2D {
  Contours2D: new (coords: Float64Array, ringLengths: Uint32Array) => Konturen;
  union2d(a: Konturen, b: Konturen): Konturen;
  difference2d(a: Konturen, b: Konturen): Konturen;
  intersection2d(a: Konturen, b: Konturen): Konturen;
  resolve2d(a: Konturen): Konturen;
}
export interface Konturen {
  free(): void;
  coords(): Float64Array;
  ringLengths(): Uint32Array;
  shapeOffsets(): Uint32Array;
  readonly isEmpty: boolean;
}

// ---------------------------------------------------------------------------- Grundgrössen

export function ringFlaeche(r: Ring): number { // mit Vorzeichen, gegen den Uhrzeigersinn positiv
  if (!r.length) return 0;
  const [x0, y0] = r[0]; // lokal rechnen: bei LV95 (2.7e6 m) kostet das Kreuzprodukt sonst rund 1e-3 m²
  let s = 0;
  for (let i = 0; i + 1 < r.length; i++) s += (r[i][0] - x0) * (r[i + 1][1] - y0) - (r[i + 1][0] - x0) * (r[i][1] - y0);
  return s / 2;
}
export const polyFlaeche = (p: Poly) => p.reduce((s, r, k) => s + (k ? -1 : 1) * Math.abs(ringFlaeche(r)), 0);
export const flaeche = (ps: Poly[]) => ps.reduce((s, p) => s + polyFlaeche(p), 0);

export function linienLaenge(l: Pos[]): number {
  let s = 0;
  for (let i = 0; i + 1 < l.length; i++) s += Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]);
  return s;
}

const p2 = (p: Pos) => [p[0], p[1]];
const schliesse = (r: number[][]) => (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) ? [...r, r[0]] : r);

/** Flächen eines Literals (Polygon, MultiPolygon, Flächen in einer Sammlung), 2D. */
export function flaechenVon(g: Geom): Poly[] {
  switch (g.t) {
    case 'Polygon': return g.r.length ? [g.r.map((r) => r.map(p2))] : [];
    case 'MultiPolygon': return g.g.map((p) => p.map((r) => r.map(p2)));
    case 'GeometryCollection': return g.g.flatMap(flaechenVon);
    default: return [];
  }
}
/** Linienzüge eines Literals (Linien und Polygonränder), 2D. */
export function linienVon(g: Geom): number[][][] {
  switch (g.t) {
    case 'LineString': return g.c.length ? [g.c.map(p2)] : [];
    case 'MultiLineString': return g.g.map((l) => l.map(p2));
    case 'Polygon': return g.r.map((r) => r.map(p2));
    case 'MultiPolygon': return g.g.flat().map((r) => r.map(p2));
    case 'GeometryCollection': return g.g.flatMap(linienVon);
    default: return [];
  }
}
export function punkteVon(g: Geom): number[][] {
  switch (g.t) {
    case 'Point': return g.c ? [p2(g.c)] : [];
    case 'MultiPoint': return g.g.map(p2);
    case 'GeometryCollection': return g.g.flatMap(punkteVon);
    default: return [];
  }
}

export function alsGeom(ps: Poly[]): Geom {
  if (!ps.length) return { t: 'Polygon', r: [] };
  return ps.length === 1 ? { t: 'Polygon', r: ps[0] } : { t: 'MultiPolygon', g: ps };
}
export function linienAlsGeom(ls: number[][][]): Geom {
  if (!ls.length) return { t: 'LineString', c: [] };
  return ls.length === 1 ? { t: 'LineString', c: ls[0] } : { t: 'MultiLineString', g: ls };
}

// ---------------------------------------------------------------------------- Mengenoperationen (WASM)

export class Ebene {
  readonly w: Wasm2D;
  constructor(w: Wasm2D) { this.w = w; }

  /** Polygone als Konturen, lokal um (ox, oy) verschoben; aussen gegen, Löcher im Uhrzeigersinn. */
  konturen(ps: Poly[], ox: number, oy: number, raster = 0): Konturen {
    const rr = (v: number) => (raster ? Math.round(v / raster) * raster : v);
    const c: number[] = [], n: number[] = [];
    for (const p of ps) p.forEach((r, k) => {
      let q = r.slice(0, r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? -1 : r.length);
      const a = ringFlaeche([...q, q[0]]);
      if ((k === 0 && a < 0) || (k > 0 && a > 0)) q = q.slice().reverse();
      for (const [x, y] of q) c.push(rr(x - ox), rr(y - oy));
      n.push(q.length);
    });
    return new this.w.Contours2D(Float64Array.from(c), Uint32Array.from(n));
  }

  polygone(k: Konturen, ox: number, oy: number, risse = false, raster = 0): Poly[] {
    const co = k.coords(), rl = k.ringLengths(), so = Array.from(k.shapeOffsets());
    const ringe: Ring[] = [];
    // TS.M: absolut einrasten wie GEOS PrecisionModel::makePrecise (round(x · scale) / scale), vor ohneStacheln; lokal + Ursprung
    // lag bis 1e-9 neben dem Raster (Randpunkte trafen dann kein Dreieck mehr)
    const sc = raster ? 1 / raster : 0, ein = (v: number, o: number) => (sc ? Math.round((v + o) * sc) / sc - o : v);
    let j = 0;
    for (const n of rl) {
      const r: Ring = [];
      for (let i = 0; i < n; i++, j += 2) r.push([co[j], co[j + 1]]);
      // erst ohne Raster (kurze Kanten von Rissen haben sonst eine falsche Richtung), dann eingerastet noch einmal
      let q = ohneStacheln(r, risse);
      if (sc) q = ohneStacheln(q.map(([x, y]) => [ein(x, ox), ein(y, oy)]), risse);
      // Ringe schmaler als das Raster (mittlere Breite 2·A/Umfang) fallen beim Snap-Rounding von GEOS zusammen; sonst bleibt z. B.
      // ein Splitterloch von 4e-7 m Breite stehen (Hausdorff 0.25 m, Bassersdorf M0)
      const z = schliesse(q);
      ringe.push(sc && 2 * Math.abs(ringFlaeche(z)) < raster * linienLaenge(z) ? [] : schliesse(q.map(([x, y]) => [x + ox, y + oy])));
    }
    const out: Poly[] = [];
    so.forEach((s, i) => {
      const p = ringe.slice(s, i + 1 < so.length ? so[i + 1] : ringe.length);
      if (p[0]?.length) out.push(p.filter((q) => q.length));
    });
    return out;
  }

  private ursprung(...gruppen: Poly[][]): [number, number] {
    let x = Infinity, y = Infinity;
    for (const g of gruppen) for (const p of g) for (const q of p[0] ?? []) { if (q[0] < x) x = q[0]; if (q[1] < y) y = q[1]; }
    return Number.isFinite(x) ? [Math.floor(x), Math.floor(y)] : [0, 0];
  }

  /** Vereinigung vieler Polygone, gestaffelt (Stücke zu `stueck`, dann paarweise; ein einziges resolve2d hängt). */
  /** raster > 0: Ecken vorher auf das Raster setzen wie GEOS union_all(grid_size), schliesst Haarrisse zwischen Dreiecken. */
  vereinige(ps: Poly[], raster = 0, stueck = 32): Poly[] {
    if (!ps.length) return [];
    const [ox, oy] = this.ursprung(ps);
    let teile: Konturen[] = [];
    for (let i = 0; i < ps.length; i += stueck) {
      const k = this.konturen(ps.slice(i, i + stueck), ox, oy, raster);
      teile.push(this.w.resolve2d(k)); k.free();
    }
    while (teile.length > 1) {
      const neu: Konturen[] = [];
      for (let i = 0; i < teile.length; i += 2) {
        if (i + 1 < teile.length) { neu.push(this.w.union2d(teile[i], teile[i + 1])); teile[i].free(); teile[i + 1].free(); } else neu.push(teile[i]);
      }
      teile = neu;
    }
    const r = this.polygone(teile[0], ox, oy, raster > 0, raster); // Haarrisse nur beim Einrasten schliessen (wie GEOS grid_size)
    teile[0].free();
    return r;
  }

  private zwei(a: Poly[], b: Poly[], op: 'difference2d' | 'intersection2d'): Poly[] {
    if (!a.length) return [];
    if (!b.length) return op === 'difference2d' ? this.vereinige(a) : [];
    if (op === 'intersection2d') {
      // Beide auf die gemeinsame Box (+ 1 m) zuschneiden: A ∩ B bleibt gleich, die neuen Kanten liegen ausserhalb der anderen
      // Fläche. i_overlay rastert auf die Ausdehnung der Eingaben; ein Eckband von 500 m liess so einen Splitter von 0.7 µm
      // Breite verschwinden, den GEOS behält (TS.MG: Gleichstand 14.000 m an einer Ecke, M4 elgg).
      const ba = box(a), bb = box(b);
      const R = [Math.max(ba[0], bb[0]) - 1, Math.max(ba[1], bb[1]) - 1, Math.min(ba[2], bb[2]) + 1, Math.min(ba[3], bb[3]) + 1];
      if (R[0] > R[2] || R[1] > R[3]) return [];
      a = zuschneiden(a, R); b = zuschneiden(b, R);
      if (!a.length || !b.length) return [];
    }
    const [ox, oy] = this.ursprung(a, b);
    const ka = this.konturen(a, ox, oy), kb = this.konturen(b, ox, oy);
    const ra = this.w.resolve2d(ka), rb = this.w.resolve2d(kb);
    const r = this.w[op](ra, rb);
    let out = this.polygone(r, ox, oy);
    // nach dem Zuschneiden rechnet i_overlay feiner als GEOS: Splitter unter 1e-7 m mittlerer Breite (2·A/Umfang) lässt GEOS
    // zusammenfallen (Korpus: 3.7e-9 m weg), breitere behält es (TS.MG: 6.8e-7 m)
    if (op === 'intersection2d') out = out.filter((p) => 2 * Math.abs(ringFlaeche(p[0])) >= 1e-7 * linienLaenge(p[0]));
    for (const k of [ka, kb, ra, rb, r]) k.free();
    return out;
  }
  differenz(a: Poly[], b: Poly[]) { return this.zwei(a, b, 'difference2d'); }
  schnitt(a: Poly[], b: Poly[]) { return this.zwei(a, b, 'intersection2d'); }

  // ---------------------------------------------------------------------------- Puffer (wie GEOS, quad_segs 16, rund)

  /** Puffer wie shapely `geom.buffer(d)` (quad_segs = 16, runde Ecken und Enden). d > 0: Fläche ∪ Puffer der Ränder und
   *  Linien; d < 0: Fläche ohne Puffer der Ränder. Die Bögen haben dieselben Ecken wie GEOS (addDirectedFillet). */
  puffer(g: Geom, d: number): Poly[] {
    const fl = flaechenVon(g), li = g.t === 'Polygon' || g.t === 'MultiPolygon' ? [] : linienVon({ ...g, g: (g as any).g?.filter((x: Geom) => x.t !== 'Polygon' && x.t !== 'MultiPolygon') } as Geom);
    const pu = punkteVon(g);
    if (d === 0) return this.vereinige(fl);
    if (d < 0) {
      if (!fl.length) return [];
      const rand = randStuecke(fl.flat(), -d, true);
      return this.differenz(this.vereinige(fl), this.vereinige(rand));
    }
    const stuecke: Poly[] = [...fl, ...randStuecke(fl.flat(), d, true), ...randStuecke(li, d, false)];
    for (const p of pu) stuecke.push([kreis(p, d)]);
    return this.vereinige(stuecke);
  }

  /** Gehrungspuffer von Flächen wie shapely `buffer(d, join_style=2)` (mitre_limit 5). */
  gehrung(fl: Poly[], d: number): Poly[] {
    if (!fl.length) return [];
    // TS.M6: Splitterlöcher (mittlere Breite unter 1e-6 m) weg, die die Stücke an fast geraden Ecken offen lassen; GEOS hat sie
    // nicht, und ein folgender Puffer −d weitete sie zu einer Kerbe von 2d auf (Bassersdorf M0, aussenRinge 89.977 statt 90 m²)
    // TS.I18: auch Polygone unter 1e-9 m² weg (wie bei −d). Sonst zerlegt eine folgende Vereinigung (i_overlay) überlappende
    // Flächen in getrennte Teile: M2 neftenbach V1, aussenRinge der Wände von OG in 8 von 24 Reihenfolgen 6.67 statt 90 m²
    if (d > 0) return this.vereinige([...fl, ...gehrungsStuecke(fl, d, -1)]).filter((p) => polyFlaeche(p) > 1e-9)
      .map((p) => [p[0], ...p.slice(1).filter((h) => 2 * Math.abs(ringFlaeche(h)) >= 1e-6 * linienLaenge(h))]);
    // Splitter unter 1e-9 m² weg: Innenkanten fast gerader Nachbarkanten decken sich nicht ganz (GEOS hat sie nicht)
    if (d < 0) return this.differenz(this.vereinige(fl), this.vereinige(gehrungsStuecke(fl, -d, 1))).filter((p) => polyFlaeche(p) > 1e-9);
    return this.vereinige(fl);
  }
}

/** Ecken entfernen, an denen der Ring auf sich selbst zurückläuft (Stachel ohne Fläche); i_overlay lässt sie bei
 *  sich deckenden Kanten stehen, GEOS (union mit buffer(0)) nicht. Lokale Koordinaten, Ring ohne Schlusspunkt. */
function ohneStacheln(r: number[][], risse: boolean): number[][] {
  let q = r, weiter = true;
  while (weiter && q.length > 3) {
    weiter = false;
    for (let i = 0; i < q.length && q.length > 3; i++) {
      const a = q[(i - 1 + q.length) % q.length], b = q[i], c = q[(i + 1) % q.length];
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
      const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      // Stachel: zurück auf derselben Geraden, oder spitzer als 1e-3 rad und mit weniger als 1e-6 m² Fläche (Haarriss zwischen
      // Dreiecken, den GEOS beim Einrasten auf 1e-6 schliesst; i_overlay rastet nicht ein)
      const k = Math.abs(ux * vy - uy * vx);
      if (lu === 0 || lv === 0 || (ux * vx + uy * vy < 0 && (k <= 1e-9 * lu * lv || (risse && k <= 1e-3 * lu * lv && k / 2 < 1e-6)))) {
        q = q.filter((_, k) => k !== i); weiter = true; i--;
      }
    }
  }
  return q;
}

const QUANTUM = Math.PI / 2 / 16; // GEOS: filletAngleQuantum = π/2 / quadrantSegments

/** Bogen um p von Winkel a0 nach a1 (Richtung dir = ±1), Ecken wie GEOS OffsetSegmentGenerator::addDirectedFillet. */
function bogen(p: number[], a0: number, a1: number, dir: number, r: number): number[][] {
  let ges = Math.abs(a0 - a1);
  if (dir === 1 && a0 >= a1) a0 -= 2 * Math.PI;
  else if (dir === -1 && a0 <= a1) a0 += 2 * Math.PI;
  ges = Math.abs(a0 - a1);
  const n = Math.trunc(ges / QUANTUM + 0.5);
  if (n < 1) return [];
  const inc = ges / n, out: number[][] = [];
  for (let i = 0; i <= n; i++) { const a = a0 + dir * i * inc; out.push([p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)]); }
  return out;
}
function kreis(p: number[], r: number): Ring {
  const n = 64, out: Ring = [];
  for (let i = 0; i < n; i++) { const a = -i * (2 * Math.PI / n); out.push([p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)]); }
  return schliesse(out);
}

/** Eingabe vor dem Puffern: fast gleiche Nachbarpunkte und fast gerade Ecken weg (wie GEOS BufferInputLineSimplifier). */
function bereinige(z0: number[][], d: number, zu: boolean): number[][] {
  // fast gleiche Nachbarpunkte (z. B. 2690600.12125701 / 2690600.121257) weglassen: ihre Richtung ist Zufall und gäbe falsche
  // Keile; GEOS vereinfacht die Eingabe vor dem Puffern ebenso (BufferInputLineSimplifier, Toleranz 1 % von d)
  const z: number[][] = [];
  for (const q of z0) if (!z.length || Math.hypot(q[0] - z[z.length - 1][0], q[1] - z[z.length - 1][1]) > 1e-6) z.push(q);
  if (zu && z.length > 1 && Math.hypot(z[0][0] - z[z.length - 1][0], z[0][1] - z[z.length - 1][1]) <= 1e-6) z[z.length - 1] = z[0];
  // TS.M: fast gerade Ecken weg (Abstand zur Sehne unter 1 % von d, höchstens 0.1 mm), wie BufferInputLineSimplifier; sonst
  // bleiben beim negativen Puffer Splitter entlang der Ecke stehen (Richterswil M0: 16 Teile statt einem)
  const tolS = Math.min(0.01 * d, 1e-4);
  for (let weg = true; weg && z.length > (zu ? 4 : 2);) {
    weg = false;
    for (let i = 1; i + 1 < z.length; i++) {
      const a = z[i - 1], b = z[i], c = z[i + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (!L) continue;
      const t = ((b[0] - a[0]) * (c[0] - a[0]) + (b[1] - a[1]) * (c[1] - a[1])) / (L * L);
      if (t > 0 && t < 1 && Math.abs(kreuz(a, c, b)) / L < tolS) { z.splice(i, 1); weg = true; break; }
    }
  }
  return z;
}

/** Puffer um Linienzüge als einzelne Stücke: je Strecke ein Rechteck, je innere Ecke die beiden Keile, an offenen Enden ein
 *  Halbkreis. Geschlossene Ringe (zu = true) haben keine Enden. */
export function randStuecke(zuege: number[][][], d: number, zu: boolean): Poly[] {
  const out: Poly[] = [];
  const plus = (p: number[], n: number[], s: number) => [p[0] + s * n[0], p[1] + s * n[1]];
  for (const z0 of zuege) {
    const z = bereinige(z0, d, zu);
    if (z.length === 1) { out.push([kreis(z[0], d)]); continue; }
    // Normale je Strecke einmal gerechnet; Rechteck, Keile und Enden nehmen genau dieselben Ecken (sonst Haarrisse von 1e-10 m,
    // die i_overlay als Schlitz stehen lässt)
    const N: number[][] = [];
    for (let i = 0; i + 1 < z.length; i++) {
      const [a, b] = [z[i], z[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = [-(b[1] - a[1]) / L * d, (b[0] - a[0]) / L * d];
      N.push(n);
      out.push([schliesse([plus(a, n, 1), plus(a, n, -1), plus(b, n, -1), plus(b, n, 1)])]);
    }
    // Keil von q0 nach q1 um p (Richtung dir), sternförmig um p: Er beginnt beim Gegenpunkt m, d/2 hinter p (gegenüber der
    // Mitte des Bogens), und ragt so in die Rechtecke hinein, statt nur anzustossen: Ein T-Stoss (Ecke p auf der Endkante des
    // Rechtecks) trennt nach dem Runden in i_overlay die Stücke durch einen Spalt unter 1e-9 m. Alle Ecken liegen höchstens d
    // von der Linie, das Ergebnis bleibt gleich. TS.M: vorher Keil über i0, i1 auf den Strecken; bei einer Drehrichtung
    // überschlug er sich (Schmetterling) und i_overlay füllte ihn falsch (Puffer ohne Bogen an der Ecke, Hausdorff = d).
    const keil = (p: number[], q0: number[], q1: number[], dir: number, _i0?: number[], _i1?: number[]) => {
      const b = bogen(p, Math.atan2(q0[1] - p[1], q0[0] - p[0]), Math.atan2(q1[1] - p[1], q1[0] - p[0]), dir, d);
      const mitte = b.length > 2 ? b.slice(1, -1) : []; // ohne Bogen verbindet GEOS die Enden gerade
      const z = mitte.length ? mitte[Math.floor(mitte.length / 2)] : [(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2];
      let vx = z[0] - p[0], vy = z[1] - p[1];
      const L = Math.hypot(vx, vy);
      if (L > 0) { vx /= L; vy /= L; } else { vx = (q0[1] - p[1]) / d; vy = -(q0[0] - p[0]) / d; }
      const m = [p[0] - vx * d / 2, p[1] - vy * d / 2];
      out.push([schliesse([m, q0, ...mitte, q1])]);
    };
    const auf = (p: number[], q: number[]) => { // Punkt von p ein Stück (höchstens d/2, höchstens halbe Strecke) Richtung q
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]), f = Math.min(d / 2, L / 2) / L;
      return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
    };
    const ecke = (p: number[], vor: number[], nach: number[], n1: number[], n2: number[]) => {
      const k = n1[0] * n2[1] - n1[1] * n2[0];
      if (k === 0 && n1[0] * n2[0] + n1[1] * n2[1] > 0) return; // gerade weiter
      const i0 = auf(p, vor), i1 = auf(p, nach);
      for (const s of [1, -1]) keil(p, plus(p, n1, s), plus(p, n2, s), (k >= 0 ? 1 : -1), s === 1 ? i0 : i1, s === 1 ? i1 : i0);
    };
    for (let i = 1; i + 1 < z.length; i++) ecke(z[i], z[i - 1], z[i + 1], N[i - 1], N[i]);
    if (zu) ecke(z[0], z[z.length - 2], z[1], N[N.length - 1], N[0]);
    else {
      const e = z[z.length - 1], s = z[0], ie = auf(e, z[z.length - 2]), is = auf(s, z[1]);
      keil(e, plus(e, N[N.length - 1], 1), plus(e, N[N.length - 1], -1), -1, ie, ie);
      keil(s, plus(s, N[0], -1), plus(s, N[0], 1), -1, is, is);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------- Lage, Abstand, Linien schneiden

/** Punkt gegen Polygon: 1 innen, 0 auf dem Rand, -1 aussen. */
export function lage(p: number[], poly: Poly): number {
  let innen = false;
  for (const r of poly) {
    for (let i = 0; i + 1 < r.length; i++) {
      const [a, b] = [r[i], r[i + 1]];
      if (aufStrecke(p, a, b)) return 0;
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) innen = !innen;
    }
  }
  return innen ? 1 : -1;
}
function aufStrecke(p: number[], a: number[], b: number[]): boolean {
  const k = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  return k === 0 && p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
}
export const lageVieler = (p: number[], ps: Poly[]) => ps.reduce((m, q) => Math.max(m, lage(p, q)), -1);

function punktStrecke(p: number[], a: number[], b: number[]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
const kreuz = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function schneiden(a: number[], b: number[], c: number[], d: number[]): boolean {
  const d1 = kreuz(c, d, a), d2 = kreuz(c, d, b), d3 = kreuz(a, b, c), d4 = kreuz(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return (d1 === 0 && aufStrecke(a, c, d)) || (d2 === 0 && aufStrecke(b, c, d)) || (d3 === 0 && aufStrecke(c, a, b)) || (d4 === 0 && aufStrecke(d, a, b));
}
function streckeStrecke(a: number[], b: number[], c: number[], d: number[]): number {
  if (schneiden(a, b, c, d)) return 0;
  return Math.min(punktStrecke(a, c, d), punktStrecke(b, c, d), punktStrecke(c, a, b), punktStrecke(d, a, b));
}

interface Teile { strecken: number[][][]; flaechen: Poly[]; punkte: number[][] }
function teile(g: Geom): Teile {
  const strecken: number[][][] = [];
  for (const l of linienVon(g)) for (let i = 0; i + 1 < l.length; i++) strecken.push([l[i], l[i + 1]]);
  const pk = punkteVon(g);
  for (const l of linienVon(g)) if (l.length === 1) pk.push(l[0]);
  return { strecken, flaechen: flaechenVon(g), punkte: pk };
}

/** Kürzester Abstand im Grundriss wie GEOS distance (0, wenn sich die Geometrien schneiden oder eine in der anderen liegt). */
export function abstand(a: Geom, b: Geom): number {
  const A = teile(a), B = teile(b);
  const ecken = (T: Teile) => [...T.punkte, ...T.strecken.map((s) => s[0])];
  for (const p of ecken(A)) if (lageVieler(p, B.flaechen) >= 0) return 0;
  for (const p of ecken(B)) if (lageVieler(p, A.flaechen) >= 0) return 0;
  let m = Infinity;
  for (const s of A.strecken) for (const t of B.strecken) { const d = streckeStrecke(s[0], s[1], t[0], t[1]); if (d < m) { m = d; if (!m) return 0; } }
  for (const p of A.punkte) {
    for (const t of B.strecken) m = Math.min(m, punktStrecke(p, t[0], t[1]));
    for (const q of B.punkte) m = Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  for (const q of B.punkte) for (const s of A.strecken) m = Math.min(m, punktStrecke(q, s[0], s[1]));
  return m;
}

/**
 * Die zwei nächsten Punkte [auf a, auf b] im Grundriss; bei mehreren gleich nahen (1e-6 m, z. B. parallel) das Paar mit den
 * kleinsten Koordinaten (Ea, Na, Eb, Nb, auf 1e-6 m gerundet), damit TS und Python dasselbe Paar wählen. Gleiche Regel: geo3d.py.
 */
export function naechstePunkte(a: Geom, b: Geom): [number[], number[]] {
  const A = teile(a), B = teile(b), paare: Array<[number[], number[]]> = [];
  const fuss = (p: number[], s: number[][]) => {
    const dx = s[1][0] - s[0][0], dy = s[1][1] - s[0][1], L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - s[0][0]) * dx + (p[1] - s[0][1]) * dy) / L2)) : 0;
    return [s[0][0] + t * dx, s[0][1] + t * dy];
  };
  const pa = [...A.punkte, ...A.strecken.flat()], pb = [...B.punkte, ...B.strecken.flat()];
  for (const p of pa) for (const s of B.strecken) paare.push([p, fuss(p, s)]);
  for (const q of pb) for (const s of A.strecken) paare.push([fuss(q, s), q]);
  for (const p of A.punkte) for (const q of B.punkte) paare.push([p, q]);
  for (const s of A.strecken) for (const t of B.strecken) {
    const d1 = kreuz(t[0], t[1], s[0]), d2 = kreuz(t[0], t[1], s[1]);
    if (!schneiden(s[0], s[1], t[0], t[1]) || d1 === d2) continue;
    const u = d1 / (d1 - d2), x = [s[0][0] + u * (s[1][0] - s[0][0]), s[0][1] + u * (s[1][1] - s[0][1])];
    paare.push([x, x]);
  }
  if (!paare.length) throw new Error('kuerzesteLinie: keine Geometrie');
  const d = paare.map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1])), m = d.reduce((x, y) => Math.min(x, y), Infinity);
  const schluessel = ([p, q]: [number[], number[]]) => [p[0], p[1], q[0], q[1]].map((x) => Number(x.toFixed(6)));
  let best: [number[], number[]] | undefined, kb: number[] = [];
  paare.forEach((x, i) => {
    if (d[i] > m + 1e-6) return;
    const k = schluessel(x), j = k.findIndex((v, n) => v !== kb[n]);
    if (!best || (j >= 0 && k[j] < kb[j])) { best = x; kb = k; }
  });
  return best!;
}

/** Konvexe Hülle (Andrew), als Punkt, Strecke oder Polygon. */
export function huelle(P: number[][]): Geom {
  const p = [...new Map(P.map((q) => [q[0] + ',' + q[1], q])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length === 1) return { t: 'Point', c: p[0] };
  const unten: number[][] = [], oben: number[][] = [];
  for (const q of p) { while (unten.length >= 2 && kreuz(unten[unten.length - 2], unten[unten.length - 1], q) <= 0) unten.pop(); unten.push(q); }
  for (const q of [...p].reverse()) { while (oben.length >= 2 && kreuz(oben[oben.length - 2], oben[oben.length - 1], q) <= 0) oben.pop(); oben.push(q); }
  const h = [...unten.slice(0, -1), ...oben.slice(0, -1)];
  if (h.length < 3) return { t: 'LineString', c: [p[0], p[p.length - 1]] };
  return { t: 'Polygon', r: [schliesse(h)] };
}

/** Linie ∩ Flächen wie GEOS (Stücke im Inneren oder auf dem Rand), in Reihenfolge der Linie. */
export function linieInFlaechen(linien: number[][][], fl: Poly[]): number[][][] {
  const rand: number[][][] = [];
  for (const p of fl) for (const r of p) for (let i = 0; i + 1 < r.length; i++) rand.push([r[i], r[i + 1]]);
  const out: number[][][] = [];
  for (const l of linien) {
    let akt: number[][] | null = null;
    for (let i = 0; i + 1 < l.length; i++) {
      const [a, b] = [l[i], l[i + 1]], dx = b[0] - a[0], dy = b[1] - a[1];
      const ts = [0, 1];
      for (const [c, d] of rand) {
        const den = dx * (d[1] - c[1]) - dy * (d[0] - c[0]);
        if (den !== 0) {
          const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
          const u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den;
          if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
        } else if (kreuz(a, b, c) === 0) { // gleiche Gerade: Enden der Überlappung
          const L2 = dx * dx + dy * dy;
          for (const q of [c, d]) { const t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2; if (t > 0 && t < 1) ts.push(t); }
        }
      }
      ts.sort((x, y) => x - y);
      for (let k = 0; k + 1 < ts.length; k++) {
        if (ts[k + 1] - ts[k] < 1e-15) continue;
        const tm = (ts[k] + ts[k + 1]) / 2, m = [a[0] + tm * dx, a[1] + tm * dy];
        const p0 = [a[0] + ts[k] * dx, a[1] + ts[k] * dy], p1 = [a[0] + ts[k + 1] * dx, a[1] + ts[k + 1] * dy];
        const drin = lageVieler(m, fl) >= 0 || rand.some(([c, d]) => punktStrecke(m, c, d) < 1e-12);
        if (drin) {
          if (akt && akt[akt.length - 1][0] === p0[0] && akt[akt.length - 1][1] === p0[1]) akt.push(ts[k + 1] === 1 ? b : p1);
          else { if (akt) out.push(akt); akt = [ts[k] === 0 ? a : p0, ts[k + 1] === 1 ? b : p1]; }
        } else if (akt) { out.push(akt); akt = null; }
      }
    }
    if (akt) out.push(akt);
  }
  return out;
}

/** Gemeinsame Randstücke zweier Flächen (GEOS gibt sie als Linie zurück, wenn sich zwei Polygone nur berühren). */
export function gemeinsamerRand(a: Poly[], b: Poly[]): number[][][] {
  const ra = a.flat(), rb: number[][][] = [];
  for (const r of b.flat()) for (let i = 0; i + 1 < r.length; i++) rb.push([r[i], r[i + 1]]);
  const out: number[][][] = [];
  for (const r of ra) for (let i = 0; i + 1 < r.length; i++) {
    const [p, q] = [r[i], r[i + 1]], dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy;
    if (!L2) continue;
    const iv: number[][] = [];
    for (const [c, d] of rb) {
      if (Math.abs(kreuz(p, q, c)) > 1e-9 * Math.sqrt(L2) || Math.abs(kreuz(p, q, d)) > 1e-9 * Math.sqrt(L2)) continue;
      const tc = ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / L2, td = ((d[0] - p[0]) * dx + (d[1] - p[1]) * dy) / L2;
      const t0 = Math.max(0, Math.min(tc, td)), t1 = Math.min(1, Math.max(tc, td));
      if (t1 - t0 > 1e-12) iv.push([t0, t1]);
    }
    // TS.M: sich überlappende Stücke von b nur einmal (sonst die gleiche Kante doppelt, Länge 2×)
    iv.sort((x, y) => x[0] - y[0]);
    const zus: number[][] = [];
    for (const v of iv) { const l = zus[zus.length - 1]; if (l && v[0] <= l[1] + 1e-12) l[1] = Math.max(l[1], v[1]); else zus.push([...v]); }
    for (const [t0, t1] of zus) out.push([t0 === 0 ? p : [p[0] + t0 * dx, p[1] + t0 * dy], t1 === 1 ? q : [p[0] + t1 * dx, p[1] + t1 * dy]]);
  }
  return verkette(out);
}
function verkette(st: number[][][]): number[][][] {
  const out: number[][][] = [];
  for (const s of st) {
    const l = out.find((z) => z[z.length - 1][0] === s[0][0] && z[z.length - 1][1] === s[0][1]);
    if (l) l.push(s[1]); else out.push([...s]);
  }
  return out;
}

/** Innerer Punkt eines Polygons wie GEOS InteriorPointArea: waagrechte Linie zwischen den zwei Ecken-y nächst der Mitte,
 *  Mitte des breitesten Stücks im Inneren. */
export function innererPunkt(ps: Poly[]): number[] | null {
  let best: number[] | null = null, breite = -1;
  for (const p of ps) {
    let y0 = Infinity, y1 = -Infinity;
    for (const q of p[0]) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const mitte = (y0 + y1) / 2;
    let hi = y1, lo = y0;
    for (const r of p) for (const q of r) { if (q[1] > mitte && q[1] < hi) hi = q[1]; if (q[1] <= mitte && q[1] > lo) lo = q[1]; }
    const y = (hi + lo) / 2, xs: number[] = [];
    for (const r of p) for (let i = 0; i + 1 < r.length; i++) {
      const [a, b] = [r[i], r[i + 1]];
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    xs.sort((u, v) => u - v);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > breite) { breite = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, y]; }
  }
  return best;
}

// ---------------------------------------------------------------------------- TS.M: weitere Bausteine wie GEOS

/** Zwei Flächenmengen schneiden sich (GEOS intersects: auch Berührung am Rand). */
export function schneidenFlaechen(a: Poly[], b: Poly[]): boolean {
  for (const p of a) for (const q of p[0] ?? []) if (lageVieler(q, b) >= 0) return true;
  for (const p of b) for (const q of p[0] ?? []) if (lageVieler(q, a) >= 0) return true;
  const sa = a.flat(), sb = b.flat();
  for (const r of sa) for (let i = 0; i + 1 < r.length; i++) for (const s of sb) for (let j = 0; j + 1 < s.length; j++)
    if (schneidenStrecken(r[i], r[i + 1], s[j], s[j + 1])) return true;
  return false;
}
export const schneidenStrecken = (a: number[], b: number[], c: number[], d: number[]) => streckeStrecke(a, b, c, d) === 0;
export const punktStreckeAbstand = (p: number[], a: number[], b: number[]) => punktStrecke(p, a, b);

/** Schwerpunkt einer Fläche wie GEOS Centroid (Dreiecksfächer je Ring, Löcher abgezogen). */
export function schwerpunkt(ps: Poly[]): number[] | null {
  let A = 0, cx = 0, cy = 0;
  if (!ps.length) return null;
  const [x0, y0] = ps[0][0][0];
  for (const p of ps) p.forEach((r, k) => {
    const s = (k === 0 ? 1 : -1) * Math.sign(ringFlaeche(r) || 1);
    for (let i = 0; i + 1 < r.length; i++) {
      const ax = r[i][0] - x0, ay = r[i][1] - y0, bx = r[i + 1][0] - x0, by = r[i + 1][1] - y0;
      const c = ax * by - bx * ay;
      A += s * c; cx += s * c * (ax + bx); cy += s * c * (ay + by);
    }
  });
  if (A === 0) return null;
  return [cx / (3 * A) + x0, cy / (3 * A) + y0];
}

/** Hülle als Ring (gegen den Uhrzeigersinn, geschlossen) oder null bei weniger als drei Punkten in allgemeiner Lage. */
export function huellenRing(P: number[][]): number[][] | null {
  const h = huelle(P);
  return h.t === 'Polygon' ? (h.r[0] as number[][]) : null;
}

/** Flächenkleinstes Rechteck um Punkte wie GEOS MinimumAreaRectangle (Drehschieber über die Kanten der Hülle). */
export function minRechteck(P: number[][]): number[][] | null {
  const r0 = huellenRing(P);
  if (!r0) return null;
  // GEOS ConvexHull: Ring im Uhrzeigersinn, Start beim Punkt mit kleinstem y (dann x). Der Drehschieber von GEOS 3.14 hängt vom
  // Start ab (er nimmt nicht immer das kleinste Rechteck, Elgg M0: 90.00103 statt 90.00001 m²), darum derselbe Start.
  const cw = r0.slice(0, -1).reverse();
  let s0 = 0;
  cw.forEach((q, i) => { if (q[1] < cw[s0][1] || (q[1] === cw[s0][1] && q[0] < cw[s0][0])) s0 = i; });
  const ring = [...cw.slice(s0), ...cw.slice(0, s0)];
  ring.push(ring[0]);
  const n = ring.length; // geschlossen
  const next = (i: number) => (i + 1 >= n - 1 ? 0 : i + 1);
  const orientiert = (p0: number[], p1: number[], p: number[]) => { // LineSegment.distancePerpendicularOriented
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    return ((p1[0] - p0[0]) * (p[1] - p0[1]) - (p1[1] - p0[1]) * (p[0] - p0[0])) / L;
  };
  const weiter = (p0: number[], p1: number[], start: number, o: number) => {
    const dist = (i: number) => { const d = orientiert(p0, p1, ring[i]); return o === 0 ? Math.abs(d) : d; };
    const ge = (a: number, b: number) => (o === 0 ? Math.abs(a) >= Math.abs(b) : o === 1 ? a >= b : a <= b);
    let max = dist(start), nd = max, mi = start, ni = start;
    while (ge(nd, max)) { max = nd; mi = ni; ni = next(mi); if (ni === start) break; nd = dist(ni); }
    return mi;
  };
  let best = Infinity, bi = -1, bd = -1, bl = -1, br = -1, di = 1, li = 1, ri = -1;
  for (let i = 0; i < n - 1; i++) {
    const a = ring[i], b = ring[i + 1];
    di = weiter(a, b, di, 0);
    const dp = ring[di], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const t = ((dp[0] - a[0]) * dx + (dp[1] - a[1]) * dy) / L2, fuss = [a[0] + t * dx, a[1] + t * dy];
    li = weiter(fuss, dp, li, 1);
    if (i === 0) ri = di;
    ri = weiter(fuss, dp, ri, -1);
    const breite = Math.abs(orientiert(fuss, dp, ring[li])) + Math.abs(orientiert(fuss, dp, ring[ri]));
    const flaecheR = Math.hypot(dp[0] - fuss[0], dp[1] - fuss[1]) * breite;
    if (flaecheR < best) { best = flaecheR; bi = i; bd = di; bl = li; br = ri; }
  }
  // GEOS Rectangle::createFromSidePts, mit Geraden in Normalform durch x = 0 und x = 1 wie dort (bei LV95 bis 0.3 mm ungenau)
  const b0 = ring[bi], b1 = ring[bi + 1], op = ring[bd], lp = ring[bl], rp = ring[br];
  const dx = b1[0] - b0[0], dy = b1[1] - b0[1];
  const C = (a: number, b: number, p: number[]) => a * p[1] - b * p[0];
  const gerade = (a: number, b: number, c: number): number[][] =>
    Math.abs(b) > Math.abs(a) ? [[0, c / b], [1, c / b - a / b]] : [[c / a, 0], [c / a - b / a, 1]];
  const basis = gerade(-dy, dx, C(dx, dy, b0)), gegen = gerade(-dy, dx, C(dx, dy, op));
  const links = gerade(-dx, -dy, C(-dy, dx, lp)), rechts = gerade(-dx, -dy, C(-dy, dx, rp));
  const gl = (p: number[], q: number[]) => p[0] === q[0] && p[1] === q[1];
  const p0 = gl(rp, b0) ? b0 : geradenSchnitt(basis, rechts);
  const p1 = gl(lp, b1) ? b1 : geradenSchnitt(basis, links);
  const p2 = gl(lp, op) ? op : geradenSchnitt(gegen, links);
  const p3 = gl(rp, op) ? op : geradenSchnitt(gegen, rechts);
  return [p0, p1, p2, p3, p0];
}

/** GEOS algorithm::Intersection::intersection: Schnitt zweier Geraden, gerechnet um die Mitte der Hüllrechteck-Überlappung. */
export function geradenSchnitt([p1, p2]: number[][], [q1, q2]: number[][]): number[] {
  // exakt (BigInt, Zahlen × 2^1074), dann gerundet: wie CGAlgorithmsDD::intersection bis auf die letzte Stelle
  const B = (v: number) => exakt(v);
  const [P1x, P1y, P2x, P2y, Q1x, Q1y, Q2x, Q2y] = [p1[0], p1[1], p2[0], p2[1], q1[0], q1[1], q2[0], q2[1]].map(B);
  const px = P1y - P2y, py = P2x - P1x, pw = P1x * P2y - P2x * P1y;
  const qx = Q1y - Q2y, qy = Q2x - Q1x, qw = Q1x * Q2y - Q2x * Q1y;
  const X = py * qw - qy * pw, Y = qx * pw - px * qw, W = px * qy - qx * py;
  return W !== 0n ? [bruch(X, W), bruch(Y, W)] : [NaN, NaN];
}

/** Punkt bei Länge s entlang eines Linienzugs (GEOS interpolate; ausserhalb geklemmt). */
export function entlang(l: number[][], s: number): number[] {
  if (s <= 0) return l[0];
  let acc = 0;
  for (let i = 0; i + 1 < l.length; i++) {
    const L = Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]);
    if (acc + L >= s && L > 0) { const f = (s - acc) / L; return [l[i][0] + f * (l[i + 1][0] - l[i][0]), l[i][1] + f * (l[i + 1][1] - l[i][1])]; }
    acc += L;
  }
  return l[l.length - 1];
}

/** Zahl als BigInt × 2^-1074 (exakt). */
function exakt(v: number): bigint {
  if (v === 0) return 0n;
  const buf = new DataView(new ArrayBuffer(8));
  buf.setFloat64(0, v);
  const hi = buf.getUint32(0), lo = buf.getUint32(4);
  const exp = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let e = exp - 1075;
  if (exp === 0) e = -1074; else mant |= 1n << 52n;
  const m = e + 1074 >= 0 ? mant << BigInt(e + 1074) : mant >> BigInt(-(e + 1074));
  return v < 0 ? -m : m;
}
/** Bruch zweier BigInt (gleiche Skala im Zähler wie im Nenner: Grad 3 zu Grad 2, also × 2^-1074) als Zahl. */
function bruch(x: bigint, w: bigint): number {
  const neg = (x < 0n) !== (w < 0n), ax = x < 0n ? -x : x, aw = w < 0n ? -w : w;
  const q = (ax << 200n) / (aw << 1074n); // v × 2^200
  const v = Number(q) / 2 ** 200; // Number(q) rundet auf 53 Bit
  return neg ? -v : v;
}

// ---------------------------------------------------------------------------- TS.M Gruppe 3: Gehrungspuffer, Vereinfachung, Ringprüfung

/** Stücke für den Gehrungspuffer (shapely buffer(d, join_style=2), mitre_limit 5) um die Ränder von Flächen: je Kante ein
 *  Rechteck ±d, je Ecke ein Gehrungskeil, nur auf `seite` (+1 innen, −1 aussen) und nur, wo die Versatzlinien dort
 *  auseinanderlaufen. Über dem Gehrungsmass 5·d schneidet GEOS die Spitze lotrecht zur Winkelhalbierenden ab
 *  (addLimitedMitreJoin). Der Keil beginnt wie in randStuecke d/2 hinter der Ecke (kein T-Stoss). */
export function gehrungsStuecke(fl: Poly[], d: number, seite: number): Poly[] {
  const out: Poly[] = [];
  const plus = (p: number[], n: number[], s: number) => [p[0] + s * n[0], p[1] + s * n[1]];
  for (const p of fl) p.forEach((r0, k) => {
    let z = bereinige(r0, d, true);
    if (z.length < 4) return;
    const a = ringFlaeche(z);
    if ((k === 0 && a < 0) || (k > 0 && a > 0)) z = z.slice().reverse(); // links = innen
    const N: number[][] = [], U: number[][] = [];
    for (let i = 0; i + 1 < z.length; i++) {
      const [p0, p1] = [z[i], z[i + 1]], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      U.push([(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L]);
      const n = [-U[i][1] * d, U[i][0] * d];
      N.push(n);
      out.push([schliesse([plus(p0, n, 1), plus(p0, n, -1), plus(p1, n, -1), plus(p1, n, 1)])]);
    }
    const m = N.length;
    for (let i = 0; i < m; i++) {
      const pe = z[i], n1 = N[(i - 1 + m) % m], n2 = N[i], u1 = U[(i - 1 + m) % m], u2 = U[i];
      const kr = u1[0] * u2[1] - u1[1] * u2[0], c = u1[0] * u2[0] + u1[1] * u2[1];
      if (kr === 0 && c > 0) continue;
      const s = seite;
      if (!(s * kr < 0) && !(kr === 0 && c < 0)) continue; // läuft auf dieser Seite zusammen
      const q0 = plus(pe, n1, s), q1 = plus(pe, n2, s);
      let wx = s * (n1[0] + n2[0]), wy = s * (n1[1] + n2[1]);
      const wl = Math.hypot(wx, wy);
      if (wl > 0) { wx /= wl; wy /= wl; } else { wx = u1[0]; wy = u1[1]; }
      const mp = [pe[0] - wx * d / 2, pe[1] - wy * d / 2];
      if (c > -1 && Math.sqrt(2 / (1 + c)) <= 5) {
        const M = [pe[0] + s * (n1[0] + n2[0]) / (1 + c), pe[1] + s * (n1[1] + n2[1]) / (1 + c)];
        out.push([schliesse([mp, q0, M, q1])]);
      } else {
        const L = 5 * d, pr = (q: number[]) => (q[0] - pe[0]) * wx + (q[1] - pe[1]) * wy;
        const f0 = (L - pr(q0)) / (u1[0] * wx + u1[1] * wy), f1 = (L - pr(q1)) / (-(u2[0] * wx + u2[1] * wy));
        const b0 = [q0[0] + u1[0] * f0, q0[1] + u1[1] * f0], b1 = [q1[0] - u2[0] * f1, q1[1] - u2[1] * f1];
        out.push([schliesse([mp, q0, b0, b1, q1])]);
      }
    }
  });
  return out;
}

/** GEOS Distance::pointToSegment */
function punktZuStrecke(p: number[], A: number[], B: number[]): number {
  if (A[0] === B[0] && A[1] === B[1]) return Math.hypot(p[0] - A[0], p[1] - A[1]);
  const len2 = (B[0] - A[0]) * (B[0] - A[0]) + (B[1] - A[1]) * (B[1] - A[1]);
  const r = ((p[0] - A[0]) * (B[0] - A[0]) + (p[1] - A[1]) * (B[1] - A[1])) / len2;
  if (r <= 0) return Math.hypot(p[0] - A[0], p[1] - A[1]);
  if (r >= 1) return Math.hypot(p[0] - B[0], p[1] - B[1]);
  const s = ((A[1] - p[1]) * (B[0] - A[0]) - (A[0] - p[0]) * (B[1] - A[1])) / len2;
  return Math.abs(s) * Math.sqrt(len2);
}
/** LineIntersector.isInteriorIntersection: die Strecken treffen sich in einem Punkt, der nicht Endpunkt beider ist. */
function innenSchnitt(a: number[], b: number[], c: number[], d: number[]): boolean {
  const o1 = kreuz(a, b, c), o2 = kreuz(a, b, d), o3 = kreuz(c, d, a), o4 = kreuz(c, d, b);
  const gl = (p: number[], q: number[]) => p[0] === q[0] && p[1] === q[1];
  const endBeide = (p: number[]) => (gl(p, a) || gl(p, b)) && (gl(p, c) || gl(p, d));
  if (o1 * o2 < 0 && o3 * o4 < 0) return true; // echter Schnitt im Innern
  const punkte: number[][] = [];
  if (o1 === 0 && aufStrecke(c, a, b)) punkte.push(c);
  if (o2 === 0 && aufStrecke(d, a, b)) punkte.push(d);
  if (o3 === 0 && aufStrecke(a, c, d)) punkte.push(a);
  if (o4 === 0 && aufStrecke(b, c, d)) punkte.push(b);
  return punkte.some((p) => !endBeide(p));
}

/** shapely simplify(tol) (preserve_topology) für einen geschlossenen Ring: GEOS TaggedLineStringSimplifier (Douglas-Peucker,
 *  Mindestgrösse 4 Punkte, keine Schnitte mit Eingabe- und Ausgabestrecken), danach simplifyRingEndpoint. */
export function vereinfacheRing(P: number[][], tol: number): number[][] {
  const n = P.length;
  if (n < 4) return P;
  const MIN = 4, res: number[][][] = [], weg = new Set<number>(); // weg: entfernte Eingabestrecken (Index i = P[i]–P[i+1])
  const groesse = () => (res.length ? res.length + 1 : 0);
  const schlecht = (i: number, j: number, A: number[], B: number[]) => {
    for (const s of res) if (innenSchnitt(s[0], s[1], A, B)) return true;
    for (let k = 0; k + 1 < n; k++) {
      if (weg.has(k) || (k >= i && k < j)) continue;
      if (innenSchnitt(P[k], P[k + 1], A, B)) return true;
    }
    return false;
  };
  const abschnitt = (i: number, j: number, tiefe: number) => {
    tiefe += 1;
    if (i + 1 === j) { res.push([P[i], P[j]]); return; }
    let ok = true;
    if (groesse() < MIN && tiefe + 1 < MIN) ok = false;
    let maxD = -1, maxI = i;
    for (let k = i + 1; k < j; k++) { const dd = punktZuStrecke(P[k], P[i], P[j]); if (dd > maxD) { maxD = dd; maxI = k; } }
    if (maxD > tol) ok = false;
    if (ok && schlecht(i, j, P[i], P[j])) ok = false;
    if (ok) { for (let k = i; k < j; k++) weg.add(k); res.push([P[i], P[j]]); return; }
    abschnitt(i, maxI, tiefe);
    abschnitt(maxI, j, tiefe);
  };
  abschnitt(0, n - 1, 0);
  if (groesse() > MIN) {
    const f = res[0], l = res[res.length - 1];
    if (punktZuStrecke(f[0], l[0], f[1]) <= tol) {
      let ok = true;
      for (let k = 1; k + 1 < res.length && ok; k++) if (innenSchnitt(res[k][0], res[k][1], l[0], f[1])) ok = false;
      if (ok) { f[0] = l[0]; res.pop(); }
    }
  }
  return [...res.map((s) => s[0]), res[res.length - 1][1]];
}

/** Polygon(ring).is_valid für einen einfachen Ring: mindestens 3 verschiedene Punkte, Fläche, keine Selbstberührung. */
export function einfacherRing(r: number[][]): boolean {
  const z = r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r : [...r, r[0]];
  const m = z.length - 1;
  if (m < 3 || ringFlaeche(z) === 0) return false;
  for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
    const nachbar = j === i + 1 || (i === 0 && j === m - 1);
    const [a, b, c, d] = [z[i], z[i + 1], z[j], z[j + 1]];
    if (!nachbar) { if (streckeStrecke(a, b, c, d) === 0) return false; continue; }
    // Nachbarn: nur der gemeinsame Punkt, keine Überlappung (Rücklauf)
    const g = j === i + 1 ? b : a, x = j === i + 1 ? a : b, y = j === i + 1 ? d : c;
    if (kreuz(g, x, y) === 0 && (x[0] - g[0]) * (y[0] - g[0]) + (x[1] - g[1]) * (y[1] - g[1]) > 0) return false;
  }
  return true;
}

/** Punkte eines geschlossenen Rings weg (gerade Zwischenpunkte an den Stössen der Pufferstücke; GEOS hat sie nicht), die höchstens 1e-8 m neben der Geraden ihrer Nachbarn und zwischen ihnen liegen. */
export function ohneZwischenpunkte(r: number[][]): number[][] {
  let q = r.slice(0, -1);
  for (let weiter = true; weiter && q.length > 3;) {
    weiter = false;
    for (let i = 0; i < q.length && q.length > 3; i++) {
      const a = q[(i - 1 + q.length) % q.length], b = q[i], c = q[(i + 1) % q.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (!L) continue;
      const t = ((b[0] - a[0]) * (c[0] - a[0]) + (b[1] - a[1]) * (c[1] - a[1])) / (L * L);
      if (t > 0 && t < 1 && Math.abs(kreuz(a, c, b)) / L < 1e-8) { q.splice(i, 1); weiter = true; i--; }
    }
  }
  return [...q, q[0]];
}

/** Bounding Box [xmin, ymin, xmax, ymax] der Polygone (äussere Ringe genügen). */
function box(ps: Poly[]): number[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of ps) for (const [x, y] of p[0] ?? []) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}
/** Polygone auf das Rechteck R zuschneiden (Sutherland–Hodgman je Ring). Ringe ganz in R bleiben unverändert, Ringe ganz
 * ausserhalb fallen weg (ohne äusseren Ring das Polygon). Zusammenfallende Kanten auf dem Rand von R löst resolve2d auf. */
function zuschneiden(ps: Poly[], R: number[]): Poly[] {
  const out: Poly[] = [];
  for (const p of ps) {
    const aussen = p[0] ? ringZuschneiden(p[0], R) : [];
    if (aussen.length < 4) continue;
    const q: Ring[] = [aussen];
    for (let k = 1; k < p.length; k++) { const r = ringZuschneiden(p[k], R); if (r.length >= 4) q.push(r); }
    out.push(q);
  }
  return out;
}
function ringZuschneiden(r: Ring, R: number[]): Ring {
  const b = box([[r]]);
  if (b[0] >= R[0] && b[1] >= R[1] && b[2] <= R[2] && b[3] <= R[3]) return r; // ganz drin: unverändert
  if (b[2] < R[0] || b[0] > R[2] || b[3] < R[1] || b[1] > R[3]) return [];
  let pts = r.slice(0, r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? -1 : r.length);
  const seiten: [number, number, number][] = [[0, 1, R[0]], [0, -1, R[2]], [1, 1, R[1]], [1, -1, R[3]]]; // Achse, Richtung, Wert: drin = s·(v − w) ≥ 0
  for (const [ax, s, w] of seiten) {
    if (!pts.length) break;
    const drin = (p: number[]) => s * (p[ax] - w) >= 0, neu: number[][] = [];
    for (let i = 0; i < pts.length; i++) {
      const P = pts[i], Q = pts[(i + 1) % pts.length], dp = drin(P), dq = drin(Q);
      if (dp) neu.push(P);
      if (dp !== dq) {
        const t = (w - P[ax]) / (Q[ax] - P[ax]), X = [P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])];
        X[ax] = w; neu.push(X);
      }
    }
    pts = neu;
  }
  return pts.length >= 3 ? [...pts, pts[0]] : [];
}

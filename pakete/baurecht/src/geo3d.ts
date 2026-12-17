/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * geo3d-Funktionen in TypeScript (Schritt 1 aus reports/drafts/zielarchitektur-ts.md): die ersten 10 Gruppen, gleiche
 * Namen und Argumente wie tools/dispatcher/geo3d.py (Python bleibt die Referenz). Argumente und Ergebnisse sind WKT-Literale
 * (mit CRS) oder Zahlen; ein Fehler heisst «ungebunden» wie in Python.
 */
// Rückfallwerte der Funktionen (nur ohne Argument aus der Abfrage) aus der Ontologie (ivhba:MP_*), nicht als Zahl im Code
import { MESSPARAMETER } from './messparameter-vorgabe.ts';
import { CRS, type Geom, gleicheGeom, istLeer, lies, literal, ohneCrs, punkte, rundGleich, tins, zahlText as r } from './wkt.ts';
import { abstand, alsGeom, Ebene, entlang, flaeche, flaechenVon, gemeinsamerRand, huelle, innererPunkt, lage, lageVieler, linieInFlaechen, naechstePunkte,
  einfacherRing, linienAlsGeom, linienLaenge, linienVon, minRechteck, type Poly, polyFlaeche, ringFlaeche, ohneZwischenpunkte, schneidenFlaechen, schwerpunkt, vereinfacheRing,
  type Wasm2D } from './ebene.ts';
import { baryEins, boden, hoehenraster, nzVon, rastermaske, Suchgitter, TerrainTIN, ueberdeckteTeile, zellenPolygone, zi, zj, type Raster } from './raster.ts';

/** bk.RASTER_VEREINIGUNG_M */
const RASTER = 1e-6;
export const GEOF_DISTANCE = 'http://www.opengis.net/def/function/geosparql/distance';
export const UOM_METRE = 'http://www.opengis.net/def/uom/OGC/1.0/metre';
export type Wert = string | number | boolean;
export type Funktion = (...a: any[]) => Wert;

/** Die Funktionen mit der übergebenen ifc-lite-WASM (nur die 2D-Booleans werden gebraucht). */
/** Leert alle Zwischenspeicher einer geo3d-Instanz (einmal je Prüfung aufrufen, damit nichts wächst; TS.M3). */
export function leereZwischenspeicher(F: Record<string, Funktion>): void { INSTANZ.get(F)?.leerer.forEach((f) => f()); }
/**
 * Legt zu einem Literal die schon bekannte Geometrie in den Literal-Speicher von F (TS.M4), damit geo3d den Text nicht
 * einliest: etwa materialisiere mit den Netzen, aus denen es den TIN-Text schreibt. `text` ist genau das Literal, das
 * die Regeln an geo3d geben (mit CRS-Vorsatz); `geom` muss gleich lies(text) sein (Object.is je Zahl), sonst rechnet
 * geo3d mit anderen Zahlen als Python. pruefen = true liest den Text dennoch und wirft bei einem Unterschied (für Tests).
 * Gilt bis leereZwischenspeicher(F).
 */
export function vorbelege(F: Record<string, Funktion>, text: string, geom: Geom, pruefen = false): void {
  if (pruefen && !gleicheGeom(lies(text), geom)) throw new Error('vorbelege: geom ist nicht gleich lies(text)');
  INSTANZ.get(F)?.ablegen(text, geom);
}
const INSTANZ = new WeakMap<object, { leerer: (() => void)[]; ablegen: (s: string, x: Geom) => void }>();
/** Ablage der laufenden Instanz: geo3d-Ausgaben, die mit aus() aus einer Geometrie entstehen, kommen mit ihr in den
 * Speicher (TS.M4); spätere Regeln, die den Text wieder geben, lesen ihn nicht neu. Gesetzt während eines Aufrufs. */
let ablage: ((s: string, x: Geom) => void) | null = null;
/** Nur für Tests: sieht jede Ausgabe (Text, Geometrie), die abgelegt wird. */
export function beobachteAblage(f: ((s: string, x: Geom) => void) | null): void { beobachter = f; }
let beobachter: ((s: string, x: Geom) => void) | null = null;
/** aus(x) und die Geometrie zum Text ablegen. Nicht abgelegt wird, was beim Lesen anders herauskäme (-0 schreibt
 * sich als 0.0). */
const aus = (x: Geom): string => {
  const s = literal(x);
  if (ablage && rundGleich(x)) { beobachter?.(s, x); ablage(s, x); }
  return s;
};
/** Grenze des Literal-Speichers: Einträge und Zeichen (Sicherung, falls niemand je Prüfung leert). */
const MERK_EINTRAEGE = 4096, MERK_ZEICHEN = 2e8;

/** Höhe der Ebene von Dreieck t an (e, n), wenn (e, n) im Grundriss höchstens tol m vom Dreieck entfernt liegt, sonst NaN (D7). */
/** DK.2: Höhe der Ebene des Dreiecks t bei (e, n), wenn das Dreieck im Grundriss höchstens tol daneben liegt (mit der Dachneigung
 *  fortgesetzt), höchstens bis zu seiner höchsten Ecke; sonst NaN. Senkrechte Dreiecke: NaN. */
function naechsteHoehe(T: Float64Array, t: number, e: number, n: number, tol: number): number {
  const o = t * 9, z = ebeneNah(T, t, e, n, tol);
  return z === z ? Math.min(z, Math.max(T[o + 2], T[o + 5], T[o + 8])) : NaN;
}

function ebeneNah(T: Float64Array, t: number, e: number, n: number, tol: number): number {
  const o = t * 9, ax = T[o], ay = T[o + 1];
  const v0x = T[o + 3] - ax, v0y = T[o + 4] - ay, v1x = T[o + 6] - ax, v1y = T[o + 7] - ay, v2x = e - ax, v2y = n - ay;
  const d00 = v0x * v0x + v0y * v0y, d01 = v0x * v1x + v0y * v1y, d11 = v1x * v1x + v1y * v1y;
  const den = d00 * d11 - d01 * d01;
  if (!(Math.abs(den) > 1e-12)) return NaN; // senkrecht, wie baryEins
  const kd = (px: number, py: number, qx: number, qy: number) => {
    const dx = qx - px, dy = qy - py, L = dx * dx + dy * dy, s = L > 0 ? Math.max(0, Math.min(1, ((e - px) * dx + (n - py) * dy) / L)) : 0;
    return Math.hypot(e - px - s * dx, n - py - s * dy);
  };
  if (Math.min(kd(ax, ay, T[o + 3], T[o + 4]), kd(T[o + 3], T[o + 4], T[o + 6], T[o + 7]), kd(T[o + 6], T[o + 7], ax, ay)) > tol) return NaN;
  const d20 = v2x * v0x + v2y * v0y, d21 = v2x * v1x + v2y * v1y;
  const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
  return (1 - v - w) * T[o + 2] + v * T[o + 5] + w * T[o + 8];
}

export function geo3d(wasm: Wasm2D): Record<string, Funktion> {
  const E = new Ebene(wasm);
  const leerer: (() => void)[] = [];
  // Literal → eingelesene Geometrie, für alle Funktionen gemeinsam (wie geo3d._TINS_MERK). Schlüssel ist der Text selbst:
  // gleiches String-Objekt kostet ~0.001 ms, eine inhaltsgleiche Kopie ~0.4 ms bei 4 MB, Einlesen ~50 ms (TS.M3).
  // Früher: ab 256 Einträgen alles weg, auch die grossen TINs (korpus-alle: 279 grosse Texte 721-mal gelesen).
  const merk = new Map<string, Geom>();
  let merkZeichen = 0;
  leerer.push(() => { merk.clear(); merkZeichen = 0; });
  const ablegen = (s: string, x: Geom) => {
    if (merk.has(s)) return;
    if (merk.size >= MERK_EINTRAEGE || merkZeichen + s.length > MERK_ZEICHEN) { merk.clear(); merkZeichen = 0; }
    merk.set(s, x); merkZeichen += s.length;
  };
  const g = (s: string): Geom => {
    let x = merk.get(s);
    if (!x) { x = ausTeilen(s) ?? lies(s); ablegen(s, x); }
    return x;
  };
  /** TS.M8: eine Sammlung, die die Kette aus Literalen zusammensetzt (GEOMETRYCOLLECTION Z (<crs> TIN Z …, <crs> TIN Z …)), aus
   *  den schon gemerkten Teilen statt neu gelesen (ueberdeckteTeile M0 Bassersdorf: 2 Sammlungen, 13 MB, ~110 ms). Nur wenn jedes
   *  Teil gemerkt ist; lies(Sammlung) gibt dieselben Teile (vorbelege: Geometrie = lies(Text)). */
  const ausTeilen = (s: string): Geom | null => {
    const kopf = 'GEOMETRYCOLLECTION Z (<';
    if (!s.startsWith(kopf) || !s.endsWith(')') || !merk.size) return null;
    const teile = s.slice(kopf.length - 1, -1).split(', <'), gs: Geom[] = [];
    for (let i = 0; i < teile.length; i++) {
      const y = merk.get(i ? '<' + teile[i] : teile[i]);
      if (!y) return null;
      gs.push(y);
    }
    return { t: 'GeometryCollection', g: gs } as Geom;
  };

  /** geo3d._projektion: Vereinigung der Dreiecke im Grundriss (Fläche > min), Rand nicht eingerastet (GEOS: grid 1e-6). */
  const projektion = (T: Float64Array, min: number): Poly[] => {
    const ps: Poly[] = [];
    for (let k = 0; k < T.length; k += 9) {
      const r = [[T[k], T[k + 1]], [T[k + 3], T[k + 4]], [T[k + 6], T[k + 7]], [T[k], T[k + 1]]];
      const a = ((r[1][0] - r[0][0]) * (r[2][1] - r[0][1]) - (r[2][0] - r[0][0]) * (r[1][1] - r[0][1])) / 2;
      if (!(Math.abs(a) > min)) continue;
      // Nadeln schmaler als das Raster 1e-6 fallen weg: GEOS rastet sie in union_all(grid_size=1e-6) zu einer Linie ein
      const l = Math.max(Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]), Math.hypot(r[0][0] - r[2][0], r[0][1] - r[2][1]));
      if (2 * Math.abs(a) / l >= RASTER) ps.push([r]);
    }
    return E.vereinige(ps, 1e-6); // bk.RASTER_VEREINIGUNG_M
  };

  // ---- Höhenraster (ueberdeckteTeile, umgrenzungsanteil, volumenTeil), gemerkt je Argumente wie die lru_cache in geo3d.py
  const terrainMerk = new Map<string, ReturnType<typeof boden>>();
  const bodenFn = (terrain: string) => {
    let f = terrainMerk.get(terrain);
    if (!f) {
      f = boden(tins(g(terrain))[0].T);
      terrainMerk.clear(); terrainMerk.set(terrain, f);
    }
    return f;
  };
  const alle = (s: string) => {
    const L = tins(g(s)).map((t) => t.T), n = L.reduce((a, t) => a + t.length, 0), out = new Float64Array(n);
    let o = 0; for (const t of L) { out.set(t, o); o += t.length; }
    return out;
  };
  let teileMerk: { k: unknown[]; v: ReturnType<typeof rechneTeile> } | null = null;
  const grundrissMerk = new Map<string, string>();
  leerer.push(() => { terrainMerk.clear(); teileMerk = null; grundrissMerk.clear(); });
  function rechneTeile(gc: string, gw: string, terrain: string, zmin: number, zmax: number, nmax: number) {
    const bf = bodenFn(terrain);
    const r = hoehenraster(alle(gc), bf, zmin, zmax, nmax);
    if (!r || !gw || gw.includes('EMPTY')) return null;
    const m = rastermaske(alle(gw), r, bf);
    if (!m) return null;
    return { r, ...ueberdeckteTeile(r, m) };
  }
  const teile = (...a: [string, string, string, number, number, number]) => {
    // Schlüssel: die Argumente selbst, einzeln verglichen (kein Zusammenfügen von 13 MB Text je Aufruf; Tempo, TS.M2)
    if (!teileMerk || teileMerk.k.some((x, i) => x !== a[i])) teileMerk = { k: a, v: rechneTeile(...a) };
    return teileMerk.v;
  };
  const teilNr = (teil: string, t: { r: Raster; nr: Int32Array }) => {
    const p = innererPunkt(flaechenVon(g(teil)));
    if (!p) return 0;
    return t.nr[zj(t.r, p[1]) * t.r.nx + zi(t.r, p[0])];
  };
  const sammlung = (gs: Geom[]) => aus({ t: 'GeometryCollection', g: gs });
  const zwei = (x: Geom) => flaechenVon(x);

  const F: Record<string, Funktion> = {
    minZ: (s: string) => {
      const ts = tins(g(s));
      let m = Infinity;
      if (ts.length) { for (const { T } of ts) for (let i = 2; i < T.length; i += 3) if (T[i] < m) m = T[i]; return m; }
      for (const p of punkte(g(s))) if (p[2] < m) m = p[2];
      return m;
    },
    maxZ: (s: string) => {
      const ts = tins(g(s));
      let m = -Infinity;
      if (ts.length) { for (const { T } of ts) for (let i = 2; i < T.length; i += 3) if (T[i] > m) m = T[i]; return m; }
      for (const p of punkte(g(s))) if (p[2] > m) m = p[2];
      return m;
    },
    mitte2D: (s: string) => { // Mittel der verschiedenen Eckpunkte des ersten TIN
      const T = tins(g(s))[0].T, seen = new Set<string>();
      let e = 0, n = 0, k = 0;
      for (let i = 0; i < T.length; i += 3) {
        const key = `${T[i]},${T[i + 1]},${T[i + 2]}`;
        if (!seen.has(key)) { seen.add(key); e += T[i]; n += T[i + 1]; k++; }
      }
      return CRS + `POINT(${e / k} ${n / k})`;
    },
    laenge2D: (s: string) => linienVon(g(s)).reduce((a, l) => a + linienLaenge(l), 0),
    flaeche2D: (s: string) => {
      const x = g(s);
      if (!ohneCrs(s).startsWith('TIN') && !s.includes('TIN')) return flaeche(flaechenVon(x));
      return flaeche(projektion(tins(x)[0].T, 1e-8)); // bk.op_grundrissprojektion (Fläche > 1e-8)
    },
    grundriss: (s: string) => {
      // TS.M7: gemerkt je Literal (die Kette fragt dieselbe Wand mehrfach, M0 Bassersdorf 793 Aufrufe), geleert je Prüfung
      let v = grundrissMerk.get(s);
      if (v !== undefined) return v;
      const pr = tins(g(s)).flatMap(({ T }) => projektion(T, 1e-9));
      v = tins(g(s)).length ? aus(alsGeom(E.vereinige(pr, 1e-6))) : CRS + 'GEOMETRYCOLLECTION EMPTY';
      if (grundrissMerk.size > 4096) grundrissMerk.clear();
      grundrissMerk.set(s, v);
      return v;
    },
    anzahlTeile: (s: string) => {
      const x = g(s);
      if (istLeer(x)) return 0;
      return 'g' in x ? x.g.length : 1;
    },
    teil: (s: string, i: number) => {
      const x = g(s);
      if (!('g' in x)) { if (i === 1) return aus(x); throw new Error('teil: Index'); }
      const y = x.g[Math.trunc(i) - 1];
      if (y === undefined) throw new Error('teil: Index');
      if (x.t === 'GeometryCollection') return aus(y as Geom);
      if (x.t === 'MultiLineString') return aus({ t: 'LineString', c: y as any });
      if (x.t === 'MultiPolygon') return aus({ t: 'Polygon', r: y as any });
      return aus({ t: 'Point', c: y as any });
    },
    vereinige: (s: string) => {
      const x = g(s);
      if (x.t !== 'GeometryCollection' || !x.g.length) return CRS + 'GEOMETRYCOLLECTION EMPTY';
      const teile = x.g.filter((y) => !istLeer(y));
      if (teile.every((y) => y.t === 'Polygon' || y.t === 'MultiPolygon')) {
        const u = E.vereinige(zwei(x));
        return u.length ? aus(alsGeom(u)) : CRS + 'GEOMETRYCOLLECTION EMPTY';
      }
      // TS.M: mit Linien und Punkten wie GEOS union_all: Flächen vereinigt, Linien geknotet und ohne die Stücke in den Flächen,
      // Punkte ohne die auf Flächen oder Linien; als Sammlung wie GEOS: Punkte, Flächen, Linien je einzeln
      const fl = E.vereinige(teile.flatMap((y) => flaechenVon(y)));
      const st: number[][][] = [];
      for (const y of teile) if (y.t === 'LineString' || y.t === 'MultiLineString') for (const l of linienVon(y)) for (let i = 0; i + 1 < l.length; i++) st.push([p2(l[i]), p2(l[i + 1])]);
      const rand = fl.flatMap((p) => p.flatMap((r) => r.slice(0, -1).map((q, i) => [q, r[i + 1]])));
      const aussen = knoteStrecken([...st, ...rand]).filter(([a, b]) => {
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        return lageVieler(m, fl) < 0 && st.some(([c, d]) => Math.abs(kreuzVon(c, d, m)) <= 1e-9 * Math.hypot(d[0] - c[0], d[1] - c[1]) && zwischen(m, c, d));
      });
      const pu = teile.filter((y) => y.t === 'Point' || y.t === 'MultiPoint').flatMap((y) => punkte(y).map(p2))
        .filter((q) => lageVieler(q, fl) < 0 && !aussen.some(([c, d]) => Math.abs(kreuzVon(c, d, q)) <= 1e-12 && zwischen(q, c, d)));
      const nur = [fl.length, aussen.length, pu.length].filter(Boolean).length;
      if (!nur) return CRS + 'GEOMETRYCOLLECTION EMPTY';
      if (nur === 1) return aus(fl.length ? alsGeom(fl) : aussen.length ? linienAlsGeom(aussen) : pu.length === 1 ? { t: 'Point', c: pu[0] } as Geom : { t: 'MultiPoint', g: pu } as Geom);
      const out: Geom[] = [...pu.map((c) => ({ t: 'Point', c }) as Geom), ...fl.map((r) => ({ t: 'Polygon', r }) as Geom),
        ...aussen.map((c) => ({ t: 'LineString', c }) as Geom)];
      return aus({ t: 'GeometryCollection', g: out } as Geom);
    },
    differenz: (a: string, b: string) => aus(alsGeom(E.differenz(zwei(g(a)), zwei(g(b))))),
    // ANB.1: die Teile von a ohne b als Sammlung von Polygonen, nur Teile ab der Mindestfläche (Rechenreste an gemeinsamen Wänden fallen weg)
    // SCH.2: Fugen schliessen und vereinfachen wie beim Umriss (flucht), erst dann die Mindestfläche; sonst fällt eine bündige Wand
    //   als eigenes kleines Stück weg (Kleinbaute Modell E Dürnten)
    restTeile: (a: string, b: string, mf: number, s: number, v: number, bt: number) => {
      const roh = E.differenz(zwei(g(a)), zwei(g(b)));
      const zu = bt > 0 && roh.length > 1 ? E.gehrung(E.vereinige(roh.flatMap((p) => E.gehrung([p], bt))), -bt) : roh;
      const teile = zu.flatMap((p) => {
        const q = E.gehrung(E.gehrung([[p[0]]], s), -s);
        if (q.length !== 1) return [];
        const r = vereinfacheRing(ringAbFestemPunkt(imUhrzeiger(q[0][0])), v);
        return Math.abs(ringFlaeche(r)) >= mf ? [{ t: 'Polygon', r: [r] } as Geom] : [];
      });
      return aus({ t: 'GeometryCollection', g: teile } as Geom);
    },
    /** FIX1/F1: der Teil einer Absturzsicherung, der der Seite am nächsten liegt. Die Kanten ihrer Dreiecke (ohne TIN: ihre Ecken) werden
     *  alle `schritt` m abgetastet; ein Punkt gehört zur Seite, wenn keine andere Seite des Umrisses näher liegt (gleich weit: zu beiden).
     *  Leer, wenn die Punkte der Seite nicht mindestens zwei Schritte entlang der Seite reichen (nur eine Ecke). MULTIPOINT Z. */
    teilZurSeite: (teil: string, seite: string, umriss: string, schritt: number) => {
      const u = g(umriss);
      if (u.t !== 'Polygon' || !u.r.length) return mpWkt([]);
      const k = u.r[0], S: number[][][] = [];
      for (let i = 0; i + 1 < k.length; i++) if (Math.hypot(k[i + 1][0] - k[i][0], k[i + 1][1] - k[i][1]) > 1e-6) S.push([k[i], k[i + 1]]);
      const [[x0, y0], [x1, y1]] = linieEnden(g(seite));
      const dSeg = (p: number[], a: number[], b: number[]) => {
        const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
        return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
      };
      const T = tins(g(teil)), roh: number[][] = [];
      if (!T.length) roh.push(...punkte(g(teil)).map((p) => [p[0], p[1], p[2] ?? 0]));
      for (const { T: t } of T) for (let i = 0; i + 8 < t.length; i += 9) {
        const E3 = [[t[i], t[i + 1], t[i + 2]], [t[i + 3], t[i + 4], t[i + 5]], [t[i + 6], t[i + 7], t[i + 8]]];
        for (let j = 0; j < 3; j++) {
          const a = E3[j], b = E3[(j + 1) % 3], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / schritt));
          for (let m = 0; m <= n; m++) roh.push([a[0] + (b[0] - a[0]) * m / n, a[1] + (b[1] - a[1]) * m / n, a[2] + (b[2] - a[2]) * m / n]);
        }
      }
      const P = roh.filter((p) => { const d = dSeg(p, [x0, y0], [x1, y1]); return S.every((s) => d <= dSeg(p, s[0], s[1]) + 1e-6); });
      const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L;
      let lo = Infinity, hi = -Infinity;
      for (const p of P) { const s = (p[0] - x0) * ux + (p[1] - y0) * uy; if (s < lo) lo = s; if (s > hi) hi = s; }
      if (!P.length || hi - lo < 2 * schritt) return mpWkt([]);
      return mpWkt(P);
    },
    schnitt: (a: string, b: string) => {
      const A = g(a), B = g(b), fa = zwei(A), fb = zwei(B);
      const la = fa.length ? [] : linienVon(A), lb = fb.length ? [] : linienVon(B);
      if (fa.length && fb.length) {
        const r = E.schnitt(fa, fb);
        if (r.length) return aus(alsGeom(r));
        const rand = gemeinsamerRand(fa, fb);
        if (rand.length) return aus(linienAlsGeom(rand));
        // TS.M: nur Punkte gemeinsam (Ecke auf dem Rand der anderen Fläche): POINT bzw. MULTIPOINT wie GEOS
        const ber: number[][] = [];
        for (const [P, Q] of [[fa, fb], [fb, fa]]) for (const p of P) for (const q of p.flat())
          if (Q.some((x) => lage(q, x) === 0) && !ber.some((b) => b[0] === q[0] && b[1] === q[1])) ber.push([q[0], q[1]]);
        if (ber.length === 1) return aus({ t: 'Point', c: ber[0] } as Geom);
        if (ber.length > 1) return aus({ t: 'MultiPoint', g: ber } as Geom);
        return aus({ t: 'Polygon', r: [] });
      }
      if (la.length && fb.length) return aus(linienAlsGeom(linieInFlaechen(la, fb)));
      if (lb.length && fa.length) return aus(linienAlsGeom(linieInFlaechen(lb, fa)));
      if (istLeer(A) || istLeer(B)) return aus(fa.length || fb.length ? { t: 'Polygon', r: [] } : { t: 'LineString', c: [] });
      return aus(linieSchnittLinie(linienVon(A), linienVon(B)));
    },
    [GEOF_DISTANCE]: (a: string, b: string, uom: string) => {
      if (uom !== UOM_METRE) throw new Error(`geof:distance: nur uom:metre, nicht ${uom}`);
      for (const w of [a, b]) { const v = w.trim(); if (v.startsWith('<') && !v.slice(0, v.indexOf('>')).includes('EPSG/0/2056')) throw new Error('geof:distance: nur EPSG:2056'); }
      const A = g(a), B = g(b);
      if (istLeer(A) || istLeer(B)) throw new Error('geof:distance: leere Geometrie');
      return abstand(A, B);
    },
    // Die Linie, auf der geof:distance misst (Punkt auf a, Punkt auf b)
    kuerzesteLinie: (a: string, b: string) => {
      const A = g(a), B = g(b);
      if (istLeer(A) || istLeer(B)) throw new Error('geo3d:kuerzesteLinie: leere Geometrie');
      const [p, q] = naechstePunkte(A, B);
      if (Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1]) - abstand(A, B)) > 1e-6) throw new Error('geo3d:kuerzesteLinie: eine Geometrie liegt in der anderen');
      return CRS + `LINESTRING (${r(p[0])} ${r(p[1])}, ${r(q[0])} ${r(q[1])})`;
    },
    // Je Grenze die kürzeste Linie von der Fassadenflucht. Ein Teilstück der Parzellengrenze gehört zur Flucht, die unter allen des
    //   Baukörpers am nächsten liegt (gleich nah: die näher an der Mitte des Teilstücks, dann die erste in `alle`, «|»-getrennt).
    //   KRZ.2: aufeinanderfolgende Teilstücke derselben Flucht sind eine Grenze (ein Bogen aus kurzen Kanten: eine Linie).
    //   art 0: Linien bis zur Grenze; art 1: Linien, die eine Baulinie davor kappt.
    //   ECK.1, TF.1: mit vorne (Parzellenrand im Streifen lotrecht vor der Seite, wie ivhba:grenzAbstandRezept) gehört jedes Teilstück
    //   mit Rand im Streifen zur Seite, die Linie geht lotrecht bis zu diesem Rand, ohne Baulinie; die kürzeste ist die des Urteils
    //   ivhb:grenzAbstand der Seite. Eine Grenze ohne Rand im Streifen (nur über die Ecke) bekommt keine Linie; art 1 dann keine.
    grenzLinien: (flucht: string, alle: string, parzelle: string, baulinien: string, art: number, vorne?: string) => {
      const fl = String(alle).split('|').filter((x) => x.trim()), ich = fl.indexOf(String(flucht));
      if (ich < 0) throw new Error('geo3d:grenzLinien: Flucht nicht in alle');
      const G = fl.map((x) => g(x)), BL = String(baulinien).trim() ? linienVon(g(baulinien)) : [], aus: string[] = [];
      const VS: number[][][] = [];
      if (vorne !== undefined) { const V = g(vorne); if (!istLeer(V)) for (const l of linienVon(V)) for (let i = 0; i + 1 < l.length; i++) VS.push([l[i], l[i + 1]]); }
      for (const poly of flaechenVon(g(parzelle))) {
        // je Teilstück: gehört es zu dieser Flucht, und ihre Linie (null: gehört nicht, oder Linie der anderen Art)
        const TS = grenzTeilstuecke(poly[0]);
        // TF.1: jedes Stück des Rands im Streifen zum nächsten Teilstück (Mitte, höchstens 0,5 m: Teilstücke fassen fast gerade Kanten
        //   zusammen und lassen kurze weg, die Stücke liegen auf den Kanten)
        const VZ = VS.map(([a, b]) => { const M: Geom = { t: 'Point', c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] } as Geom;
          const ds = TS.map(([p0, p1]) => abstand(M, { t: 'LineString', c: [p0, p1] } as Geom)), dm = Math.min(...ds);
          return dm <= 0.5 ? ds.indexOf(dm) : -1; });
        const je = TS.map(([p0, p1], ti) => {
          const T: Geom = { t: 'LineString', c: [p0, p1] } as Geom;
          if (vorne !== undefined) {
            const st = VS.filter(([a, b], vi) => VZ[vi] === ti && Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9);
            if (!st.length || art === 1) return { meins: st.length > 0, l: null };
            const [p, q] = naechstePunkte(G[ich], { t: 'MultiLineString', g: st } as Geom);
            return { meins: true, l: { p, ende: q, d: Math.hypot(q[0] - p[0], q[1] - p[1]) } };
          }
          const ds = G.map((x) => (istLeer(x) ? Infinity : abstand(x, T))), dmin = Math.min(...ds);
          if (!Number.isFinite(dmin)) return { meins: false, l: null };
          const M: Geom = { t: 'Point', c: [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2] } as Geom;
          const gleich = ds.map((d, i) => (d <= dmin + 1e-6 ? abstand(G[i], M) : Infinity)), mmin = Math.min(...gleich);
          if (gleich.findIndex((m) => m <= mmin + 1e-6) !== ich) return { meins: false, l: null };
          const [p, q] = naechstePunkte(G[ich], T);
          let ende = q, dk = Infinity;
          for (const z of BL) for (let i = 0; i + 1 < z.length; i++) {
            const x = streckenSchnitt(p, q, z[i], z[i + 1]);
            const e = x ? Math.hypot(x[0] - p[0], x[1] - p[1]) : Infinity;
            if (e > 0.01 && e < dk) { dk = e; ende = x!; }
          }
          return { meins: true, l: (art === 1) !== Number.isFinite(dk) ? null : { p, ende, d: Math.hypot(ende[0] - p[0], ende[1] - p[1]) } };
        });
        // Grenzen: Folgen aufeinanderfolgender eigener Teilstücke (ringförmig)
        const n = je.length, start = je.findIndex((x, i) => x.meins && !je[(i - 1 + n) % n].meins);
        const folgen: (typeof je)[] = [];
        if (start < 0) { if (je.some((x) => x.meins)) folgen.push(je); }
        else for (let k = 0; k < n; k++) {
          const i = (start + k) % n;
          if (!je[i].meins) continue;
          if (!je[(i - 1 + n) % n].meins || !folgen.length) folgen.push([]);
          folgen[folgen.length - 1].push(je[i]);
        }
        for (const f of folgen) {
          const best = f.reduce<{ p: number[]; ende: number[]; d: number } | null>((a, x) => (x.l && (!a || x.l.d < a.d - 1e-9) ? x.l : a), null);
          if (best) aus.push(`(${r(best.p[0])} ${r(best.p[1])}, ${r(best.ende[0])} ${r(best.ende[1])})`);
        }
      }
      if (!aus.length) throw new Error('geo3d:grenzLinien: keine Linie');
      return CRS + 'MULTILINESTRING (' + aus.join(', ') + ')';
    },
    // STR.1 (David 16.12.2026): Abschnitt i (ab 0) der Parzellengrenze an der Strasse: Kanten des äusseren Rings, die höchstens ang vom
    //   Strassengebiet liegen (2 der Punkte bei 1/4, 1/2, 3/4; eine Kante, die nur mit der Ecke anstösst, nicht), aufeinanderfolgend zusammengefasst; geteilt nur an einem Knick: wo die Sehnen über laenge davor und danach um
    //   mehr als knick (Grad) abweichen, am stärksten Punkt, und (TF.2) wo die Strassenparzelle wechselt. Eine Kurve aus kurzen Kanten bleibt ein Abschnitt. Ohne Abschnitt i: Fehler
    strassenAbschnitt: (parzelle: string, strassen: string, ang: number, laenge: number, knick: number, i: number) => {
      const S = g(strassen), ring = flaechenVon(g(parzelle))[0]?.[0] ?? [];
      const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const pts = ring.length > 1 && d(ring[0], ring[ring.length - 1]) < 1e-9 ? ring.slice(0, -1) : ring, m = pts.length;
      if (m < 3 || istLeer(S)) throw new Error('geo3d:strassenAbschnitt: keine Grenze oder keine Strasse');
      const nah = (x: number, y: number) => abstand(S, { t: 'Point', c: [x, y] } as Geom) <= ang;   // Kante liegt an: 2 von 3 Punkten (1/4, 1/2, 3/4)
      const an = pts.map((p, k) => { const q = pts[(k + 1) % m]; return [0.25, 0.5, 0.75].filter((u) => nah(p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1]))).length >= 2; });
      const zuege: number[][][] = [];
      if (an.every(Boolean)) {   // ganz an Strassen: Ring ab der stärksten Ecke
        const dreh = pts.map((p, k) => { const a = pts[(k - 1 + m) % m], b = pts[(k + 1) % m]; const x = Math.abs(Math.atan2(p[1] - a[1], p[0] - a[0]) - Math.atan2(b[1] - p[1], b[0] - p[0])) * 180 / Math.PI % 360; return x > 180 ? 360 - x : x; });
        const k0 = dreh.indexOf(Math.max(...dreh));
        zuege.push([...pts.slice(k0), ...pts.slice(0, k0), pts[k0]]);
      }
      else {
        const start = an.findIndex((x, k) => !x && an[(k + 1) % m]);
        let z: number[][] | null = null;
        for (let s = 1; s <= m; s++) {
          const k = (start + s) % m;
          if (an[k]) { if (!z) { z = [pts[k]]; zuege.push(z); } z.push(pts[(k + 1) % m]); } else z = null;
        }
      }
      const abschnitte: number[][][] = [];
      for (const z of zuege) {
        const s: number[] = [0];
        for (let k = 1; k < z.length; k++) s.push(s[k - 1] + d(z[k - 1], z[k]));
        const bei = (x: number) => {   // Punkt auf dem Zug bei Bogenlänge x (geklemmt)
          const y = Math.max(0, Math.min(s[s.length - 1], x));
          let k = 1; while (k < s.length - 1 && s[k] < y) k++;
          const u = s[k] > s[k - 1] ? (y - s[k - 1]) / (s[k] - s[k - 1]) : 0;
          return [z[k - 1][0] + u * (z[k][0] - z[k - 1][0]), z[k - 1][1] + u * (z[k][1] - z[k - 1][1])];
        };
        const w = (p: number[], q: number[]) => Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI;
        const ab = z.map((p, k) => {
          if (k === 0 || k === z.length - 1) return 0;
          const v = bei(s[k] - laenge), h = bei(s[k] + laenge);
          if (d(v, p) < 1e-9 || d(p, h) < 1e-9) return 0;
          const x = Math.abs(w(v, p) - w(p, h)) % 360; return x > 180 ? 360 - x : x;
        });
        const teil: number[] = [];   // Teilungspunkte: je zusammenhängende Strecke über knick der stärkste
        for (let k = 1; k < z.length - 1; k++) if (ab[k] > knick) {
          let j = k; while (j + 1 < z.length - 1 && ab[j + 1] > knick && s[j + 1] - s[j] <= laenge) j++;   // derselbe Knick: nah beieinander
          let best = k; for (let q = k; q <= j; q++) if (ab[q] > ab[best]) best = q;
          teil.push(best); k = j;
        }
        // TF.2: auch dort, wo die Strassenparzelle wechselt (die nächste der Sammlung zur Kantenmitte)
        const glieder = S.t === 'GeometryCollection' ? S.g : [S];
        if (glieder.length > 1) {
          const zu = z.slice(0, -1).map((p, k) => { const q = z[k + 1], mp = { t: 'Point', c: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] } as Geom;
            let best = 0, bd = Infinity; glieder.forEach((x, j) => { const e = abstand(x, mp); if (e < bd - 1e-9) { bd = e; best = j; } }); return best; });
          for (let k = 1; k < z.length - 1; k++) if (zu[k] !== zu[k - 1] && !teil.includes(k)) teil.push(k);
          teil.sort((x, y) => x - y);
        }
        let von = 0;
        for (const q of [...teil, z.length - 1]) { abschnitte.push(z.slice(von, q + 1)); von = q; }
      }
      const x = abschnitte[i];
      if (!x || x.length < 2) throw new Error('geo3d:strassenAbschnitt: kein Abschnitt ' + i);
      return CRS + 'LINESTRING (' + x.map((p) => `${r(p[0])} ${r(p[1])}`).join(', ') + ')';
    },
    abstand2D: (a: string, b: string) => {
      const P = punkte(g(a));
      if (!P.length) throw new Error('geo3d:abstand2D: keine Punkte');
      return Math.round(abstand(huelle(P.map((p) => [p[0], p[1]])), g(b)) * 1e6) / 1e6;
    },
    enthaelt2D: (a: string, b: string) => {
      const A = zwei(g(a)), B = g(b);
      if (!A.length || istLeer(B)) return false;
      if (B.t === 'Point') return A.some((p) => lage(B.c!, p) === 1);
      // TS.M: GEOS contains für andere Geometrien: nichts von B ausserhalb von A, etwas von B echt innen
      const fb = flaechenVon(B), lb = linienVon(B), pb = punkte(B).map(p2);
      if (pb.some((q) => lageVieler(q, A) < 0)) return false;
      if (fb.length) return flaeche(E.differenz(fb, A)) <= 1e-12 * Math.max(1, flaeche(fb)) && flaeche(fb) > 0;
      if (lb.length) {
        const L = lb.reduce((a, l) => a + linienLaenge(l), 0), innen = linieInFlaechen(lb, A).reduce((a, l) => a + linienLaenge(l), 0);
        if (Math.abs(L - innen) > 1e-9 * Math.max(1, L)) return false;
        // echt innen: ein Ecken- oder Mittelpunkt nicht auf dem Rand
        return lb.some((l) => l.some((q, i) => lageVieler(p2(q), A) === 1 || (i + 1 < l.length && lageVieler([(q[0] + l[i + 1][0]) / 2, (q[1] + l[i + 1][1]) / 2], A) === 1)));
      }
      return pb.some((q) => lageVieler(q, A) === 1);
    },
    /** TF.3: die Teile der Fläche links der gerichteten Linie: die Fläche an der Linie geteilt (Puffer 1 mm), je Teil die Seite am Eckpunkt,
     *  der der Linie am nächsten liegt, gegen die nächste Strecke. Bei den Abstandslinien liegt die wirksame Seite (Wald, Gewässer) links. */
    linksTeile: (fl: string, linie: string) => {
      const L = linienVon(g(linie)).map((l) => l.map(p2));
      const naechste = (q: number[]) => {
        let d = Infinity, sg = 0;
        for (const l of L) for (let i = 0; i + 1 < l.length; i++) {
          const [a, b] = [l[i], l[i + 1]], vx = b[0] - a[0], vy = b[1] - a[1], ll = vx * vx + vy * vy;
          const t = ll > 0 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / ll)) : 0;
          const di = Math.hypot(q[0] - a[0] - t * vx, q[1] - a[1] - t * vy);
          if (di < d) { d = di; sg = Math.sign(vx * (q[1] - a[1]) - vy * (q[0] - a[0])); }
        }
        return [d, sg];
      };
      const teile = E.differenz(zwei(g(fl)), E.puffer(g(linie), 0.001));
      const links = teile.filter((p) => {
        let best = Infinity, sg = 0;
        for (const q of p[0]) { const [d, s0] = naechste(q); if (d > 1e-4 && d < best) { best = d; sg = s0; } }
        return sg > 0;
      });
      return links.length ? aus(alsGeom(links)) : CRS + 'POLYGON EMPTY';
    },
    puffer: (s: string, d: number) => {
      const x = g(s);
      if (istLeer(x)) return CRS + 'POLYGON EMPTY';
      return aus(alsGeom(E.puffer(x, d)));
    },
    ueberdeckteTeile: (gc: string, gw: string, terrain: string, zmin: number, zmax: number, nmax: number) => {
      const t = teile(gc, gw, terrain, zmin, zmax, nmax);
      if (!t) return CRS + 'GEOMETRYCOLLECTION EMPTY';
      const gs: Geom[] = [];
      for (let k = 1; k <= t.n; k++) gs.push(alsGeom(zellenPolygone(t.r, t.nr, k)));
      return sammlung(gs);
    },
    umgrenzungsanteil: (teil: string, gc: string, gw: string, terrain: string, zmin: number, zmax: number, nmax: number) => {
      const t = teile(gc, gw, terrain, zmin, zmax, nmax);
      if (!t) throw new Error('Teil nicht im Raster');
      const k = teilNr(teil, t);
      if (k === 0 || t.kanten[k] === 0) throw new Error('Teil nicht im Raster');
      return t.an[k] / t.kanten[k];
    },
    volumenTeil: (teil: string, gc: string, gw: string, terrain: string, zmin: number, zmax: number, nmax: number) => {
      const t = teile(gc, gw, terrain, zmin, zmax, nmax);
      if (!t) throw new Error('Teil nicht im Raster');
      const k = teilNr(teil, t);
      if (k === 0) throw new Error('Teil nicht im Raster');
      let h = 0;
      for (let i = 0; i < t.nr.length; i++) if (t.nr[i] === k) h += t.r.oben[i] - t.r.boden[i];
      return h * t.r.zelle * t.r.zelle;
    },
  };
  Object.assign(F, punktFunktionen(g, alle, leerer));
  Object.assign(F, flaechenFunktionen({ g, E, alle, projektion, bodenFn, F, leerer }));
  Object.assign(F, gruppe3({ g, E, alle, projektion, bodenFn, F, leerer }));
  // Während eines Aufrufs legt aus() die Ausgaben in diese Instanz ab (Aufrufe sind synchron; verschachtelt bleibt es dieselbe)
  for (const k of Object.keys(F)) {
    const f = F[k];
    F[k] = (...a: any[]) => { const vor = ablage; ablage = ablegen; try { return f(...a); } finally { ablage = vor; } };
  }
  INSTANZ.set(F, { leerer, ablegen });
  return F;
}

// ---------------------------------------------------------------------------- TS.M Gruppe 2: Umrisse, Seiten, Rechteck, Teile, Abstände

interface Umgebung {
  g: (s: string) => Geom; E: Ebene; alle: (s: string) => Float64Array;
  projektion: (T: Float64Array, min: number) => Poly[]; bodenFn: (t: string) => (e: number, n: number) => number;
  F: Record<string, Funktion>;
  leerer: (() => void)[]; // Zwischenspeicher, die leereZwischenspeicher leert
}
const p2 = (p: number[]) => [p[0], p[1]];
/** _g(linie), bei MultiLineString die erste Linie: erster und letzter Punkt */
function linieEnden(x: Geom): [number[], number[]] {
  const c = x.t === 'MultiLineString' ? x.g[0] : x.t === 'LineString' ? x.c : punkte(x);
  return [p2(c[0]), p2(c[c.length - 1])];
}
/** getattr(geo, "geoms", [geo]): oberste Teile */
const teileVon = (x: Geom): Geom[] => {
  if (x.t === 'GeometryCollection') return x.g;
  if (x.t === 'MultiPolygon') return x.g.map((r) => ({ t: 'Polygon', r }) as Geom);
  if (x.t === 'MultiLineString') return x.g.map((c) => ({ t: 'LineString', c }) as Geom);
  if (x.t === 'MultiPoint') return x.g.map((c) => ({ t: 'Point', c }) as Geom);
  return [x];
};
const ringText = (r: number[][]) => '(' + r.map((p) => `${r2(p[0])} ${r2(p[1])}`).join(', ') + ')';
const r2 = r;
/** GEOS contains(Punkt) für Flächen: echt innen */
const enthaeltPunkt = (fl: Poly[], p: number[]) => fl.some((q) => lage(p, q) === 1);

const abstandPunkt = (x: Geom, p: number[]) => abstand(x, { t: 'Point', c: p });
/** Wert von geo3d:baulinienAbstand und die Ecken links der Linie, an denen die Eindringtiefe gemessen ist (leer: kürzester Abstand) */
function baulinie(F: Geom, L: Geom, U?: Geom, A?: Geom): { d: number; pts: number[][] } {
  if (U !== undefined && abstand(U, L) > 0) {
    // KOR.8 (David 15.12.): liegt der Umriss ganz links der Linie (verbotene Seite) und berührt oder kreuzt die Linie die eigene Parzelle A,
    //   ist die Überschreitung die grösste Entfernung eines Punkts der Geometrie von der Linie. Eine Linie, die die Parzelle nicht berührt,
    //   gehört zur Gegenseite der Strasse oder zum anderen Ufer: dann wie bisher der kürzeste Abstand; ebenso ohne Parzelle.
    const z = linienVon(L)[0], links = linksPuffer(z, 500), ue = punkte(U).map(p2);
    const ganzLinks = ue.every((p) => umlauf(p, links) > 0);
    const hinter = A === undefined || istLeer(A) || abstand(A, L) > 1e-6;
    if (!ganzLinks || hinter) return { d: abstand(F, L), pts: [] };
    const pts = punkte(F).map(p2);
    return { d: -Math.max(...pts.map((p) => abstandPunkt(L, p))), pts };
  }
  const ring = linksPuffer(linienVon(L)[0], 500); // nur die erste Linie (die Baulinien kommen als LINESTRING)
  // Ecken von F ∩ Bereich; bei einer Fläche genügt ihr Rand (Ecken des Bereichs in F liegen auf L, Abstand 0)
  const st = linienImRing(linienVon(F), ring), pts: number[][] = [];
  for (let i = 0; i < st.length; i += 2) if (Math.hypot(st[i + 1][0] - st[i][0], st[i + 1][1] - st[i][1]) >= 1e-9) pts.push(st[i], st[i + 1]);
  if (!pts.length) return { d: abstand(F, L), pts };
  return { d: -Math.max(0, ...pts.map((p) => abstandPunkt(L, p))), pts };
}

/** Die Seite einer Baulinie, auf der nicht gebaut werden darf, als Test je Punkt (x, y). Derselbe Bereich wie in
 *  baulinie() (links der gerichteten Linie, 500 m), damit bebaubarer Bereich und baulinienAbstand dieselbe Seite meinen. */
export function jenseitsBaulinie(linie: string): (p: number[]) => boolean {
  const ring = linksPuffer(linienVon(lies(linie))[0], 500);
  return (p) => umlauf(p, ring) > 0;
}

/** Proben je Zellseite für geo3d:volumenIn (wie VOLUMEN_IN_PROBEN in geo3d.py) */
export const VOLUMEN_IN_PROBEN = 10;

function flaechenFunktionen(U: Umgebung): Record<string, Funktion> {
  const { g, E, alle, projektion } = U;
  // Puffer des Strassennetzes je (Literal, Abstand) gemerkt: anStrasse fragt je Seite neu, das Netz bleibt gleich (Tempo, TS.M2)
  const pufferMerk = new Map<string, ReturnType<Ebene['puffer']>>();
  U.leerer.push(() => pufferMerk.clear());
  const strassenPuffer = (s: string, d: number, st: Geom) => {
    const k = d + '\u0000' + s;
    let v = pufferMerk.get(k);
    if (!v) { v = E.puffer(st, d); if (pufferMerk.size > 32) pufferMerk.clear(); pufferMerk.set(k, v); }
    return v;
  };
  const azimut = (linie: string, flaeche: string) => {
    const [[x0, y0], [x1, y1]] = linieEnden(g(linie));
    let nx = y1 - y0, ny = -(x1 - x0);
    const n = Math.hypot(nx, ny) || 1, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    if (enthaeltPunkt(flaechenVon(g(flaeche)), [mx + 0.01 * nx / n, my + 0.01 * ny / n])) { nx = -nx; ny = -ny; }
    return rund(modPy(Math.atan2(nx, ny) * (180 / Math.PI), 360), 6);
  };
  const streifenRing = (linie: string, flaeche: string, tiefe: number) => {
    const [[x0, y0], [x1, y1]] = linieEnden(g(linie));
    const a = azimut(linie, flaeche) * Math.PI / 180, nx = Math.sin(a) * tiefe, ny = Math.cos(a) * tiefe;
    return [[x0, y0], [x1, y1], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny], [x0, y0]];
  };
  /** _gc_oder_leer: rein flächige Sammlung vereinigt */
  const gcOderLeer = (s: string): Geom => {
    const t = ohneCrs(s || '').trim();
    const x = t && !t.replace(/ /g, '').endsWith('()') ? g(t) : g('');
    // vereinigt wie GEOS (OverlayNG): äussere Ringe im Uhrzeigersinn, Löcher gegen (i_overlay umgekehrt)
    if (x.t === 'GeometryCollection' && !istLeer(x) && x.g.every((p) => p.t === 'Polygon' || p.t === 'MultiPolygon'))
      return alsGeom(E.vereinige(flaechenVon(x)).map((p) => p.map((q) => q.slice().reverse())));
    return x;
  };
  const polysOben = (x: Geom) => teileVon(x).filter((p) => p.t === 'Polygon' && !istLeer(p)).map((p) => (p as { r: number[][][] }).r.map((q) => q.map(p2)));
  const flaecheAus = (x: Geom) => flaeche(flaechenVon(x));
  /** Punkt-zu-Geometrie-Abstand (GEOS distance) */
  const groesste = (ps: Poly[]) => ps.reduce((m, p) => (polyFlaeche(p) > polyFlaeche(m) ? p : m), ps[0]);

  // Nur Darstellung, kein Urteil. Der Körper, dessen Volumen
  // volumenIn misst: dasselbe Höhenraster, dieselben Zellen (Anteil im Umriss > 0). Deckfläche (Oberkante) und Terrainschnitt
  // (Unterkante) je als MULTIPOLYGON Z. Volle Zellen, deren Höhe in einem Rechteck eben verläuft (Abweichung von der Ebene höchstens
  // `toleranz` m), werden zu einem Rechteck mit vier Eckhöhen zusammengefasst: eine Dachfläche wird so ein Rechteck. Randzellen genau
  // auf die Fläche geschnitten. Volumen des Körpers = Summe Fläche × mittlere Eckhöhe der Deckfläche minus der Unterkante.
  const koerper = (gc: string, terrain: string, zmin: number, zmax: number, nmax: number, flaeche: string, toleranz: number) => {
    const rr = hoehenraster(alle(gc), U.bodenFn(terrain), zmin, zmax, nmax);
    const P = flaechenVon(U.g(flaeche));
    if (!rr || !P.length) return CRS + 'GEOMETRYCOLLECTION Z EMPTY';
    const S = VOLUMEN_IN_PROBEN, z = rr.zelle, nx = rr.nx, tol = Math.max(toleranz, 1e-9);
    const n = new Int16Array(rr.nx * rr.ny); // Proben im Umriss, wie volumenIn
    for (let j = 0; j < rr.ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!(rr.oben[k] - rr.boden[k] > 0)) continue;
      for (let b = 0; b < S; b++) for (let a = 0; a < S; a++)
        if (lageVieler([rr.e0 + (i + (a + 0.5) / S) * z, rr.n0 + (j + (b + 0.5) / S) * z], P) === 1) n[k]++;
    }
    const t = (v: number) => v.toFixed(3);
    const ring = (q: number[][]) => `((${q.map((x) => `${t(x[0])} ${t(x[1])} ${t(x[2])}`).join(', ')}))`;
    // Rechteck der Zellen i0..i1, j0..j1 mit der Ebene h = A + s·(i − i0) + u·(j − j0) (Zellmitten); Ecken an den Zellrändern
    type Eben = { i0: number; i1: number; j0: number; j1: number; A: number; s: number; u: number | undefined };
    const rechteck = (x: Eben) => {
      const u = x.u ?? 0, h = (di: number, dj: number) => x.A + x.s * di + u * dj;
      const e0 = rr.e0 + x.i0 * z, e1 = rr.e0 + (x.i1 + 1) * z, n0 = rr.n0 + x.j0 * z, n1 = rr.n0 + (x.j1 + 1) * z;
      const ri = x.i1 - x.i0 + 0.5, rj = x.j1 - x.j0 + 0.5;
      return ring([[e0, n0, h(-0.5, -0.5)], [e1, n0, h(ri, -0.5)], [e1, n1, h(ri, rj)], [e0, n1, h(-0.5, rj)], [e0, n0, h(-0.5, -0.5)]]);
    };
    // volle Zellen: Läufe je Zeile, deren Höhe gleichmässig steigt; dann Läufe der nächsten Zeile mit gleicher Lage und Steigung,
    // deren Anfangshöhe ebenso gleichmässig weitergeht
    const zusammen = (hoehe: Float64Array) => {
      const out: string[] = [];
      const H = (i: number, j: number) => hoehe[j * nx + i];
      let offen = new Map<string, Eben>();
      for (let j = 0; j < rr.ny; j++) {
        const jetzt = new Map<string, Eben>();
        for (let i = 0; i < nx; i++) {
          if (n[j * nx + i] !== S * S) continue;
          const A = H(i, j);
          const s = i + 1 < nx && n[j * nx + i + 1] === S * S ? H(i + 1, j) - A : 0;
          let i1 = i;
          while (i1 + 1 < nx && n[j * nx + i1 + 1] === S * S && Math.abs(H(i1 + 1, j) - (A + s * (i1 + 1 - i))) <= tol) i1++;
          const ss = i1 > i ? s : 0, key = `${i},${i1}`, alt = offen.get(key);
          const passt = alt && Math.abs(ss - alt.s) * Math.max(1, i1 - i) <= tol
            && (alt.u === undefined || Math.abs(A - (alt.A + alt.u * (j - alt.j0))) <= tol);
          if (alt && passt) {
            if (alt.u === undefined) alt.u = A - alt.A;
            alt.j1 = j; jetzt.set(key, alt); offen.delete(key);
          } else jetzt.set(key, { i0: i, i1, j0: j, j1: j, A, s: ss, u: undefined });
          i = i1;
        }
        for (const x of offen.values()) out.push(rechteck(x));
        offen = jetzt;
      }
      for (const x of offen.values()) out.push(rechteck(x));
      return out;
    };
    const deck = zusammen(rr.oben), unten = zusammen(rr.boden);
    // Randzellen: das Quadrat geschnitten mit der Fläche, mit der Höhe der Zelle
    for (let j = 0; j < rr.ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (n[k] === 0 || n[k] === S * S) continue;
      const e0 = rr.e0 + i * z, n0 = rr.n0 + j * z;
      for (const poly of U.E.schnitt([[[[e0, n0], [e0 + z, n0], [e0 + z, n0 + z], [e0, n0 + z], [e0, n0]]]], P)) {
        const r0 = poly[0];
        if (!r0 || r0.length < 3) continue;
        const zu = r0[0][0] === r0[r0.length - 1][0] && r0[0][1] === r0[r0.length - 1][1] ? r0 : [...r0, r0[0]];
        deck.push(ring(zu.map((q) => [q[0], q[1], rr.oben[k]])));
        unten.push(ring(zu.map((q) => [q[0], q[1], rr.boden[k]])));
      }
    }
    if (!deck.length) return CRS + 'GEOMETRYCOLLECTION Z EMPTY';
    return CRS + `GEOMETRYCOLLECTION Z (MULTIPOLYGON Z (${deck.join(', ')}), MULTIPOLYGON Z (${unten.join(', ')}))`;
  };
  return {
    azimut,
    streifen: (linie: string, flaeche: string, tiefe: number) => CRS + 'POLYGON (' + ringText(streifenRing(linie, flaeche, tiefe)) + ')',
    seiten: (u: string) => {
      const x = g(u);
      if (x.t !== 'Polygon') throw new Error('seiten: kein Polygon');
      const k = x.r[0], out: string[] = [];
      for (let i = 0; i + 1 < k.length; i++) if (Math.hypot(k[i + 1][0] - k[i][0], k[i + 1][1] - k[i][1]) > 1e-6) out.push(ringText([k[i], k[i + 1]]));
      return CRS + (out.length ? 'MULTILINESTRING (' + out.join(', ') + ')' : 'MULTILINESTRING EMPTY');
    },
    [GEOF_BOUNDARY]: (s: string) => {
      const x = g(s), ringe = flaechenVon(x).flat();
      if (!ringe.length) throw new Error('geof:boundary: nur Flächen (TS.M)');
      if (x.t === 'Polygon' && ringe.length === 1) return CRS + 'LINESTRING ' + ringText(ringe[0]);
      return CRS + 'MULTILINESTRING (' + ringe.map(ringText).join(', ') + ')';
    },
    probenUmriss: (s: string, abstand: number) => {
      const out: number[][] = [];
      for (const p of polysOben(g(s))) {
        const k = p[0].slice(0, -1);
        k.forEach((a, i) => {
          const b = k[(i + 1) % k.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / abstand));
          for (let j = 0; j < n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
        });
      }
      return mpWkt(out);
    },
    nachInnen: (pts: string, linie: string, umriss: string, d: number) => {
      const P = liesPunkte(linie), [x0, y0] = P[0], [x1, y1] = P[P.length - 1];
      const u = flaechenVon(g(umriss)), L = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
      return mpWkt(mp(pts).map(([e, n]) => { const q = [e + d * nx, n + d * ny]; return enthaeltPunkt(u, q) ? q : [e - d * nx, n - d * ny]; }));
    },
    leerIn: (pts: string, poly: string) => {
      const zr = poly && poly.trim() ? flaechenVon(g(poly)) : null;
      return mpWkt(mp(pts).map(([e, n, z]) => [e, n, zr && enthaeltPunkt(zr, [e, n]) ? NaN : z]));
    },
    projektionsLaenge: (teil: string, linie: string) => {
      const [[x0, y0], [x1, y1]] = linieEnden(g(linie)), d = Math.hypot(x1 - x0, y1 - y0);
      if (d < 1e-9) return 0;
      const ux = (x1 - x0) / d, uy = (y1 - y0) / d, st: [number, number][] = [];
      for (const p of flaechenVon(g(teil))) {
        if (!(polyFlaeche(p) > 0)) continue;
        const s = p.flat().map((q) => (q[0] - x0) * ux + (q[1] - y0) * uy);
        st.push([Math.min(...s), Math.max(...s)]);
      }
      let summe = 0, ende = -Infinity;
      for (const [a, b] of st.sort((u, v) => u[0] - v[0] || u[1] - v[1])) if (b > ende) { summe += b - Math.max(a, ende); ende = b; }
      return summe;
    },
    /** TF.3: grösster Abstand der Punkte von a, die ausserhalb der Fläche b liegen, zu b; 0, wenn keiner ausserhalb liegt. */
    maxAussen: (a: string, b: string) => {
      const B = g(b), F = flaechenVon(B);
      let m = 0;
      for (const p of punkte(g(a))) { const q = p2(p); if (!enthaeltPunkt(F, q)) m = Math.max(m, abstandPunkt(B, q)); }
      return m;
    },
    maxAbstand: (a: string, b: string) => {
      const A = g(a), B = g(b), P = punkte(A);
      if (istLeer(A) || !P.length) throw new Error('geo3d:maxAbstand: a leer');
      if (istLeer(B)) throw new Error('geo3d:maxAbstand: b leer');
      return Math.max(...P.map((p) => abstandPunkt(B, p2(p))));
    },
    winkelZurNaechsten: (richtung: number, ort: string, linien: string) => {
      const o = g(ort);
      let best: [number, number, number] | null = null;
      for (const x of teileVon(gcOderLeer(linien))) {
        if (istLeer(x)) continue;
        const zuege = x.t === 'Polygon' || x.t === 'MultiPolygon' ? flaechenVon(x).flat() : linienVon(x);
        for (const c of zuege) for (let i = 0; i + 1 < c.length; i++) {
          const [p, q] = [c[i], c[i + 1]];
          if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6) continue;
          const d = abstand({ t: 'LineString', c: [p, q] }, o);
          if (best === null || d < best[0]) best = [d, q[0] - p[0], q[1] - p[1]];
        }
      }
      if (!best) throw new Error('geo3d:winkelZurNaechsten: keine Linie');
      return winkel(richtung, achse(best[1], best[2]));
    },
    minRechteck: (s: string) => {
      const R = minRechteck(punkte(g(s)).map(p2));
      if (!R) throw new Error('minRechteck: entartet (TS.M)');
      return CRS + 'POLYGON (' + ringText(R) + ')';
    },
    laengsRichtung: (s: string) => {
      const R = minRechteck(punkte(g(s)).map(p2));
      if (!R) throw new Error('laengsRichtung: entartet (TS.M)');
      const a = [R[1][0] - R[0][0], R[1][1] - R[0][1]], b = [R[2][0] - R[1][0], R[2][1] - R[1][1]];
      return achse(...((a[0] ** 2 + a[1] ** 2 >= b[0] ** 2 + b[1] ** 2 ? a : b) as [number, number]));
    },
    traufRuecksprung: (oben: string, unten: string, eindeutig: number) => {
      const o = g(oben), u = g(unten);
      if (istLeer(o) || istLeer(u)) throw new Error('geo3d:traufRuecksprung: leere Geometrie');
      const R = minRechteck(punkte(o).map(p2));
      if (!R) throw new Error('traufRuecksprung: entartet (TS.M)');
      const d = [Math.hypot(R[1][0] - R[0][0], R[1][1] - R[0][1]), Math.hypot(R[2][0] - R[1][0], R[2][1] - R[1][1])];
      const lang = d[0] >= d[1] ? 0 : 1;
      const ax = (i: number) => { const L = Math.hypot(R[i + 1][0] - R[i][0], R[i + 1][1] - R[i][1]) || 1; return [(R[i + 1][0] - R[i][0]) / L, (R[i + 1][1] - R[i][1]) / L]; };
      const achsen = [ax(1 - lang)];
      if (Math.max(...d) < Math.min(...d) * eindeutig) achsen.push(ax(lang));
      const po = punkte(o).map(p2), pu = punkte(u).map(p2); // Reichweite über Hüllen = über alle Punkte
      const reich = (P: number[][], n: number[]) => Math.max(...P.map((p) => p[0] * n[0] + p[1] * n[1]));
      let best = -Infinity;
      for (const n of achsen) { const m = [-n[0], -n[1]]; best = Math.max(best, Math.min(reich(pu, n) - reich(po, n), reich(pu, m) - reich(po, m))); }
      return Math.max(0, best);
    },
    // Messlinie zu traufRuecksprung: dieselbe Wahl (Achse mit dem grössten, Seite mit dem kleineren Rücksprung); von der Mitte der
    // Fassade oben (Punkte bis 1 cm hinter der äussersten) lotrecht bis zur Flucht unten, auf der Höhe z. Ohne Rücksprung: leer.
    traufRuecksprungLinie: (oben: string, unten: string, eindeutig: number, z: number) => {
      const o = g(oben), u = g(unten);
      if (istLeer(o) || istLeer(u)) throw new Error('geo3d:traufRuecksprungLinie: leere Geometrie');
      const R = minRechteck(punkte(o).map(p2));
      if (!R) throw new Error('traufRuecksprungLinie: entartet (TS.M)');
      const d = [Math.hypot(R[1][0] - R[0][0], R[1][1] - R[0][1]), Math.hypot(R[2][0] - R[1][0], R[2][1] - R[1][1])];
      const lang = d[0] >= d[1] ? 0 : 1;
      const ax = (i: number) => { const L = Math.hypot(R[i + 1][0] - R[i][0], R[i + 1][1] - R[i][1]) || 1; return [(R[i + 1][0] - R[i][0]) / L, (R[i + 1][1] - R[i][1]) / L]; };
      const achsen = [ax(1 - lang)];
      if (Math.max(...d) < Math.min(...d) * eindeutig) achsen.push(ax(lang));
      const po = punkte(o).map(p2), pu = punkte(u).map(p2);
      const reich = (P: number[][], n: number[]) => Math.max(...P.map((p) => p[0] * n[0] + p[1] * n[1]));
      let best = -Infinity, dir = achsen[0];
      for (const n of achsen) {
        const m = [-n[0], -n[1]], a = reich(pu, n) - reich(po, n), b = reich(pu, m) - reich(po, m);
        if (Math.min(a, b) > best) { best = Math.min(a, b); dir = a <= b ? n : m; }
      }
      if (!(best > 0)) return CRS + 'LINESTRING EMPTY';
      const ro = reich(po, dir), F = po.filter((p) => p[0] * dir[0] + p[1] * dir[1] >= ro - 0.01);
      const xs = F.map((p) => p[0]), ys = F.map((p) => p[1]);
      const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      const s = c[0] * dir[0] + c[1] * dir[1], a0 = [c[0] + dir[0] * (ro - s), c[1] + dir[1] * (ro - s)];   // auf die Flucht oben
      const e = [a0[0] + dir[0] * best, a0[1] + dir[1] * best];
      return CRS + `LINESTRING Z (${r(a0[0])} ${r(a0[1])} ${r(z)}, ${r(e[0])} ${r(e[1])} ${r(z)})`;
    },
    schwerpunkt2D: (w: string) => {
      const c = schwerpunkt(projektion(tins(g(w))[0].T, 1e-9));
      return CRS + (c ? `POINT (${r(c[0])} ${r(c[1])})` : 'POINT EMPTY');
    },
    teilNr: (s: string, w: string) => {
      const pr = projektion(tins(g(w))[0].T, 1e-9), T = teileVon(g(s));
      for (let i = 0; i < T.length; i++) if (schneidenFlaechen(flaechenVon(T[i]), pr)) return i + 1;
      return 0;
    },
    nachFlaeche: (s: string) => {
      const x = g(s);
      if (x.t !== 'GeometryCollection' || !x.g.length) return CRS + 'GEOMETRYCOLLECTION EMPTY';
      const k = (y: Geom) => { const P = punkte(y); return [-rund(flaecheAus(y), 6), rund(Math.min(...P.map((p) => p[0])), 6), rund(Math.min(...P.map((p) => p[1])), 6)]; };
      const L = x.g.map((y) => ({ y, k: k(y) })).sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2]);
      return aus({ t: 'GeometryCollection', g: L.map((v) => v.y) });
    },
    teileIn: (s: string, poly: string) => {
      const P = flaechenVon(g(poly)), x = g(s);
      if (x.t !== 'GeometryCollection' && x.t !== 'MultiPolygon') return CRS + 'GEOMETRYCOLLECTION EMPTY';
      const drin = teileVon(x).filter((t) => {
        const f = flaechenVon(t);
        return f.length > 0 && P.length > 0 && flaeche(E.differenz(f, P)) < 1e-9 && flaeche(f) > 0;
      });
      return drin.length ? aus({ t: 'GeometryCollection', g: drin }) : CRS + 'GEOMETRYCOLLECTION EMPTY';
    },
    tinsUeber: (gc: string, poly: string) => {
      const p = flaechenVon(g(poly)), teile: string[] = [];
      for (const { T } of tins(g(gc))) {
        const dr: Poly[] = [];
        for (let o = 0; o < T.length; o += 9) {
          const q = [[T[o], T[o + 1]], [T[o + 3], T[o + 4]], [T[o + 6], T[o + 7]], [T[o], T[o + 1]]];
          if (Math.abs(ringFlaeche(q)) > 1e-9) dr.push([q]);
        }
        if (p.length && flaeche(E.schnitt(E.vereinige(dr), p)) > 1e-6) teile.push(ohneCrs(literal({ t: 'Tin', T, M: null })));
      }
      return CRS + (teile.length ? 'GEOMETRYCOLLECTION Z (' + teile.join(', ') + ')' : 'GEOMETRYCOLLECTION EMPTY');
    },
    hauptdach: (gc: string, umriss: string, anteil: number) => {
      const A = flaecheAus(g(umriss));
      const teile = tins(g(gc)).filter(({ T }) => flaeche(projektion(T, 1e-9)) >= anteil * A).map(({ T }) => ohneCrs(literal({ t: 'Tin', T, M: null })));
      return CRS + (teile.length ? 'GEOMETRYCOLLECTION Z (' + teile.join(', ') + ')' : 'GEOMETRYCOLLECTION EMPTY');
    },
    getragen: (w: string, traeger: string, abst: number, tol: number) => {
      const T = tins(g(w))[0].T, pr = projektion(T, 1e-9);
      if (!pr.length) return false;
      let unten = Infinity;
      for (let i = 2; i < T.length; i += 3) unten = Math.min(unten, T[i]);
      const zone = E.puffer(alsGeom(pr), abst);
      for (const { T: S } of tins(g(traeger))) {
        const seen = new Set<string>();
        let e = 0, n = 0, k = 0, zmax = -Infinity;
        for (let i = 0; i < S.length; i += 3) {
          const key = `${S[i]},${S[i + 1]},${S[i + 2]}`;
          if (!seen.has(key)) { seen.add(key); e += S[i]; n += S[i + 1]; k++; }
          zmax = Math.max(zmax, S[i + 2]);
        }
        if (k && enthaeltPunkt(zone, [e / k, n / k]) && Math.abs(zmax - unten) <= tol) return true;
      }
      return false;
    },
    volumenUeber: (gc: string, terrain: string, zmin: number, zmax: number, nmax: number) => {
      const rr = hoehenraster(alle(gc), U.bodenFn(terrain), zmin, zmax, nmax);
      if (!rr) return 0;
      let h = 0;
      for (let i = 0; i < rr.oben.length; i++) { const d = rr.oben[i] - rr.boden[i]; if (d > 0) h += d; }
      return h * rr.zelle ** 2;
    },
    // Volumen über dem Terrain nur über der Fläche, je Zelle mit dem Anteil
    // der Zelle in der Fläche (10 × 10 Proben je Zelle, strikt innen wie shapely.contains_xy), statt ganzer Zellen
    // Mit `toleranz` (Toleranz der Ebene, m) statt des Volumens der Körper
    // desselben Volumens (koerper oben, nur Darstellung); ohne `toleranz` das Volumen wie bisher
    volumenIn: (gc: string, terrain: string, zmin: number, zmax: number, nmax: number, flaeche: string, toleranz?: number) => {
      if (toleranz !== undefined) return koerper(gc, terrain, zmin, zmax, nmax, flaeche, toleranz);
      const rr = hoehenraster(alle(gc), U.bodenFn(terrain), zmin, zmax, nmax);
      const P = flaechenVon(U.g(flaeche));
      if (!rr || !P.length) return 0;
      const S = VOLUMEN_IN_PROBEN, z = rr.zelle;
      let h = 0;
      for (let j = 0; j < rr.ny; j++) for (let i = 0; i < rr.nx; i++) {
        const k = j * rr.nx + i, d = rr.oben[k] - rr.boden[k];
        if (!(d > 0)) continue;
        let n = 0;
        for (let b = 0; b < S; b++) for (let a = 0; a < S; a++)
          if (lageVieler([rr.e0 + (i + (a + 0.5) / S) * z, rr.n0 + (j + (b + 0.5) / S) * z], P) === 1) n++;
        h += d * n / (S * S);
      }
      return h * z * z;
    },
    rasterIn: (tin: string, schritt: number, rand: number) => {
      const u = projektion(tins(g(tin))[0].T, 1e-8);
      if (!u.length) return 'MULTIPOINT EMPTY';
      const gr = groesste(u);
      let innen = E.puffer(alsGeom([gr]), -rand);
      if (!innen.length) innen = [gr];
      const p = groesste(innen);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of p[0]) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      const out: string[] = [];
      for (const x of arange(x0 + schritt / 2, x1, schritt)) for (const y of arange(y0 + schritt / 2, y1, schritt))
        if (lage([x, y], p) === 1) out.push(`(${r(x)} ${r(y)})`);
      if (!out.length) { const q = innererPunkt([p])!; out.push(`(${r(q[0])} ${r(q[1])})`); }
      return CRS + 'MULTIPOINT (' + out.join(', ') + ')';
    },
    hoehenlinie: (terrain: string, ort: string, puffer: number, minGefaelle: number, raster: number = MESSPARAMETER.MP_Hoehenlinie_Raster) => {
      const t = new TerrainTIN(tins(g(terrain))[0].T);
      const zone = E.puffer(g(ort), puffer);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of zone) for (const q of p[0]) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      const pts: number[][] = [];   // x, y, z; Punkte ohne Terraindreieck fallen weg
      for (const x of arange(x0, x1 + 1e-9, raster)) for (const y of arange(y0, y1 + 1e-9, raster)) if (enthaeltPunkt(zone, [x, y])) {
        const z = t.hoeheOderNaN(x, y);
        if (z === z) pts.push([x, y, z]);
      }
      if (pts.length < 3) throw new Error('geo3d:hoehenlinie: zu wenig Terrainpunkte');
      // kleinste Quadrate z = a·(x−x0) + b·(y−y0) + c über die Normalgleichungen
      const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
      for (const [x, y, z] of pts) {
        const row = [x - x0, y - y0, 1];
        for (let i = 0; i < 3; i++) { v[i] += row[i] * z; for (let j = 0; j < 3; j++) M[i][j] += row[i] * row[j]; }
      }
      const [a, b] = loese3(M, v);
      if (Math.hypot(a, b) < minGefaelle) throw new Error('geo3d:hoehenlinie: kein Hang');
      return achse(-b, a);
    },
    huellenPuffer: (s: string, d: number) => {
      const x = g(s);
      const teile = x.t === 'GeometryCollection' || x.t.startsWith('Multi') ? teileVon(x) : [];
      if (!teile.length) return CRS + 'POLYGON EMPTY';
      const zr = teile.flatMap((t) => E.puffer(huelle(punkte(t).map(p2)), d));
      return aus(alsGeom(E.vereinige(zr)));
    },
    eckband: (linie: string, flaeche: string, tiefe: number) => {
      const L = g(linie), [c0, c1] = linieEnden(L), Fl = g(flaeche);
      const st = streifenRing(linie, flaeche, tiefe), streifen: Poly = [st];
      const teile: Poly[] = [streifen];
      const a1 = azimut(linie, flaeche);
      for (const c of [c0, c1]) for (const P of polysOben(Fl)) {
        const k = P[0].slice(0, -1);
        k.forEach((q, i) => {
          if (Math.hypot(q[0] - c[0], q[1] - c[1]) > 1e-6) return;
          for (const nb of [k[(i - 1 + k.length) % k.length], k[(i + 1) % k.length]]) {
            if (abstand(L, { t: 'Point', c: nb }) < 1e-6) continue;
            const a2 = azimut(CRS + `LINESTRING (${r(c[0])} ${r(c[1])}, ${r(nb[0])} ${r(nb[1])})`, flaeche);
            const d = modPy(a2 - a1 + 540, 360) - 180, am = (a1 + d / 2) * Math.PI / 180;
            if (Math.abs(d) < 1e-9 || lage([c[0] + 0.01 * Math.sin(am), c[1] + 0.01 * Math.cos(am)], streifen) === 1) continue;
            const n = Math.max(2, Math.trunc(Math.abs(d) / 5) + 1), bogen: number[][] = [];
            for (let j = 0; j <= n; j++) { const w = (a1 + d * j / n) * Math.PI / 180; bogen.push([c[0] + tiefe * Math.sin(w), c[1] + tiefe * Math.cos(w)]); }
            teile.push([[c, ...bogen, c]]);
          }
        });
      }
      return aus(alsGeom(E.vereinige(teile)));
    },
    baulinienAbstand: (fl: string, linie: string, umriss?: string, parzelle?: string) => baulinie(g(fl), g(linie), umriss === undefined ? undefined : g(umriss), parzelle === undefined || /\(\s*\)\s*$/.test(parzelle) ? undefined : g(parzelle)).d,
    // Die Linie, auf der baulinienAbstand misst (Punkt auf der Fläche, Punkt auf der Baulinie), Länge = Betrag;
    // bei einer Überschreitung ab dem am weitesten eingedrungenen Punkt (gleich weit: kleinste Koordinaten)
    baulinienLinie: (fl: string, linie: string, umriss?: string, parzelle?: string) => {
      const F = g(fl), L = g(linie);
      if (istLeer(F) || istLeer(L)) throw new Error('geo3d:baulinienLinie: keine Linie');
      const m = baulinie(F, L, umriss === undefined ? undefined : g(umriss), parzelle === undefined || /\(\s*\)\s*$/.test(parzelle) ? undefined : g(parzelle));
      const k = (x: number) => Number(x.toFixed(6));
      const p0 = m.d < 0 ? m.pts.filter((p) => abstandPunkt(L, p) >= -m.d - 1e-6).reduce((a, b) => (k(b[0]) < k(a[0]) || (k(b[0]) === k(a[0]) && k(b[1]) < k(a[1])) ? b : a)) : undefined;
      const [p, q] = naechstePunkte(p0 ? { t: 'Point', c: p0 } as Geom : F, L);
      if (Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1]) - Math.abs(m.d)) > 1e-6) throw new Error('geo3d:baulinienLinie: eine Geometrie liegt in der anderen');
      return CRS + `LINESTRING (${r(p[0])} ${r(p[1])}, ${r(q[0])} ${r(q[1])})`;
    },
    // TF.2: vom Rand vor der Seite (vorne) nur die Teile, deren lotrechte Verbindung zur Seite keine Verkehrsbaulinie kreuzt (dahinter gilt
    //   die Baulinie, § 264 Abs. 1 PBG). Ohne Linien: vorne unverändert; bleibt nichts: vorne unverändert, mit leer = true leer.
    ohneHinterLinie: (vorne: string, seite: string, umriss: string, linien: string, leer?: unknown) => {
      const li = gcOderLeer(linien);
      if (istLeer(li)) return vorne;
      const liL = linienVon(li), V = linienVon(g(vorne));
      if (!V.length) return vorne;
      const [s0] = linieEnden(g(seite));
      const a = azimut(seite, umriss) * Math.PI / 180, nx = Math.sin(a), ny = Math.cos(a);
      const frei = (p: number[]) => { const dd = (p[0] - s0[0]) * nx + (p[1] - s0[1]) * ny; if (dd <= 1e-6) return true;
        const q = [p[0] - nx * (dd - 1e-6), p[1] - ny * (dd - 1e-6)]; return strahlTreffer([p[0] - nx * 1e-6, p[1] - ny * 1e-6], q, liL).length === 0; };
      const aus2: number[][][] = [];
      let lauf: number[][] | null = null;
      const zu = () => { if (lauf && lauf.length > 1) aus2.push(lauf); lauf = null; };
      for (const z of V) {
        for (let k = 0; k + 1 < z.length; k++) {
          const p = p2(z[k]), q = p2(z[k + 1]), L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(L / 0.05));
          const bei = (u: number) => [p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])];
          let u0 = 0, f0 = frei(p);
          if (f0 && !lauf) lauf = [p];
          for (let j = 1; j <= n; j++) {
            const u1 = j / n, f1 = frei(bei(u1));
            if (f1 !== f0) {   // Wechsel: auf 1e-5 m einschachteln
              let lo = u0, hi = u1; while ((hi - lo) * L > 1e-5) { const mm = (lo + hi) / 2; if (frei(bei(mm)) === f0) lo = mm; else hi = mm; }
              if (f0) { lauf!.push(bei(lo)); zu(); } else lauf = [bei(hi)];
            }
            u0 = u1; f0 = f1;
          }
          if (f0 && lauf) lauf.push(q);
        }
        zu();
      }
      if (!aus2.length) return leer === true || String(leer) === 'true' ? CRS + 'GEOMETRYCOLLECTION EMPTY' : vorne;
      return CRS + 'MULTILINESTRING (' + aus2.map((z) => '(' + z.map((p) => `${r(p[0])} ${r(p[1])}`).join(', ') + ')').join(', ') + ')';
    },
    anStrasse: (seite: string, umriss: string, parzelle: string, tiefe: number, angrenzend: number, spiel: number, strassen: string, linien: string, alle?: unknown) => {
      const L = g(seite), zug = L.t === 'MultiLineString' ? L.g[0].map(p2) : linienVon(L)[0];
      const a = azimut(seite, umriss) * Math.PI / 180, nx = Math.sin(a), ny = Math.cos(a);
      const rand = flaechenVon(g(parzelle)).flat();
      const st = gcOderLeer(strassen), li = gcOderLeer(linien);
      const stp = istLeer(st) ? null : strassenPuffer(strassen, angrenzend, st);
      const liF = flaechenVon(li), liL = liF.length ? [] : linienVon(li);
      const laenge = linienLaenge(zug);
      let ja = 0, n = 0;
      for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const q = entlang(zug, t * laenge), p = [q[0] + nx * 0.01, q[1] + ny * 0.01];
        const e = [p[0] + nx * tiefe, p[1] + ny * tiefe];
        const hits = strahlTreffer(p, e, rand);
        if (!hits.length) continue;
        const d = Math.min(...hits.map((h) => h.s));
        const h = hits.find((x) => x.s === d)!;
        n++;
        let qd = Infinity;
        if (!istLeer(li)) {
          if (liF.length) { const st2 = linieInFlaechen([[p, e]], liF); if (st2.length) qd = Math.hypot(st2[0][0][0] - p[0], st2[0][0][1] - p[1]); }
          else { const hl = strahlTreffer(p, e, liL); if (hl.length) qd = Math.min(...hl.map((x) => x.s)); }
        }
        if ((stp && lageVieler(h.p, stp) >= 0) || qd <= d + spiel) ja++;
      }
      if (n === 0) throw new Error('geo3d:anStrasse: kein Parzellenrand vor der Seite');
      return alle === true || String(alle) === 'true' ? ja === n : ja >= 3;   // alle: jeder Strahl mit Treffer muss zählen
    },
  };
}

export const GEOF_BOUNDARY = 'http://www.opengis.net/def/function/geosparql/boundary';

/** np.arange(a, b, s) */
export function arange(a: number, b: number, s: number): number[] {
  const n = Math.max(0, Math.ceil((b - a) / s));
  return Array.from({ length: n }, (_, i) => a + i * s);
}
/** 3×3 lösen (Gauss mit Pivot) */
function loese3(M: number[][], v: number[]): number[] {
  const A = M.map((row, i) => [...row, v[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let i = c + 1; i < 3; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    [A[c], A[p]] = [A[p], A[c]];
    for (let i = c + 1; i < 3; i++) { const f = A[i][c] / A[c][c]; for (let j = c; j < 4; j++) A[i][j] -= f * A[c][j]; }
  }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) { let s = A[i][3]; for (let j = i + 1; j < 3; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  return x;
}
/** Strahl p→e gegen Linienzüge: Treffer mit Abstand s ab p (Punkte; bei Überlappung beide Enden). */
function strahlTreffer(p: number[], e: number[], zuege: number[][][]): { s: number; p: number[] }[] {
  const dx = e[0] - p[0], dy = e[1] - p[1], L = Math.hypot(dx, dy), out: { s: number; p: number[] }[] = [];
  for (const z of zuege) for (let i = 0; i + 1 < z.length; i++) {
    const c = z[i], d = z[i + 1], ex = d[0] - c[0], ey = d[1] - c[1];
    const den = dx * ey - dy * ex;
    if (den !== 0) {
      const t = ((c[0] - p[0]) * ey - (c[1] - p[1]) * ex) / den, u = ((c[0] - p[0]) * dy - (c[1] - p[1]) * dx) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push({ s: t * L, p: [p[0] + t * dx, p[1] + t * dy] });
    } else if ((c[0] - p[0]) * dy - (c[1] - p[1]) * dx === 0) {
      for (const q of [c, d]) { const t = ((q[0] - p[0]) * dx + (q[1] - p[1]) * dy) / (L * L); if (t >= 0 && t <= 1) out.push({ s: t * L, p: q }); }
    }
  }
  return out;
}
/** Einseitiger Puffer links einer Linie wie GEOS buffer(d, single_sided=True), Kurve Punkt für Punkt wie
 *  OffsetCurveBuilder.computeSingleSidedBufferCurve (GEOS 3.14, TS.M5): die Linie rückwärts, dann die um d nach links versetzte,
 *  vorher vereinfachte Linie vorwärts (BufferInputLineSimplifier, Toleranz 1 % von d), mit OffsetSegmentGenerator (Bögen π/32
 *  an Aussenknicken, an Innenknicken der Schnittpunkt oder ein Schliessstück mit Faktor 80). Innen ist, was GEOS als Tiefe ≥ 1
 *  zählt: hier Umlaufzahl > 0 (der Ring ist umgedreht). Vorher ohne Vereinfachung und mit der Ecke selbst an Innenknicken: in
 *  Neftenbach lag eine Seite 2.3 m rechts der Baulinie im Puffer (−3.404 statt 1.243). */
function linksPuffer(z0: number[][], d: number): number[][] {
  const z: number[][] = [];
  for (const q of z0) if (!z.length || q[0] !== z[z.length - 1][0] || q[1] !== z[z.length - 1][1]) z.push([q[0], q[1]]);
  const s = vereinfachePufferLinie(z, d * 0.01);
  const out: number[][] = [], minAbst = d * 1e-6;
  const add = (p: number[]) => { const l = out[out.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) >= minAbst) out.push(p); };
  for (let i = z.length - 1; i >= 0; i--) add(z[i]); // addSegments(inputPts, false)
  const versatz = (a: number[], b: number[]) => { // computeOffsetSegment, Seite links
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy), ux = d * dx / len, uy = d * dy / len;
    return [[a[0] - uy, a[1] + ux], [b[0] - uy, b[1] + ux]];
  };
  const quant = Math.PI / 2 / 16;
  const fillet = (p: number[], p0: number[], p1: number[], richtung: number) => { // addCornerFillet
    let a0 = Math.atan2(p0[1] - p[1], p0[0] - p[0]); const a1 = Math.atan2(p1[1] - p[1], p1[0] - p[0]);
    if (richtung === -1) { if (a0 <= a1) a0 += 2 * Math.PI; } else if (a0 >= a1) a0 -= 2 * Math.PI;
    add(p0);
    const total = Math.abs(a0 - a1), n = Math.trunc(total / quant + 0.5);
    if (n >= 1) { const inc = total / n; for (let i = 0; i < n; i++) { const w = a0 + richtung * i * inc; add([p[0] + d * Math.cos(w), p[1] + d * Math.sin(w)]); } }
    add(p1);
  };
  if (s.length >= 2) {
    let s1 = s[0], s2 = s[1], o1 = versatz(s1, s2);
    add(o1[0]); // addFirstSegment
    for (let i = 2; i < s.length; i++) { // addNextSegment(p, true)
      const s0 = s1; s1 = s2; s2 = s[i];
      const o0 = versatz(s0, s1); o1 = versatz(s1, s2);
      if (s1[0] === s2[0] && s1[1] === s2[1]) continue;
      const or = orientierung(s0, s1, s2);
      if (or === 0) { // addCollinear: nur bei Umkehr ein Bogen
        if (kollinearUmkehr(s0, s1, s2)) { add(o0[1]); fillet(s1, o0[1], o1[0], -1); }
      } else if (or === -1) { // Rechtsknick: links aussen (addOutsideTurn, rund)
        if (Math.hypot(o0[1][0] - o1[0][0], o0[1][1] - o1[0][1]) < d * 1e-3) { add(o0[1]); continue; }
        add(o0[1]); fillet(s1, o0[1], o1[0], -1); add(o1[0]);
      } else { // Linksknick: innen (addInsideTurn)
        const x = streckenSchnitt(o0[0], o0[1], o1[0], o1[1]);
        if (x) { add(x); continue; }
        if (Math.hypot(o0[1][0] - o1[0][0], o0[1][1] - o1[0][1]) < d * 1e-3) { add(o0[1]); continue; }
        const f = 80;
        add(o0[1]);
        add([(f * o0[1][0] + s1[0]) / (f + 1), (f * o0[1][1] + s1[1]) / (f + 1)]);
        add([(f * o1[0][0] + s1[0]) / (f + 1), (f * o1[0][1] + s1[1]) / (f + 1)]);
        add(o1[0]);
      }
    }
    add(o1[1]); // addLastSegment
  }
  const a = out[0], b = out[out.length - 1];
  if (a[0] !== b[0] || a[1] !== b[1]) out.push(a); // closeRing
  return out.reverse(); // Umlaufzahl > 0 innen, wie bisher
}
/** Orientation.index: 1 links (gegen den Uhrzeiger), −1 rechts, 0 gerade */
function orientierung(a: number[], b: number[], c: number[]): number {
  const k = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return k > 0 ? 1 : k < 0 ? -1 : 0;
}
/** addCollinear: LineIntersector findet zwei Schnittpunkte, wenn s0–s1 und s1–s2 auf derselben Geraden zurücklaufen */
function kollinearUmkehr(s0: number[], s1: number[], s2: number[]): boolean {
  return (s1[0] - s0[0]) * (s2[0] - s1[0]) + (s1[1] - s0[1]) * (s2[1] - s1[1]) < 0;
}
/** Teilstücke eines Rings: Kanten, gerade Folgen (Richtung bis 2°) zusammengefasst, kürzer als 0,3 m weggelassen. */
function grenzTeilstuecke(ring: number[][]): number[][][] {
  const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const pts = ring.length > 1 && d(ring[0], ring[ring.length - 1]) < 1e-6 ? ring.slice(0, -1) : ring;
  const w = (k: number[][]) => Math.atan2(k[1][1] - k[0][1], k[1][0] - k[0][0]) * 180 / Math.PI;
  const gerade = (x: number[][], y: number[][]) => { const a = Math.abs(w(x) - w(y)) % 360; return (a > 180 ? 360 - a : a) <= 2; };
  const gr: number[][][] = [];
  for (const k of pts.map((p, i) => [p, pts[(i + 1) % pts.length]]).filter((k) => d(k[0], k[1]) > 1e-6)) {
    const l = gr[gr.length - 1];
    if (l && d(l[1], k[0]) < 1e-6 && gerade(l, k)) gr[gr.length - 1] = [l[0], k[1]]; else gr.push(k);
  }
  if (gr.length > 1 && d(gr[gr.length - 1][1], gr[0][0]) < 1e-6 && gerade(gr[gr.length - 1], gr[0])) { gr[0] = [gr[gr.length - 1][0], gr[0][1]]; gr.pop(); }
  return gr.filter((k) => d(k[0], k[1]) >= 0.3);
}
/** Schnittpunkt zweier Strecken (auch an den Enden), sonst null; bei Überlappung der erste gemeinsame Punkt */
function streckenSchnitt(p: number[], q: number[], r: number[], t: number[]): number[] | null {
  const dx = q[0] - p[0], dy = q[1] - p[1], ex = t[0] - r[0], ey = t[1] - r[1], den = dx * ey - dy * ex;
  if (den === 0) return null;
  const u = ((r[0] - p[0]) * ey - (r[1] - p[1]) * ex) / den, v = ((r[0] - p[0]) * dy - (r[1] - p[1]) * dx) / den;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  return [p[0] + u * dx, p[1] + u * dy];
}
/** BufferInputLineSimplifier.simplify(line, tol) mit tol > 0 (Seite links): flache Linksknicke weg, so lange sich etwas ändert.
 *  Wie GEOS/JTS beginnt die Suche bei Index 1 und prüft isShallowSampled(p0, p1, …). */
function vereinfachePufferLinie(P: number[][], tol: number): number[][] {
  const n = P.length, weg = new Uint8Array(n);
  const naechster = (i: number) => { let j = i + 1; while (j < n && weg[j]) j++; return j; };
  const flach = (a: number[], b: number[], c: number[]) => punktStrecke(b, a, c) < tol; // isShallow(p0, p1, p2)
  const loeschbar = (i0: number, i1: number, i2: number) => {
    const p0 = P[i0], p1 = P[i1], p2 = P[i2];
    if (orientierung(p0, p1, p2) !== 1) return false; // isConcave: Linksknick
    if (!flach(p0, p1, p2)) return false;
    let inc = Math.trunc((i2 - i0) / 10); if (inc <= 0) inc = 1;
    for (let i = i0; i < i2; i += inc) if (!flach(p0, p1, P[i])) return false;
    return true;
  };
  let geaendert = true;
  while (geaendert) {
    geaendert = false;
    let i = 1, m = naechster(i), l = naechster(m);
    while (l < n) {
      let mitteWeg = false;
      if (loeschbar(i, m, l)) { weg[m] = 1; mitteWeg = true; geaendert = true; }
      i = mitteWeg ? l : m;
      m = naechster(i); l = naechster(m);
    }
  }
  return P.filter((_, i) => !weg[i]);
}
/** Distance.pointToSegment */
function punktStrecke(p: number[], a: number[], b: number[]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const r = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  if (r <= 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  if (r >= 1) return Math.hypot(p[0] - b[0], p[1] - b[1]);
  const s = ((a[1] - p[1]) * dx - (a[0] - p[0]) * dy) / (dx * dx + dy * dy);
  return Math.abs(s) * Math.sqrt(dx * dx + dy * dy);
}
/** Umlaufzahl eines geschlossenen Rings um p */
function umlauf(p: number[], r: number[][]): number {
  let w = 0;
  for (let i = 0; i + 1 < r.length; i++) {
    const a = r[i], b = r[i + 1], k = (b[0] - a[0]) * (p[1] - a[1]) - (p[0] - a[0]) * (b[1] - a[1]);
    if (a[1] <= p[1]) { if (b[1] > p[1] && k > 0) w++; } else if (b[1] <= p[1] && k < 0) w--;
  }
  return w;
}
/** Punkte von (Linien ∩ Bereich des Rings mit Umlaufzahl ≠ 0): Ecken der Stücke, wie shapely.get_coordinates(F ∩ B). */
function linienImRing(zuege: number[][][], ring: number[][]): number[][] {
  const out: number[][] = [];
  for (const l of zuege) for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i], b = l[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], ts = [0, 1];
    for (let j = 0; j + 1 < ring.length; j++) {
      const c = ring[j], e = ring[j + 1], ex = e[0] - c[0], ey = e[1] - c[1], den = dx * ey - dy * ex;
      if (den === 0) continue;
      const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den, u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    for (let k = 0; k + 1 < ts.length; k++) {
      const tm = (ts[k] + ts[k + 1]) / 2;
      if (umlauf([a[0] + tm * dx, a[1] + tm * dy], ring) > 0) out.push([a[0] + ts[k] * dx, a[1] + ts[k] * dy], [a[0] + ts[k + 1] * dx, a[1] + ts[k + 1] * dy]);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------- TS.M Gruppe 1: Punkte, M-Werte, Neigung, Strahlen, Terrain
// Nachbau von tools/dispatcher/geo3d.py (Stand f2675e1); Texte werden wie dort per Regex gelesen, damit dieselben Teile zählen.

const ZAHL = '[-+0-9.eE]+';
const PUNKT_RE = new RegExp(`(${ZAHL}\\s+${ZAHL}(?:\\s+${ZAHL})?)`, 'g');
/** geo3d.lies_punkte */
export function liesPunkte(s: string): number[][] {
  return [...ohneCrs(s).matchAll(PUNKT_RE)].map((m) => m[1].trim().split(/\s+/).map(Number));
}
/** geo3d._zahlen: Zahlen in jeder innersten Klammer */
export function zahlen(s: string): number[][] {
  return [...ohneCrs(s).matchAll(/\(([^()]+)\)/g)].map((m) => m[1].trim().split(/\s+/).map(Number));
}
/** geo3d._mp: MULTIPOINT (Z) als Punkte; z darf nan sein */
export function mp(s: string): number[][] {
  s = ohneCrs(s);
  if (s.toUpperCase().includes('EMPTY') || !s.includes('(')) return [];
  const body = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')'));
  return [...body.matchAll(/\(\s*([^()]+?)\s*\)/g)].map((m) => m[1].split(/\s+/).map(Number));
}
/** geo3d._mp_wkt */
export function mpWkt(P: number[][]): string {
  if (!P.length) return CRS + 'MULTIPOINT Z EMPTY';
  if (P[0].length === 2) return CRS + 'MULTIPOINT (' + P.map((p) => `(${r(p[0])} ${r(p[1])})`).join(', ') + ')';
  return CRS + 'MULTIPOINT Z (' + P.map((p) => `(${r(p[0])} ${r(p[1])} ${r(p[2])})`).join(', ') + ')';
}
/** np.linspace(0, 1, k) */
export const linspace = (k: number) => Array.from({ length: k }, (_, i) => (i === k - 1 ? 1 : i * (1 / (k - 1))));
/** Python round(x, n) (dezimal gerundet; genaue Gleichstände sind selten) */
export const rund = (x: number, n: number) => Number(x.toFixed(n));
/** np.round(x, n): rint(x·10^n)/10^n */
export function npRund(x: number, n: number) {
  const f = 10 ** n, y = x * f;
  let q = Math.round(y);
  if (Math.abs(y - Math.trunc(y)) === 0.5) q = 2 * Math.round(y / 2);
  return q / f;
}
/** geo3d._proben */
export function proben(x0: number, y0: number, x1: number, y1: number, abstand: number): number[][] {
  const L = Math.hypot(x1 - x0, y1 - y0);
  const k = Math.max(2, Math.trunc(Math.ceil(rund(L, 3) / abstand)) + 1);
  return linspace(k).map((t) => [x0 + t * (x1 - x0), y0 + t * (y1 - y0)]);
}
/** Neigung je Dreieck wie geneigtAnteil (nur |n| > 1e-9): Winkel in Grad, Fläche, waagrechte Normale (und ihr z) */
function neigungen(T: Float64Array, je: (w: number, a: number, nx: number, ny: number, nz: number) => void) {
  for (let o = 0; o < T.length; o += 9) {
    const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2];
    const vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(L > 1e-9)) continue;
    je(Math.acos(Math.min(1, Math.max(0, Math.abs(nz) / L))) * (180 / Math.PI), L / 2, nx, ny, nz);
  }
}
/** Python x % m (Vorzeichen von m) */
export const modPy = (x: number, m: number) => { const q = x % m; return q !== 0 && (q < 0) !== (m < 0) ? q + m : q; };
/** geo3d._achse */
export function achse(dx: number, dy: number): number {
  const x = rund(modPy(Math.atan2(dx, dy) * (180 / Math.PI), 180), 6);
  return x >= 180 ? 0 : x;
}
export const winkel = (a: number, b: number) => { const d = modPy(Math.abs(a - b), 180); return rund(Math.min(d, 180 - d), 6); };
/** np.interp */
function interp(x: number, xp: number[], fp: number[]): number {
  if (x <= xp[0]) return fp[0];
  if (x >= xp[xp.length - 1]) return fp[fp.length - 1];
  let i = 1;
  while (xp[i] < x) i++;
  if (x === xp[i]) return fp[i];
  return fp[i - 1] + (x - xp[i - 1]) * (fp[i] - fp[i - 1]) / (xp[i] - xp[i - 1]);
}

/** Strahl-Dreiecke wie geo3d._strahl: nur Dreiecke mit |n_z| >= 0.2, Rechteck je Dreieck für die Vorauswahl (±1e-9). */
class Strahl {
  readonly T: Float64Array; readonly S: Suchgitter; readonly lo: Float64Array; readonly hi: Float64Array;
  constructor(T0: Float64Array) {
    const nz = nzVon(T0), k: number[] = [];
    for (let t = 0; t < nz.length; t++) if (nz[t] >= 0.2) k.push(t);
    this.T = new Float64Array(k.length * 9);
    k.forEach((t, i) => this.T.set(T0.subarray(t * 9, t * 9 + 9), i * 9));
    this.S = new Suchgitter(this.T);
    const m = k.length, T = this.T;
    this.lo = new Float64Array(m * 2); this.hi = new Float64Array(m * 2);
    for (let t = 0; t < m; t++) {
      const o = t * 9;
      this.lo[2 * t] = Math.min(T[o], T[o + 3], T[o + 6]); this.hi[2 * t] = Math.max(T[o], T[o + 3], T[o + 6]);
      this.lo[2 * t + 1] = Math.min(T[o + 1], T[o + 4], T[o + 7]); this.hi[2 * t + 1] = Math.max(T[o + 1], T[o + 4], T[o + 7]);
    }
  }
  treffer(e: number, n: number): number[] {
    const out: number[] = [];
    for (const t of this.S.treffer(e, n)) {
      if (!(this.lo[2 * t] <= e + 1e-9 && this.hi[2 * t] >= e - 1e-9 && this.lo[2 * t + 1] <= n + 1e-9 && this.hi[2 * t + 1] >= n - 1e-9)) continue;
      const z = baryEins(this.T, t, e, n);
      if (z === z) out.push(z);
    }
    return out;
  }
}

function punktFunktionen(g: (s: string) => Geom, alle: (s: string) => Float64Array, leerer: (() => void)[]): Record<string, Funktion> {
  const merk = <T>(n: number, f: (s: string) => T) => {
    const m = new Map<string, T>();
    leerer.push(() => m.clear());
    return (s: string) => { let x = m.get(s); if (x === undefined) { if (m.size >= n) m.clear(); x = f(s); m.set(s, x); } return x; };
  };
  const terrain = merk(4, (s: string) => new TerrainTIN(tins(g(s))[0].T));
  const oberseite = merk(8, (s: string) => new Suchgitter(s ? alle(s) : new Float64Array(0))); // geo3d._Oberseite
  const hoechste = (S: Suchgitter, e: number, n: number) => { let m = -Infinity; for (const z of S.hoehen(e, n)) if (z > m) m = z; return m === -Infinity ? NaN : m; };
  const hoechsteNah = (S: Suchgitter, e: number, n: number, tol: number) => {
    let m = -Infinity;
    for (const t of S.treffer(e, n)) { let z = baryEins(S.T, t, e, n); if (z !== z) z = ebeneNah(S.T, t, e, n, tol); if (z > m) m = z; }
    return m === -Infinity ? NaN : m;
  };
  // direkter Treffer d (sonst die Obergrenze o): ein Element in der Lücke zählt nur, wenn es höchstens tol darüber liegt
  //   (sonst ein höheres Dach daneben, etwa das Hauptdach neben einem Vorbau)
  const dachNah = (S: Suchgitter, e: number, n: number, tol: number, o: number) => {
    const d = hoechste(S, e, n), g = d === d ? d + tol : o;
    let m = d === d ? d : -Infinity;
    for (const t of S.trefferUm(e, n, tol)) { const z = naechsteHoehe(S.T, t, e, n, tol); if (z > m && !(z > g)) m = z; }
    return m === -Infinity ? NaN : m;
  };
  const strahl = merk(64, (s: string) => new Strahl(alle(s)));
  const erstesLetztes = (s: string) => { const P = liesPunkte(s); return [P[0], P[P.length - 1]]; };
  const hoehenM = (pd: string, pb: string): [number[], number] =>
    [pd.includes('EMPTY') ? [] : zahlen(pd).map((p) => p[3]).sort((a, b) => b - a), pb.includes('EMPTY') ? 0 : zahlen(pb).length];
  const nichtLeer = (x: number[], was: string) => { if (!x.length) throw new Error(was); return x; };
  const tinTxt = (T: Float64Array, M?: number) => aus({ t: 'Tin', T, M: M === undefined ? null : new Float64Array(T.length / 9).fill(M) });

  return {
    maxM: (s: string) => Math.max(...nichtLeer(zahlen(s).map((p) => p[3]), 'maxM: leer')),
    minM: (s: string) => Math.min(...nichtLeer(zahlen(s).map((p) => p[3]), 'minM: leer')),
    punktzahl: (s: string) => (s.includes('EMPTY') ? 0 : zahlen(s).length),
    anzahl: (s: string) => (s.trim() && !s.includes('EMPTY') ? liesPunkte(s).length : 0),
    mittelM: (s: string) => { const m = nichtLeer(zahlen(s).map((p) => p[3]), 'geo3d:mittelM: keine Punkte'); return m.reduce((a, b) => a + b, 0) / m.length; },
    anteilAb: (pd: string, pb: string, grenze: number) => {
      const [m, n] = hoehenM(pd, pb);
      if (!n) throw new Error('kein Rasterpunkt mit Boden');
      return m.filter((x) => x >= grenze).length / n;
    },
    // H1: ersatz (optional) = Wert der Bodenpunkte ohne Deckentreffer (z. B. eine Untergrenze); ohne ersatz zählen sie wie bisher als 0
    quantilM: (pd: string, pb: string, q: number, ersatz?: number) => {
      const [m0, n] = hoehenM(pd, pb);
      if (!n) throw new Error('kein Rasterpunkt mit Boden');
      const m = ersatz === undefined || m0.length >= n ? m0 : [...m0, ...Array(n - m0.length).fill(ersatz)].sort((x, y) => y - x);
      const k = Math.max(1, Math.ceil(q * n - 1e-9));
      return k <= m.length ? m[k - 1] : 0;
    },
    winkel: (a: number, b: number) => winkel(a, b),
    mitAbzug: (s: string, d: number) => tinTxt(tins(g(s))[0].T, d),
    versetzeOberseite: (s: string, d: number) => {
      const T = alle(s);
      if (!T.length) return CRS + 'TIN Z ()';
      const nz = nzVon(T), k: number[] = [];
      for (let t = 0; t < nz.length; t++) if (nz[t] >= 0.2) k.push(t);
      const U = new Float64Array(k.length * 9);
      k.forEach((t, i) => { U.set(T.subarray(t * 9, t * 9 + 9), i * 9); const dz = d / nz[t]; U[i * 9 + 2] -= dz; U[i * 9 + 5] -= dz; U[i * 9 + 8] -= dz; });
      return tinTxt(U);
    },
    geneigtAnteil: (gc: string, min: number, max: number) => {
      let geneigt = 0, flach = 0;
      for (const { T } of tins(g(gc))) {
        let a1 = 0, a2 = 0;
        neigungen(T, (w, a) => { if (w >= min && w <= max) a1 += a; if (w < min) a2 += a; });
        geneigt += a1; flach += a2;
      }
      if (geneigt + flach <= 0) throw new Error('geo3d:geneigtAnteil: keine Dachfläche');
      return geneigt / (geneigt + flach);
    },
    dachNeigung: (gc: string, min: number, max: number) => {
      let s = 0, as = 0;
      for (const { T } of tins(g(gc))) {
        let s1 = 0, a1 = 0;
        neigungen(T, (w, a) => { if (w >= min && w <= max) { s1 += w * a; a1 += a; } });
        s += s1; as += a1;
      }
      if (as <= 0) throw new Error('geo3d:dachNeigung: keine geneigte Dachfläche');
      return s / as;
    },
    // DK.1 (David 16.12.2026, Weg a): Neigung eines Dachs nur aus waagrechten Pfetten, aus der Oberkante: Anstieg von der tiefsten
    //   zur höchsten Pfette (Oberkante maxZ) über den waagrechten Abstand ihrer Achsen, quer zur Achse der höchsten (Grad).
    //   Nur wenn jedes Element im Grundriss langgestreckt ist (Länge mindestens streckung × Breite) und es zwei Höhen gibt; sonst ungebunden
    pfettenNeigung: (gc: string, streckung: number) => {
      const E = tins(g(gc)).map(({ T }) => {
        let ex = 0, ny = 0, z = -Infinity; const n = T.length / 3;
        for (let i = 0; i < T.length; i += 3) { ex += T[i]; ny += T[i + 1]; z = Math.max(z, T[i + 2]); }
        ex /= n; ny /= n;
        let sxx = 0, syy = 0, sxy = 0;
        for (let i = 0; i < T.length; i += 3) { const dx = T[i] - ex, dy = T[i + 1] - ny; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
        const w = 0.5 * Math.atan2(2 * sxy, sxx - syy), ax = [Math.cos(w), Math.sin(w)];
        let l0 = Infinity, l1 = -Infinity, q0 = Infinity, q1 = -Infinity;
        for (let i = 0; i < T.length; i += 3) {
          const dx = T[i] - ex, dy = T[i + 1] - ny, l = dx * ax[0] + dy * ax[1], q = -dx * ax[1] + dy * ax[0];
          l0 = Math.min(l0, l); l1 = Math.max(l1, l); q0 = Math.min(q0, q); q1 = Math.max(q1, q);
        }
        return { c: [ex, ny], z, ax, lang: l1 - l0 >= streckung * Math.max(q1 - q0, 1e-9) };
      });
      if (E.length < 2 || E.some((e) => !e.lang)) throw new Error('geo3d:pfettenNeigung: keine Pfetten');
      const hoch = E.reduce((a, e) => (e.z > a.z ? e : a)), tief = E.reduce((a, e) => (e.z < a.z ? e : a));
      const d = Math.abs(-(tief.c[0] - hoch.c[0]) * hoch.ax[1] + (tief.c[1] - hoch.c[1]) * hoch.ax[0]);
      if (!(d > 0) || hoch.z - tief.z <= 0) throw new Error('geo3d:pfettenNeigung: kein Anstieg');
      return Math.atan((hoch.z - tief.z) / d) * 180 / Math.PI;
    },
    firstRichtung: (gc: string, min: number, max: number, eindeutig: number) => {
      let c = 0, s = 0, as = 0;
      for (const { T } of tins(g(gc))) {
        let c1 = 0, s1 = 0, a1 = 0;
        neigungen(T, (w, a, nx, ny) => { if (w >= min && w <= max) { const t = Math.atan2(nx, ny); c1 += a * Math.cos(2 * t); s1 += a * Math.sin(2 * t); a1 += a; } });
        c += c1; s += s1; as += a1;
      }
      if (as <= 0) throw new Error('geo3d:firstRichtung: keine geneigte Dachfläche');
      if (Math.hypot(c, s) / as < eindeutig) throw new Error('geo3d:firstRichtung: Fallrichtungen nicht eindeutig');
      return rund(modPy(Math.atan2(s, c) / 2 * (180 / Math.PI) + 90, 180), 6);
    },
    // rand: die Enden um so viel (m) nach innen, damit eine Probe nicht auf der Ecke zu einem anstossenden Bauteil liegt
    probenEntlang: (linie: string, abstand: number, rand: number = 0) => {
      const [a, b] = erstesLetztes(linie);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const t = rand > 0 && L > 2 * rand ? rand / L : 0;
      const x0 = a[0] + t * (b[0] - a[0]), y0 = a[1] + t * (b[1] - a[1]), x1 = b[0] - t * (b[0] - a[0]), y1 = b[1] - t * (b[1] - a[1]);
      return mpWkt(proben(x0, y0, x1, y1, abstand));
    },
    // Auslegung, nicht amtlich bestätigt: eine Probe bis kante m neben einem Dreieck zählt als Treffer (Höhe der Ebene des Dreiecks); es gilt der höchste Treffer
    // DK.2 (David 16.12.2026): Oberkante der Dachkonstruktion als durchgehende Fläche: je Punkt die höchste Höhe der Oberseiten im
    //   Grundriss höchstens luecke daneben (ihre Ebene fortgesetzt, nie über ihrer höchsten Ecke); mit direktem Treffer nur bis luecke
    //   darüber, ohne direkten Treffer bis luecke über dem höchsten direkten Treffer der Reihe (ohne Treffer in der Reihe: keine Brücke,
    //   wie geo3d:lotrechtJePunkt). Überbrückt die Lücken zwischen Sparren
    //   und setzt sie mit der Neigung bis zur Fassadenflucht fort
    dachJePunkt: (pts: string, gc: string, luecke: number) => {
      const S = oberseite(gc), P = mp(pts), dir = P.map(([e, n]) => hoechste(S, e, n)).filter((z) => z === z);
      const o = dir.length ? Math.max(...dir) + luecke : -Infinity;   // Obergrenze der Reihe: höchster direkter Treffer + Lücke; ohne Treffer keine Brücke
      return mpWkt(P.map(([e, n]) => [e, n, dachNah(S, e, n, luecke, o)]));
    },
    lotrechtJePunkt: (pts: string, gc: string, kante: number = MESSPARAMETER.MP_Lotrecht_Kante) => { const S = oberseite(gc); return mpWkt(mp(pts).map(([e, n]) => [e, n, kante > 0 ? hoechsteNah(S, e, n, kante) : hoechste(S, e, n)])); },
    ersetzeLeer: (a: string, b: string) => { const A = mp(a), B = mp(b); return mpWkt(A.map(([e, n, z], i) => [e, n, z === z ? z : B[i][2]])); },
    maxJePunkt: (a: string, b: string) => {
      const A = mp(a), B = mp(b);
      return mpWkt(A.map(([e, n, z], i) => { const y = B[i][2]; return [e, n, z !== z && y !== y ? NaN : z !== z ? y : y !== y ? z : Math.max(z, y)]; }));
    },
    ohneLeer: (s: string) => mpWkt(mp(s).filter((q) => q[2] === q[2])),
    // Punkte einer Reihe ohne Höhe (Probe zwischen zwei Stäben) bekommen die Höhe linear zwischen den Nachbarn mit Höhe, am Ende
    // die des nächsten; nur bis luecke m vom nächsten Punkt mit Höhe, sonst bleiben sie leer
    // KOR.4: die Firstlinie (Punkte mit Höhe) waagrecht in ihrer Richtung bis zur Fassadenflucht (Rand des Umrisses)
    // verlängern, Proben alle abstand m und am Rand, mit der Höhe des Endpunkts; ein Ende ausserhalb des Umrisses bleibt. Die Firstlinie
    // sind die Punkte bis kante unter dem höchsten
    verlaengereBisFlucht: (pts: string, umriss: string, abstand: number, kante: number = MESSPARAMETER.MP_First_Kantentoleranz) => {
      const P = pts.includes('EMPTY') ? [] : mp(pts).filter((q) => q[2] === q[2]);
      if (P.length < 2) return pts;
      // nur die höchsten Punkte (bis kante unter dem Höchsten) bestimmen Richtung und Enden der Firstlinie
      const zmax = Math.max(...P.map((q) => q[2])), H = P.filter((q) => q[2] >= zmax - kante);
      const weit = (q: number[]) => H.reduce((m, x) => (Math.hypot(x[0] - q[0], x[1] - q[1]) > Math.hypot(m[0] - q[0], m[1] - q[1]) ? x : m));
      const B = weit(H[0]), A = weit(B), L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 1e-6) return pts;
      const dx = (B[0] - A[0]) / L, dy = (B[1] - A[1]) / L;
      const kanten = teileVon(g(umriss)).filter((p) => p.t === 'Polygon' && !istLeer(p)).flatMap((p) => (p as { r: number[][][] }).r.map((q) => q.map(p2)))
        .flatMap((r) => r.slice(1).map((q, i) => [r[i], q]));
      const innen = (x: number, y: number) => kanten.reduce((c, [u, v]) => ((u[1] > y) !== (v[1] > y) && x < u[0] + ((y - u[1]) * (v[0] - u[0])) / (v[1] - u[1]) ? !c : c), false);
      const neu: number[][] = [];
      for (const [e, sx, sy] of [[A, -dx, -dy], [B, dx, dy]] as Array<[number[], number, number]>) {
        if (!innen(e[0], e[1])) continue;
        let t = Infinity;
        for (const [u, v] of kanten) {
          const ex = v[0] - u[0], ey = v[1] - u[1], den = sx * ey - sy * ex;
          if (Math.abs(den) < 1e-12) continue;
          const wx = u[0] - e[0], wy = u[1] - e[1], tt = (wx * ey - wy * ex) / den, uu = (wx * sy - wy * sx) / den;
          if (tt > 1e-9 && uu >= -1e-9 && uu <= 1 + 1e-9) t = Math.min(t, tt);
        }
        if (!Number.isFinite(t)) continue;
        for (let d = abstand; d < t - 1e-6; d += abstand) neu.push([e[0] + sx * d, e[1] + sy * d, e[2]]);
        neu.push([e[0] + sx * t, e[1] + sy * t, e[2]]);
      }
      return mpWkt([...P, ...neu]);
    },
    fuelleLuecken: (s: string, luecke: number) => {
      const P = mp(s), ok = P.map((q) => q[2] === q[2]), hoch = Math.max(...P.filter((_, i) => ok[i]).map((q) => q[2]));
      const d = (i: number, j: number) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]);
      return mpWkt(P.map(([e, n, z], i) => {
        if (ok[i]) return [e, n, z];
        let a = -1, b = -1;
        for (let j = i - 1; j >= 0; j--) if (ok[j]) { a = j; break; }
        for (let j = i + 1; j < P.length; j++) if (ok[j]) { b = j; break; }
        if (a >= 0 && b >= 0) return d(a, b) <= luecke ? [e, n, P[a][2] + (P[b][2] - P[a][2]) * d(a, i) / d(a, b)] : [e, n, z];
        const k = a >= 0 ? a : b;
        if (k < 0 || d(k, i) > luecke) return [e, n, z];
        // DK.1: vor dem ersten und nach dem letzten Treffer mit der Neigung der zwei nächsten Treffer fortsetzen (ein Pfettenkopf
        //   am Giebel wird so nicht waagrecht bis zur Ecke gezogen); mit nur einem Treffer oder steiler als ivhba:MP_Dach_Neigung_Max dessen Höhe
        let k2 = -1;
        if (a >= 0) { for (let j = a - 1; j >= 0; j--) if (ok[j]) { k2 = j; break; } } else for (let j = b + 1; j < P.length; j++) if (ok[j]) { k2 = j; break; }
        const m = k2 < 0 || d(k, k2) <= 0 ? NaN : (P[k][2] - P[k2][2]) / d(k, k2);
        if (!(Math.abs(m) <= Math.tan(MESSPARAMETER.MP_Dach_Neigung_Max * Math.PI / 180))) return [e, n, P[k][2]];   // steiler als ein Dach: Höhe
        return [e, n, Math.min(P[k][2] + m * d(k, i), hoch)];   // nie über dem höchsten Treffer der Reihe
      }));
    },
    // KOR.6: die Traufteile einer Seite: Strecken der Oberkante (Punkte in Reihe entlang der Seite), in denen sie waagrecht läuft
    // (Neigung je Schritt unter neigMin Grad), mindestens minlen lang. Ein Ende an der ersten oder letzten Probe reicht bis zur Ecke;
    // sonst bis dorthin, wo die geneigte Nachbarstrecke (Gerade durch ihre zwei nächsten Proben) die Höhe der Endprobe erreicht.
    // Ergebnis MULTILINESTRING Z auf der Seite mit den Höhen der Proben; ohne Traufteil leer
    traufTeil: (pts: string, seite: string, neigMin: number, minlen: number) => {
      const P = mp(pts).filter((q) => q[2] === q[2]);
      const leer = CRS + 'MULTILINESTRING Z EMPTY';
      const [a, b] = erstesLetztes(seite), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (P.length < 2 || L < 1e-9) return leer;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
      const Q = P.map(([e, n, z]) => [(e - a[0]) * ux + (n - a[1]) * uy, z]).sort((x, y) => x[0] - y[0]);
      const t = Math.tan((neigMin * Math.PI) / 180);
      const flach = Q.slice(1).map((q, i) => Math.abs(q[1] - Q[i][1]) <= t * Math.max(q[0] - Q[i][0], 1e-9));
      // s, wo die Gerade durch Q[i], Q[j] die Höhe z erreicht, begrenzt auf [lo, hi]; ohne Neigung die Mitte
      const schnitt = (i: number, j: number, z: number, lo: number, hi: number) => {
        const dz = Q[j][1] - Q[i][1];
        if (Math.abs(dz) < 1e-9) return (lo + hi) / 2;
        return Math.min(hi, Math.max(lo, Q[i][0] + ((z - Q[i][1]) * (Q[j][0] - Q[i][0])) / dz));
      };
      // eine Probe liegt im Traufteil, wenn beide Schritte an ihr flach sind (die Probe am Knick nicht)
      const pf = Q.map((_, i) => (i === 0 || flach[i - 1]) && (i === Q.length - 1 || flach[i]));
      const teile: string[] = [];
      for (let i = 0; i < Q.length; i++) {
        if (!pf[i]) continue;
        let j = i;
        while (j + 1 < Q.length && pf[j + 1]) j++;
        const i0 = i, i1 = j;   // Proben i0..i1
        i = j;
        if (i1 === i0) continue;
        const z0 = Q[i0][1], z1 = Q[i1][1];
        const s0 = i0 === 0 ? 0 : i0 >= 2 ? schnitt(i0 - 2, i0 - 1, z0, Q[i0 - 1][0], Q[i0][0]) : (Q[i0 - 1][0] + Q[i0][0]) / 2;
        const s1 = i1 === Q.length - 1 ? L : i1 + 2 < Q.length ? schnitt(i1 + 1, i1 + 2, z1, Q[i1][0], Q[i1 + 1][0]) : (Q[i1][0] + Q[i1 + 1][0]) / 2;
        if (s1 - s0 < minlen) continue;
        const P2 = [[s0, z0], ...Q.slice(i0, i1 + 1).filter((q) => q[0] > s0 + 1e-6 && q[0] < s1 - 1e-6), [s1, z1]];
        teile.push('(' + P2.map(([s, z]) => `${r(a[0] + ux * s)} ${r(a[1] + uy * s)} ${r(z)}`).join(', ') + ')');
      }
      return teile.length ? CRS + 'MULTILINESTRING Z (' + teile.join(', ') + ')' : leer;
    },
    minZUnter: (terr: string, pts: string) => { const t = terrain(terr); return Math.min(...liesPunkte(pts).map(([e, n]) => t.hoehe(e, n))); },
    maxUeber: (pts: string, terr: string) => { const t = terrain(terr); return Math.max(...liesPunkte(pts).map(([e, n, z]) => z - t.hoehe(e, n))); },
    ueberEbene: (pts: string, z: number, terr: string) => {
      const t = terrain(terr);
      return CRS + 'MULTIPOINT ZM (' + mp(pts).map(([e, n]) => { const h = t.hoehe(e, n); return `(${r(e)} ${r(n)} ${r(h)} ${r(Math.max(0, z - h))})`; }).join(', ') + ')';
    },
    // UGV.1: je Punkt mit M > 0 (geo3d:ueberEbene) eine lotrechte Linie vom Terrain (Z) bis Z + M; ohne solchen Punkt leer
    lotLinien: (pts: string) => {
      const P = mp(pts).filter((q) => q.length >= 4 && q[3] > 0);
      if (!P.length) return CRS + 'MULTILINESTRING Z EMPTY';
      return CRS + 'MULTILINESTRING Z (' + P.map(([e, n, h, m]) => `(${r(e)} ${r(n)} ${r(h)}, ${r(e)} ${r(n)} ${r(h + m)})`).join(', ') + ')';
    },
    aufTerrain: (seite: string, terr: string, abstand: number) => {
      const t = terrain(terr), [[x0, y0], [x1, y1]] = erstesLetztes(seite), dx = x1 - x0, dy = y1 - y0;
      const ts = new Set<number>([0, 1]);
      const L = Math.hypot(dx, dy), k = Math.max(2, Math.trunc(Math.ceil(rund(L, 3) / abstand)) + 1);
      for (const v of linspace(k)) ts.add(v);
      const T = t.S.T;
      for (let o = 0; o < T.length; o += 9) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const px = T[o + 3 * a], py = T[o + 3 * a + 1], ex = T[o + 3 * b] - px, ey = T[o + 3 * b + 1] - py;
        const den = dx * ey - dy * ex;
        if (!(Math.abs(den) > 1e-12)) continue;
        const wx = px - x0, wy = py - y0, s = (wx * ey - wy * ex) / den, u = (wx * dy - wy * dx) / den;
        if (s > 0 && s < 1 && u >= 0 && u <= 1) ts.add(npRund(s, 12));
      }
      const pts = [...ts].sort((a, b) => a - b).map((s) => { const e = x0 + s * dx, n = y0 + s * dy; return `${r(e)} ${r(n)} ${r(t.hoehe(e, n))}`; });
      return CRS + 'LINESTRING Z (' + pts.join(', ') + ')';
    },
    maxUeberLinie: (pts: string, linie: string) => {
      const P = liesPunkte(linie), L = [0];
      for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
      const ax = P[0][0], ay = P[0][1], dx = P[P.length - 1][0] - ax, dy = P[P.length - 1][1] - ay, tot = Math.hypot(dx, dy) || 1;
      const Z = P.map((p) => p[2]);
      return Math.max(...liesPunkte(pts).map(([e, n, z]) => z - interp(((e - ax) * dx + (n - ay) * dy) / tot, L, Z)));
    },
    // Lotrechte Linie Fuss -> Punkt; Fuss eine Höhe (höchster Punkt), eine Fassadenlinie (Punkt wie maxUeberLinie) oder ein
    // Terrain-TIN (grösste Höhe über dem Terrain lotrecht darunter; Punkte in keinem Dreieck zählen nicht)
    lotlinie: (pts: string, fuss: string | number) => {
      let hoehe = (_e: number, _n: number) => Number(fuss);
      if (typeof fuss === 'string' && fuss.includes('TIN')) {
        const t = terrain(fuss);
        hoehe = (e, n) => t.hoeheOderNaN(e, n);
      } else if (typeof fuss === 'string') {
        const P = liesPunkte(fuss), L = [0];
        for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
        const ax = P[0][0], ay = P[0][1], dx = P[P.length - 1][0] - ax, dy = P[P.length - 1][1] - ay, tot = Math.hypot(dx, dy) || 1;
        const Z = P.map((p) => p[2]);
        hoehe = (e, n) => interp(((e - ax) * dx + (n - ay) * dy) / tot, L, Z);
      }
      const l = liesPunkte(pts).map(([e, n, z]) => ({ e, n, z, f: hoehe(e, n) })).filter((p) => p.f === p.f);
      if (!l.length) throw new Error('geo3d:lotlinie: keine Punkte');
      const max = l.reduce((m, p) => Math.max(m, p.z - p.f), -Infinity), k = (x: number) => Number(x.toFixed(6));
      const p = l.filter((x) => x.z - x.f >= max - 1e-6).reduce((a, b) => (k(b.e) < k(a.e) || (k(b.e) === k(a.e) && k(b.n) < k(a.n)) ? b : a));
      return CRS + `LINESTRING Z (${r(p.e)} ${r(p.n)} ${r(p.f)}, ${r(p.e)} ${r(p.n)} ${r(p.z)})`;
    },
    trefferOben: (gc: string, pkt: string, zvon: number, zbis: number) => {
      const S = strahl(gc), out: string[] = [];
      for (const p of zahlen(pkt)) {
        let m = -Infinity;
        for (const z of S.treffer(p[0], p[1])) if (z >= zvon - 1e-6 && z <= zbis + 1e-6 && z > m) m = z;   // TF.3: 1 µm Rechenrauschen der Geometrie (Platte 423.40000009 bei Fenster bis 423.40)
        if (m !== -Infinity) out.push(`(${r(p[0])} ${r(p[1])} ${r(m)})`);
      }
      return out.length ? CRS + 'MULTIPOINT Z (' + out.join(', ') + ')' : 'MULTIPOINT Z EMPTY';
    },
    trefferDarueber: (gc: string, pkt: string, spalt: number, zbis: number) => {
      const S = strahl(gc), out: string[] = [];
      for (const p of zahlen(pkt).filter((q) => q.length >= 3)) {
        let m = Infinity;
        for (const z of S.treffer(p[0], p[1])) if (z > p[2] + spalt && z <= zbis && z < m) m = z;
        if (m !== Infinity) out.push(`(${r(p[0])} ${r(p[1])} ${r(m)} ${r(m - p[2])})`);
      }
      return out.length ? CRS + 'MULTIPOINT ZM (' + out.join(', ') + ')' : 'MULTIPOINT ZM EMPTY';
    },
    lotrechtAuf: (pts: string, gc: string) => {
      const S = new Suchgitter(alle(gc)), out: string[] = [];
      for (const [e, n] of pts.includes('EMPTY') ? [] : liesPunkte(pts)) { const z = hoechste(S, e, n); if (z === z) out.push(`(${r(e)} ${r(n)} ${r(z)})`); }
      return CRS + (out.length ? 'MULTIPOINT Z (' + out.join(', ') + ')' : 'MULTIPOINT Z EMPTY');
    },
    ueberDach: (wand: string, dach: string, ab: number, tol: number) => {
      const F = oberseite(dach.includes('TIN') ? dach : '');
      for (const { T } of tins(g(wand))) for (let i = 0; i < T.length; i += 3) {
        const z = T[i + 2];
        if (z <= ab) continue;
        const h = hoechste(F, T[i], T[i + 1]);
        if (h !== h || z > h + tol) return true;
      }
      return false;
    },
  };
}

// ---------------------------------------------------------------------------- TS.M Gruppe 3: Fassadenflucht, Buckel, Vereinigung, höchste Linie

/** bk.ring_ab_festem_punkt: Ring (geschlossen) ab dem Punkt mit kleinstem e, dann n; Orientierung bleibt. */
function ringAbFestemPunkt(r: number[][]): number[][] {
  const k = r.slice(0, -1);
  if (!k.length) return r;
  let i = 0;
  for (let j = 1; j < k.length; j++) if (k[j][0] < k[i][0] || (k[j][0] === k[i][0] && k[j][1] < k[i][1])) i = j;
  const q = [...k.slice(i), ...k.slice(0, i)];
  return [...q, q[0]];
}
/** GEOS-Orientierung: äusserer Ring im Uhrzeigersinn, Löcher gegen */
const imUhrzeiger = (r: number[][]) => (ringFlaeche(r) > 0 ? r.slice().reverse() : r);
const wieGeos = (p: Poly): Poly => p.map((q, k) => (k === 0 ? imUhrzeiger(q) : ringFlaeche(q) < 0 ? q.slice().reverse() : q));
const sammlung = (ringe: number[][][]) =>
  CRS + (ringe.length ? 'GEOMETRYCOLLECTION (' + ringe.map((q) => 'POLYGON (' + ringText(q) + ')').join(', ') + ')' : 'GEOMETRYCOLLECTION EMPTY');

/** _ohne_buckel: rechteckige Vorsprünge (innen = false) oder Rücksprünge (innen = true) bis tiefe aus dem Ring */
function ohneBuckel(ring: number[][], tiefe: number, anteil: number | null, innen = false): number[][] {
  const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const gerade = (p: number[][]) => {
    const q = p.slice();
    let i = 0;
    while (q.length > 3 && i < q.length) {
      const a = q[(i - 1 + q.length) % q.length], b = q[i], c = q[(i + 1) % q.length];
      if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-6 * Math.max(1, dist(a, c))) { q.splice(i, 1); i = 0; } else i++;
    }
    return q;
  };
  const fl = (p: number[][]) => Math.abs(ringFlaeche([...p, p[0]]));
  let pts = gerade(ring.slice(0, -1).map((p) => [p[0], p[1]]));
  let flaeche = fl(pts), weiter = true;
  while (weiter && pts.length >= 8) {
    weiter = false;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [a0, a1, c0, c1, e0] = [0, 1, 2, 3, 4].map((k) => pts[(i + k) % n]);
      let ux = a1[0] - a0[0], uy = a1[1] - a0[1];
      const la = Math.hypot(ux, uy);
      if (la < 1e-6) continue;
      ux /= la; uy /= la;
      const lb = dist(a1, c0), ld = dist(c1, e0);
      if (lb > tiefe + 1e-6 || Math.abs(lb - ld) > 0.01 || lb < 1e-3) continue;
      if (Math.abs((c0[0] - a1[0]) * ux + (c0[1] - a1[1]) * uy) > 0.01 || Math.abs((e0[0] - c1[0]) * ux + (e0[1] - c1[1]) * uy) > 0.01) continue;
      if (Math.abs(-(e0[0] - a0[0]) * uy + (e0[1] - a0[1]) * ux) > 0.01) continue;
      const e1 = pts[(i + 5) % n];
      if (anteil !== null && dist(c0, c1) > anteil * Math.abs((e1[0] - a0[0]) * ux + (e1[1] - a0[1]) * uy) + 1e-6) continue;
      const raus = new Set([(i + 1) % n, (i + 2) % n, (i + 3) % n]);
      const neu = pts.filter((_, k) => !raus.has(k));
      if (neu.length >= 3 && einfacherRing([...neu, neu[0]]) && (innen ? fl(neu) > flaeche + 1e-6 : fl(neu) < flaeche - 1e-6)) {
        pts = gerade(neu); flaeche = fl(pts); weiter = true;
        break;
      }
    }
  }
  return [...pts, pts[0]];
}

/** Punkte auf einer Strecke ab a im Abstand s, dazu das Ende (np.append(np.arange(0, L, s), L), interpolate) */
function probenStrecke(a: number[], b: number[], s: number): number[][] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [...arange(0, L, s), L].map((t) => entlang([a, b], t));
}
/** union_all(LineStrings, grid 1e-6): Strecken eingerastet, an Endpunkten und Kreuzungen der anderen geteilt, gleiche Stücke
 *  einmal; die Richtung bleibt die der Eingabe. */
function knoteStrecken(K: number[][][]): number[][][] {
  const sn = (v: number) => Math.round(v / RASTER) * RASTER;
  const S = K.map(([a, b]) => [[sn(a[0]), sn(a[1])], [sn(b[0]), sn(b[1])]]);
  const out: number[][][] = [], seen = new Set<string>();
  for (const s of S) {
    const [a, b] = s, dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    if (!L2) continue;
    const ts = [0, 1];
    const auf = (p: number[]) => {
      const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
      if (t <= 1e-12 || t >= 1 - 1e-12) return;
      if (Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / Math.sqrt(L2) <= RASTER / 2) ts.push(t);
    };
    for (const o of S) {
      if (o === s) continue;
      const [c, d] = o;
      auf(c); auf(d);
      const ex = d[0] - c[0], ey = d[1] - c[1], den = dx * ey - dy * ex;
      if (den) {
        const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den, u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den;
        if (t > 1e-12 && t < 1 - 1e-12 && u > 1e-12 && u < 1 - 1e-12) ts.push(t);
      }
    }
    const tt = [...new Set(ts)].sort((x, y) => x - y);
    const pt = (t: number) => (t === 0 ? a : t === 1 ? b : [sn(a[0] + t * dx), sn(a[1] + t * dy)]);
    for (let i = 0; i + 1 < tt.length; i++) {
      const p = pt(tt[i]), q = pt(tt[i + 1]);
      if (p[0] === q[0] && p[1] === q[1]) continue;
      const k = p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]) ? `${p}|${q}` : `${q}|${p}`;
      if (!seen.has(k)) { seen.add(k); out.push([p, q]); }
    }
  }
  return out;
}

function gruppe3(U: Umgebung): Record<string, Funktion> {
  const { g, E, alle, projektion } = U;
  const fluchtMerk = new Map<string, { aussen: number[][][]; innen: number[][][] }>();
  U.leerer.push(() => fluchtMerk.clear());

  /** bk._beruehrende_schliessen */
  const beruehrende = (polys: Poly[], b: number): Poly[] => {
    if (b <= 0 || polys.length < 2) return polys;
    const offen = polys.filter((p) => p.length === 1), rest = polys.filter((p) => p.length > 1);
    if (offen.length < 2) return polys;
    const gruppen = E.vereinige(offen.flatMap((p) => E.gehrung([p], b / 2)));
    const out = [...rest];
    for (const gr of gruppen) {
      const glieder = offen.filter((p) => schneidenFlaechen([gr], [p]));
      if (glieder.length < 2) { out.push(...glieder); continue; }
      const dick = E.vereinige(glieder.flatMap((p) => E.gehrung([p], b)));
      if (dick.length !== 1 || dick[0].length < 2) { out.push(...glieder); continue; }
      const ring = E.gehrung([[dick[0][0]]], -b);
      if (ring.length === 1) out.push([ring[0][0], ...dick[0].slice(1)]); else out.push(...ring);
    }
    return out;
  };
  /** bk.op_fassadenflucht über _netze(gc) */
  const flucht = (gc: string, s: number, v: number, m: number, b: number) => {
    const key = `${s}|${v}|${m}|${b}|${gc}`;
    let f = fluchtMerk.get(key);
    if (f) return f;
    const roh = projektion(alle(gc), 1e-8);
    // Teile, die sich nur berühren (Spalt unter b, z. B. leicht schiefe Wände), werden ein Teil; sonst bliebe eine Wand ein eigener
    //   Teil und der Umriss offen (Modell_D, Südwand der Südhälfte). Nur wenn das Teile vereinigt, sonst bleibt die Projektion.
    const zu0 = b > 0 && roh.length > 1 ? E.gehrung(E.vereinige(roh.flatMap((p) => E.gehrung([p], b))), -b) : roh;
    const polys = beruehrende(zu0.length < roh.length ? zu0 : roh, b);
    const ringe: number[][][] = [];
    for (const p of polys) {
      const zu = E.gehrung(E.gehrung([[p[0]]], s), -s);
      if (zu.length !== 1) continue; // MultiPolygon: fällt nach simplify weg
      const r = vereinfacheRing(ringAbFestemPunkt(imUhrzeiger(zu[0][0])), v);
      if (Math.abs(ringFlaeche(r)) >= m) ringe.push(r);
    }
    const innen = new Set<number>();
    ringe.forEach((r, i) => {
      for (let j = 0; j < ringe.length; j++) {
        if (j === i) continue;
        const o = E.puffer({ t: 'Polygon', r: [ringe[j]] } as Geom, 0.01);
        if (flaeche(E.differenz([[r]], o)) < 1e-9) { innen.add(i); break; }
      }
    });
    f = { aussen: ringe.filter((_, i) => !innen.has(i)), innen: ringe.filter((_, i) => innen.has(i)) };
    if (fluchtMerk.size > 32) fluchtMerk.clear();
    fluchtMerk.set(key, f);
    return f;
  };

  const polyText = (rr: number[][][]) => 'POLYGON (' + rr.map(ringText).join(', ') + ')';
  const ausgabe = (teile: number[][][][]) =>
    CRS + (teile.length === 1 ? polyText(teile[0]) : 'MULTIPOLYGON (' + teile.map((t) => '(' + t.map(ringText).join(', ') + ')').join(', ') + ')');
  const ringeVon = (p: Geom) => {
    if (p.t !== 'Polygon' || istLeer(p)) throw new Error('kein Polygon');
    return p.r.map((q) => q.map(p2));
  };

  return {
    /** H3: Länge der Seite höchstens tol vom Rand des Umrisses (S ∩ MultiLineString(Ränder).buffer(tol), rund) */
    buendigLaenge: (seite: string, umriss: string, tol: number) => {
      const rand = teileVon(g(umriss)).filter((p) => p.t === 'Polygon' && !istLeer(p)).flatMap((p) => (p as { r: number[][][] }).r.map((q) => q.map(p2)));
      if (!rand.length) return 0;
      const band = E.puffer({ t: 'MultiLineString', g: rand } as Geom, tol);
      return linieInFlaechen(linienVon(g(seite)).map((l) => l.map(p2)), band).reduce((a, l) => a + linienLaenge(l), 0);
    },
    aussenRinge: (gc: string, s: number, v: number, m: number, b = 0) => sammlung(flucht(gc, s, v, m, b).aussen),
    // KOR.7 (David 15.12.): Teile desselben Gebäudes, die sich im 3D berühren oder überschneiden (über Aussenwände und Geschossböden,
    //   auch unter dem Terrain), sind ein Baukörper: ihre Ringe werden einer, der Spalt wird mit der halben grössten Lücke geschlossen.
    aussenRingeVerbunden: (gc: string, el: string, s: number, v: number, m: number, b = 0) => {
      const ringe = flucht(gc, s, v, m, b).aussen;
      if (ringe.length < 2 || !el.includes('TIN')) return sammlung(ringe);
      const teile = tins(g(el)).map(({ T }) => {
        let z0 = Infinity, z1 = -Infinity;
        for (let i = 2; i < T.length; i += 3) { if (T[i] < z0) z0 = T[i]; if (T[i] > z1) z1 = T[i]; }
        return { p: projektion(T, 1e-9), z0, z1 };
      }).filter((t) => t.p.length);
      const TOL = 1e-3, wurzel = teile.map((_, i) => i);
      const w = (i: number): number => (wurzel[i] === i ? i : (wurzel[i] = w(wurzel[i])));
      for (let i = 0; i < teile.length; i++) for (let j = 0; j < i; j++) {
        const A = teile[i], B = teile[j];
        if (A.z0 > B.z1 + TOL || B.z0 > A.z1 + TOL) continue;
        if (schneidenFlaechen(A.p, B.p) || abstand(alsGeom(A.p), alsGeom(B.p)) <= TOL) wurzel[w(i)] = w(j);
      }
      const ringW = ringe.map((r) => new Set(teile.flatMap((t, i) => (schneidenFlaechen([[r]], t.p) ? [w(i)] : []))));
      const rw = ringe.map((_, i) => i), rwz = (i: number): number => (rw[i] === i ? i : (rw[i] = rwz(rw[i])));
      for (let i = 0; i < ringe.length; i++) for (let j = 0; j < i; j++) if ([...ringW[i]].some((x) => ringW[j].has(x))) rw[rwz(i)] = rwz(j);
      const gruppen = new Map<number, number[]>();
      ringe.forEach((_, i) => { const k = rwz(i); if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k)!.push(i); });
      const out: number[][][] = [];
      for (const gl of gruppen.values()) {
        if (gl.length === 1) { out.push(ringe[gl[0]]); continue; }
        // grösste Entfernung einer Ecke von den übrigen Ringen der Gruppe, halb: so schliesst die Gehrung die ganze Lücke zwischen ihnen
        let d = 0;
        gl.forEach((i, k) => { const rest = alsGeom(gl.filter((_, j) => j !== k).map((j) => [ringe[j]])); for (const p of ringe[i]) d = Math.max(d, abstand({ t: 'Point', c: p } as Geom, rest)); });
        const h = d / 2 + TOL;
        const zu = E.gehrung(E.vereinige(gl.flatMap((i) => E.gehrung([[ringe[i]]], h))), -h);
        if (zu.length !== 1) { for (const i of gl) out.push(ringe[i]); continue; }
        out.push(vereinfacheRing(ringAbFestemPunkt(imUhrzeiger(zu[0][0])), v));
      }
      return sammlung(out);
    },
    innenRinge: (gc: string, s: number, v: number, m: number, b = 0) => sammlung(flucht(gc, s, v, m, b).innen),

    ohneVorspruenge: (u: string, tiefe: number, anteil?: number | null) =>
      ausgabe(teileVon(g(u)).map((p) => { const R = ringeVon(p); return [ohneBuckel(R[0], tiefe, anteil ?? null), ...R.slice(1)]; })),
    ohneRuecksprunge: (u: string, tiefe: number, anteil: number) => {
      let zu = 0;
      const teile = teileVon(g(u)).map((p) => {
        const R = ringeVon(p), q = [ohneBuckel(R[0], tiefe, anteil, true), ...R.slice(1)];
        if (polyFlaeche(q) > polyFlaeche(R) + 1e-6) { zu++; return q; }
        return R;
      });
      return zu ? ausgabe(teile) : u;
    },

    vereinigeSchneidende: (gc: string, m: number) => {
      if (!gc.includes('TIN')) return sammlung([]);
      const pr = tins(g(gc)).map(({ T }) => projektion(T, 1e-9));
      const gruppe = pr.map((_, i) => i);
      const wurzel = (i: number) => { while (gruppe[i] !== i) i = gruppe[i]; return i; };
      for (let i = 0; i < pr.length; i++) for (let j = 0; j < i; j++) if (schneidenFlaechen(pr[i], pr[j])) gruppe[wurzel(i)] = wurzel(j);
      const teile = new Map<number, Poly[]>();
      pr.forEach((p, i) => { const w = wurzel(i); if (!teile.has(w)) teile.set(w, []); teile.get(w)!.push(...p); });
      const out: number[][][] = [];
      for (const t of teile.values()) {
        const u = E.vereinige(t, RASTER);
        if (u.length === 1 && polyFlaeche(u[0]) >= m) out.push(ringAbFestemPunkt(imUhrzeiger(u[0][0])));
      }
      return sammlung(out);
    },

    /** Höchste Kanten, dazu Raster, Rand und Ecken der ganzen Oberseite (bk.op_hoechste_linie_oberseite ohne Abzug, ganz = True) */
    hoechsteLinie: (gc: string, abstand: number, kante: number = MESSPARAMETER.MP_First_Kantentoleranz) => {
      const leer = CRS + 'MULTIPOINT EMPTY';
      const T = alle(gc), m = T.length / 9;
      if (!m) return leer;
      const nz = nzVon(T), oben: number[] = [];
      for (let t = 0; t < m; t++) if (nz[t] >= 0.2) oben.push(t);
      const pts: number[][] = [];
      if (!oben.length) return leer;
      let zmax = -Infinity;
      for (const t of oben) for (const k of [2, 5, 8]) zmax = Math.max(zmax, T[t * 9 + k]);
      const kanten = new Map<string, number[][]>();
      for (const t of oben) {
        const o = t * 9, P = [[T[o], T[o + 1], T[o + 2]], [T[o + 3], T[o + 4], T[o + 5]], [T[o + 6], T[o + 7], T[o + 8]]];
        for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
          const a = P[i], b = P[j];
          if (a[2] >= zmax - kante && b[2] >= zmax - kante && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6) {
            const ra = [npRund(a[0], 6), npRund(a[1], 6)], rb = [npRund(b[0], 6), npRund(b[1], 6)];
            const [p, q] = ra[0] < rb[0] || (ra[0] === rb[0] && ra[1] <= rb[1]) ? [ra, rb] : [rb, ra];
            kanten.set(`${p}|${q}`, [p, q]);
          }
        }
      }
      if (!kanten.size) {
        let bi = oben[0] * 9;
        for (const t of oben) for (const k of [0, 3, 6]) if (T[t * 9 + k + 2] > T[bi + 2]) bi = t * 9 + k;
        pts.push([T[bi], T[bi + 1]]);
      } else {
        for (const [a, b] of knoteStrecken([...kanten.values()])) pts.push(...probenStrecke(a, b, abstand));
      }
      const ps: Poly[] = [];
      for (const t of oben) {
        const o = t * 9, rr = [[T[o], T[o + 1]], [T[o + 3], T[o + 4]], [T[o + 6], T[o + 7]], [T[o], T[o + 1]]];
        if (Math.abs(ringFlaeche(rr)) > 1e-9) ps.push([rr]);
      }
      const fl = E.vereinige(ps, RASTER).map(wieGeos);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of fl) for (const q of p[0]) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
      for (const y of arange(y0, y1 + abstand, abstand)) for (const x of arange(x0, x1 + abstand, abstand)) if (enthaeltPunkt(fl, [x, y])) pts.push([x, y]);
      const ringe = fl.map((p) => p[0]), L = ringe.reduce((a, q) => a + linienLaenge(q), 0);
      for (const s of arange(0, L, abstand)) { // interpolate, bei mehreren Ringen über die Teile hintereinander
        let acc = 0;
        for (const q of ringe) { const l = linienLaenge(q); if (s <= acc + l) { pts.push(entlang(q, s - acc)); break; } acc += l; }
      }
      for (const t of oben) for (const k of [0, 3, 6]) pts.push([T[t * 9 + k], T[t * 9 + k + 1]]); // Ecken der Dachflächen
      const out: number[][] = [];
      for (const [e, n] of new Map(pts.map((p) => [`${p}`, p])).values()) { // jeder Punkt einmal
        let hit = false;
        for (let t = 0; t < m && !hit; t++) if (nz[t] >= 0.2 && !Number.isNaN(baryEins(T, t, e, n))) hit = true;
        if (hit) out.push([e, n]);
      }
      if (!out.length) return leer;
      return CRS + 'MULTIPOINT (' + out.map(([e, n]) => `(${r(e)} ${r(n)})`).join(', ') + ')';
    },
  };
}

const kreuzVon = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const zwischen = (p: number[], a: number[], b: number[]) =>
  p[0] >= Math.min(a[0], b[0]) - 1e-9 && p[0] <= Math.max(a[0], b[0]) + 1e-9 && p[1] >= Math.min(a[1], b[1]) - 1e-9 && p[1] <= Math.max(a[1], b[1]) + 1e-9;

/** TS.M: Linie ∩ Linie wie GEOS intersection: gemeinsame Stücke (Linien) und Kreuzungspunkte; Punkte auf gemeinsamen Stücken
 *  fallen weg. Nur Punkte: POINT / MULTIPOINT, nur Linien: LINESTRING / MULTILINESTRING, beides: Sammlung (Linien zuerst, wie OverlayNG). */
function linieSchnittLinie(LA: number[][][], LB: number[][][]): Geom {
  const st = (L: number[][][]) => L.flatMap((l) => l.slice(0, -1).map((q, i) => [p2(q), p2(l[i + 1])]));
  const SA = st(LA), SB = st(LB), linien: number[][][] = [], pu: number[][] = [];
  for (const [a, b] of SA) for (const [c, d] of SB) {
    const dx = b[0] - a[0], dy = b[1] - a[1], ex = d[0] - c[0], ey = d[1] - c[1], den = dx * ey - dy * ex, L2 = dx * dx + dy * dy;
    if (!L2 || !(ex * ex + ey * ey)) continue;
    if (den === 0 || Math.abs(den) <= 1e-15 * L2) {
      if (Math.abs(kreuzVon(a, b, c)) > 1e-12 * Math.sqrt(L2)) continue; // parallel, nicht auf einer Geraden
      const tc = ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / L2, td = ((d[0] - a[0]) * dx + (d[1] - a[1]) * dy) / L2;
      const t0 = Math.max(0, Math.min(tc, td)), t1 = Math.min(1, Math.max(tc, td));
      const at = (t: number) => (t === 0 ? a : t === 1 ? b : t === tc ? c : t === td ? d : [a[0] + t * dx, a[1] + t * dy]);
      if (t1 > t0) linien.push([at(t0), at(t1)]); else if (t1 === t0) pu.push(at(t0));
      continue;
    }
    const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den, u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) continue;
    pu.push(t === 0 ? a : t === 1 ? b : u === 0 ? c : u === 1 ? d : [a[0] + t * dx, a[1] + t * dy]);
  }
  const P: number[][] = [];
  for (const q of pu) if (!P.some((r) => r[0] === q[0] && r[1] === q[1]) && !linien.some(([c, d]) => Math.abs(kreuzVon(c, d, q)) <= 1e-12 && zwischen(q, c, d))) P.push(q);
  const pg: Geom | null = P.length ? (P.length === 1 ? { t: 'Point', c: P[0] } as Geom : { t: 'MultiPoint', g: P } as Geom) : null;
  if (!linien.length) return pg ?? { t: 'LineString', c: [] } as Geom;
  if (!pg) return linienAlsGeom(linien);
  return { t: 'GeometryCollection', g: [...linien.map((c) => ({ t: 'LineString', c }) as Geom), ...P.map((c) => ({ t: 'Point', c }) as Geom)] } as Geom;
}

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.1 (D63): nach «Prüfen A/B» zeichnet der Viewer wieder Gelände, Parzellengrenzen und Nachbargebäude (wie vor ALT.1). Nur
 * Anzeige, keine Messung: gezeichnet wird, was der Lauf schon hat (Terrain-TIN und AV-Gebäude der Rückrufe des Kerns, Parzellenring
 * und Abstandslinien der Geodienste, Nachbarparzellen des Vorlaufs). UMG.3: die Linien liegen auf dem Gelände (lib/geo/drape-lines.ts);
 * nach dem Urteil lädt die Anzeige dazu das grosse Gelände und die Nachbargebäude mit Dach (umgebungLtplus.ts) und zeichnet neu. Fehlt
 * etwas, fehlt nur diese Zeichnung; der Grund kommt zurück. UMG.4: Nachbargebäude ohne 3D-Modell nur als Grundriss auf dem Gelände,
 * Parzellen und Abstandslinien im ganzen Feld des grossen Geländes (umgebungWeit.ts), das grosse Gelände genau ohne das Feld des Mess-TIN.
 */

import type { MeshData } from '@ifc-lite/geometry';
import { innererPunkt, ringeAusWkt } from '@pruefung/baurecht';
import { useViewerStore } from '@/store';
import { gatherModelStores } from '@/hooks/gatherModelStores';
import { selectAnchorGeoref } from '@/lib/geo/useAnchorGeoreference';
import { totalYupOffset } from '@/lib/geo/coordinate-frame';
import { projectedPointToViewer } from '@/lib/geo/projected-to-viewer';
import { reprojectLv95ToPoint } from '@/lib/geo/lv95';
import { metersToMapUnits } from '@/lib/geo/cesium-placement';
import { bestimmeBezugsebene } from '@/lib/geo/bezugsebene';
import { TERRAIN_OVERLAY_EXPRESS_ID } from '@/lib/geo/terrain-mesh';
import { drapeLines, drapeSegment, indexTerrain, type Terrain } from '@/lib/geo/drape-lines';
import { anteil, anzeigeKasten, aufErsetztem, grundriss, ladeUmgebung, TEXT_SWISSTOPO, ueberlappung, type GeladeneUmgebung, type Kasten, type LadeUmgebung, type Pt, type Umrissflaeche } from './umgebungLtplus';
import { ladeLinienWeit, type WeiteLinien } from './umgebungWeit';
import { umgebung3dLeeren, umgebung3dSetzen, umgebung3dSignal, useUmgebung3d } from './overlay3d';
import { GELAENDE_FARBE, gelaendeInLv95 } from './luftbild';
import { kernGelaendeSetzen } from './kernGelaende';
import { useUmgebungLegende, type LegendenEintrag } from './umgebungLegende';
import { nummernSetzen, schilderAus } from './parzellenNummern';
import { annotationenZahlSetzen, useAnnotationenUmgebung } from './annotationenAus';

type Punkt3 = { x: number; y: number; z: number };
/** LV95 (m, Höhe in LN02) → Viewer; null, wenn der Punkt sich nicht umrechnen lässt. */
export type Abbildung = (e: number, n: number, h?: number) => Promise<Punkt3 | null>;

/** Was der Lauf für die Anzeige hat; fehlt ein Feld, fehlt die Zeichnung. WKT in LV95. */
export interface UmgebungDaten {
  /** Terrain-TIN, wie es der Kern bekommen hat (TIN Z …) */
  tin?: string;
  /** eigene Parzelle (Geodienst `parzelle`) */
  parzelle?: ReadonlyArray<{ wkt: string }>;
  /** Ringe der Nachbarparzellen (Kataster des Vorlaufs) */
  nachbarParzellen?: ReadonlyArray<readonly Pt[]>;
  /** AV-Gebäude der Nachbarn, wie sie der Kern bekommen hat */
  gebaeude?: ReadonlyArray<{ wkt: string }>;
  /** ERS.1: Umrisse der weggelassenen AV-Gebäude auf der eigenen Parzelle (Ersatzbau); die 3D-Gebäude darauf werden nicht gezeichnet */
  ersetzt?: ReadonlyArray<readonly Pt[]>;
  /** Abstandslinien der Geodienste des Laufs, je Art */
  abstandslinien?: Partial<Record<LinienArt, ReadonlyArray<{ wkt: string }>>>;
  /** Sperrflächen des Kerns (LV95-Ringe) je Linienart: die Seite, die schraffiert wird */
  sperrflaechen?: Partial<Record<LinienArt, ReadonlyArray<readonly Pt[]>>>;
}

/** Baulinien und Abstandslinien, je Art eine Farbe (RGB 0–1); die eigene Parzelle und die Nachbarn haben ihre Farbe in overlay3d.ts. */
export const LINIEN_ARTEN = {
  verkehrsbaulinien: { name: 'Verkehrsbaulinie', farbe: [0.83, 0.12, 0.2] },
  waldabstandslinien: { name: 'Waldabstandslinie', farbe: [0.1, 0.5, 0.2] },
  gewaesserabstandslinien: { name: 'Gewässerabstandslinie', farbe: [0.1, 0.35, 0.85] },
} as const;
export type LinienArt = keyof typeof LINIEN_ARTEN;

/** Erdton (luftbild.ts), UMG.5 undurchsichtig und schattiert über die Normalen. */
const TERRAIN_FARBE = GELAENDE_FARBE;
/** Nachbargebäude: dezent grau, Dach dunkler. */
const WAND_FARBE: [number, number, number, number] = [0.8, 0.8, 0.8, 1];
const DACH_FARBE: [number, number, number, number] = [0.55, 0.55, 0.56, 1];
/** Breite der Bänder, mit denen Baulinien gezeichnet werden, m. */
const BAND_M = 0.4;
/** Ab diesem Anteil des Grundrisses in der eigenen Parzelle steht dort das Modell: das bestehende Gebäude wird nicht gezeichnet. */
const EIGEN_ANTEIL = 0.5;

/** Ein Ring als Linienliste (Punktpaare) auf der Höhe y; Punkte ohne Umrechnung entfallen. */
export async function ringLinien(ring: readonly Pt[], ab: Abbildung, y: number): Promise<number[]> {
  const [a0, z0] = [ring[0], ring[ring.length - 1]];
  const offen = ring.length > 1 && a0[0] === z0[0] && a0[1] === z0[1] ? ring.slice(0, -1) : ring;   // WKT und GeoJSON schliessen den Ring
  const punkte = (await Promise.all(offen.map(([e, n]) => ab(e, n)))).filter((p): p is Punkt3 => p !== null);
  if (punkte.length < 2) return [];
  return punkte.flatMap((a, i) => { const b = punkte[(i + 1) % punkte.length]; return [a.x, y, a.z, b.x, y, b.z]; });
}

/** Die Linienliste ohne Kanten, die auch in `weg` liegen (auf 1 cm, beide Richtungen): sonst überdeckt die Nachbargrenze die eigene. */
export function ohneKanten(linien: readonly number[], weg: readonly number[]): number[] {
  const name = (k: readonly number[]) => [0, 3].map((i) => k.slice(i, i + 3).map((x) => Math.round(x * 100)).join(' ')).sort().join('|');
  const namen = new Set(kantenVon(weg).map(name));
  return kantenVon(linien).filter((k) => !namen.has(name(k))).flat();
}

/** Dreiecke in Viewer-Lage (y oben): je Dreieck drei Ecken x, y, z. */
export type Dreiecke = Float64Array;
const dreiecke = (m: Pick<MeshData, 'positions' | 'indices' | 'origin'>): Dreiecke =>
  Float64Array.from({ length: m.indices.length * 3 }, (_, k) => m.positions[m.indices[Math.floor(k / 3)] * 3 + k % 3] + (m.origin?.[k % 3] ?? 0));

const verbinde = (teile: readonly Dreiecke[]): Dreiecke => {
  const aus = new Float64Array(teile.reduce((n, g) => n + g.length, 0));
  teile.reduce((o, g) => (aus.set(g, o), o + g.length), 0);
  return aus;
};
const kantenVon = (l: readonly number[]) => Array.from({ length: l.length / 6 }, (_, i) => l.slice(i * 6, i * 6 + 6));

/** Die Linienliste ohne doppelte Kanten (auf 1 cm, beide Richtungen): zwei Nachbarparzellen teilen ihre Grenze, gezeichnet wird sie einmal. */
export function ohneDoppelte(linien: readonly number[]): number[] {
  const name = (k: readonly number[]) => [0, 3].map((i) => k.slice(i, i + 3).map((x) => Math.round(x * 100)).join(' ')).sort().join('|');
  const gesehen = new Set<string>();
  return kantenVon(linien).filter((k) => { const n = name(k); if (gesehen.has(n)) return false; gesehen.add(n); return true; }).flat();
}

/** Liegt der Punkt im Ring (gerade Anzahl Schnitte nach rechts: aussen)? */
export function imRing([x, y]: Pt, ring: readonly Pt[]): boolean {
  let drin = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) drin = !drin;
  }
  return drin;
}

/** Linien liegen so viel über der Fläche, damit sie nicht mit ihr flimmern (wie DL.1, terrainlinien.ts `heben`). */
export const UMGEBUNG_HEBEN_M = 0.05;

/** y und z vertauscht (Viewer: y oben; drape-lines: z oben), hin wie zurück. */
const tausche = (l: ArrayLike<number>): Float64Array => Float64Array.from(l, (_, i) => l[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]);
/** Dreiecke in Viewer-Lage als Gelände für drape-lines. */
export const gelaende = (dr: Dreiecke): Terrain => indexTerrain(tausche(dr));

/** Was die Projektion einer Linienliste ergab: gezeichnete Linien, Längen im Grundriss und grösster Versatz fürs Bild über dem TIN. */
export interface Projektion { linien: number[]; laenge: number; aufTin: number; versatz: number }

/**
 * Linienliste (Viewer-Lage) auf das Gelände gelegt, siehe drapeLines. Ausserhalb bleibt ein Stück auf seiner Höhe (flach, ±0.00; dort
 * ist keine Höhe bekannt) oder entfällt (`weg`). Gezeichnet wird UMGEBUNG_HEBEN_M darüber und, wo das Gelände des Modells höher liegt,
 * so viel über diesem (nur fürs Bild). Mit `flach` bleibt die Höhe der Liste (Fuss eines Gebäudes), das Modellgelände gilt trotzdem.
 */
export function projiziere(linien: readonly number[], tin: Terrain, modell: Terrain | undefined, o: { flach?: boolean; weg?: boolean } = {}): Projektion {
  const r = drapeLines(tausche(linien), tin, { lift: UMGEBUNG_HEBEN_M, occluder: modell, flat: o.flach, outside: o.weg ? 'drop' : 'keep' });
  return { linien: [...tausche(r.segments)], laenge: r.length, aufTin: r.lengthOnTerrain, versatz: r.maxLift };
}

/** Netz aus dem TIN des Kerns (gleiche Dreiecke); undefined, wenn das TIN leer ist oder ein Punkt sich nicht umrechnen lässt. */
export async function terrainNetz(tin: string, ab: Abbildung): Promise<MeshData | undefined> {
  const nummer = new Map<string, number>(), punkte: Array<[number, number, number]> = [], indices: number[] = [];
  for (const m of tin.matchAll(/\(\(([^()]+)\)\)/g)) {
    const ecken = m[1].split(',').slice(0, 3).map((t) => t.trim());
    if (ecken.length < 3) continue;
    for (const k of ecken) {
      let i = nummer.get(k);
      if (i === undefined) {
        const p = k.split(/\s+/).map(Number);
        if (p.length !== 3 || !p.every(Number.isFinite)) return undefined;
        i = punkte.length;
        nummer.set(k, i);
        punkte.push(p as [number, number, number]);
      }
      indices.push(i);
    }
  }
  if (!indices.length) return undefined;
  return gelaendeNetz(punkte, indices, ab);   // ein Punkt ohne Umrechnung gäbe eine Spitze: lieber kein Gelände
}

/** Normalen je Ecke: Mittel der anliegenden Dreiecke nach Fläche, nach oben gerichtet (y oben). */
export function normalenAus(positions: Float32Array, indices: ArrayLike<number>): Float32Array {
  const n = new Float32Array(positions.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const u = [0, 1, 2].map((k) => positions[b + k] - positions[a + k]), v = [0, 1, 2].map((k) => positions[c + k] - positions[a + k]);
    let q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (q[1] < 0) q = q.map((x) => -x);
    for (const e of [a, b, c]) for (let k = 0; k < 3; k++) n[e + k] += q[k];
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]);
    if (l > 0) { n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } else n[i + 1] = 1;
  }
  return n;
}

/** Gelände als Netz: LV95/LN02-Punkte in den Viewer, schattiert; die Lage in LV95 bleibt fürs Luftbild gemerkt. Undefined, wenn ein Punkt fehlt. */
async function gelaendeNetz(punkte: ReadonlyArray<readonly [number, number, number]>, indices: readonly number[], ab: Abbildung): Promise<MeshData | undefined> {
  const lage = await Promise.all(punkte.map(([e, n, h]) => ab(e, n, h)));
  const positions = new Float32Array(lage.length * 3), en = new Float64Array(lage.length * 2);
  for (const [i, p] of lage.entries()) {
    if (!p) return undefined;
    positions.set([p.x, p.y, p.z], i * 3);
    en.set([punkte[i][0], punkte[i][1]], i * 2);
  }
  const idx = new Uint32Array(indices);
  const m: MeshData = { expressId: TERRAIN_OVERLAY_EXPRESS_ID, positions, normals: normalenAus(positions, idx), indices: idx, color: TERRAIN_FARBE };
  gelaendeInLv95(m, en);
  return m;
}

export const netzAus = (positions: Float32Array, color: [number, number, number, number], eben = false): MeshData => {
  const normals = new Float32Array(positions.length);
  for (let o = 0; o < positions.length; o += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = positions.subarray(o, o + 9);
    const n = eben ? [0, 1, 0] : [(by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (let e = 0; e < 9; e++) normals[o + e] = n[e % 3] / l;
  }
  return { expressId: TERRAIN_OVERLAY_EXPRESS_ID, positions, normals, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i), color };
};

/**
 * UMG.6 (CHK.3 A1): die Dreiecke des Umgebungsgeländes, die ganz unter dem Gelände des Modells (IfcSite) liegen, fallen aus dem Bild
 * (Ecken und Schwerpunkt im Grundriss darunter); sonst stechen sie durch das Modellgelände. Ändert nur die Indizes, das Netz bleibt
 * dasselbe (Luftbild). Gibt die Zahl der weggelassenen Dreiecke zurück. Linien und Kern legen weiter auf das ganze Gelände.
 */
export function unterModellWeg(m: MeshData, modell: Terrain): number {
  const o = m.origin ?? [0, 0, 0], p = m.positions, idx = m.indices;
  const unter = (x: number, z: number) => drapeSegment([x, z, 0, x + 1e-3, z, 0], modell).length > 0;
  const bleibt: number[] = [];
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const xs = [0, 1, 2].map((k) => p[idx[t + k] * 3] + o[0]), zs = [0, 1, 2].map((k) => p[idx[t + k] * 3 + 2] + o[2]);
    const weg = xs.every((x, k) => unter(x, zs[k])) && unter((xs[0] + xs[1] + xs[2]) / 3, (zs[0] + zs[1] + zs[2]) / 3);
    if (!weg) bleibt.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  const n = (idx.length - bleibt.length) / 3;
  if (n) m.indices = Uint32Array.from(bleibt);
  return n;
}

/** Linienliste (Viewer-Lage, schon projiziert) als waagrechte Bänder, 0.1 m darüber (sonst verschwände die Bandkante im Hang). */
export function baender(linien: readonly number[], breite = BAND_M): Float32Array {
  return new Float32Array(kantenVon(linien).flatMap(([ax, ay, az, bx, by, bz]) => {
    const l = Math.hypot(bx - ax, bz - az), u = 0.1;
    if (l < 1e-6) return [];
    const qx = (-(bz - az) / l) * breite / 2, qz = ((bx - ax) / l) * breite / 2;
    const [a, b, c, e] = [[ax + qx, ay + u, az + qz], [bx + qx, by + u, bz + qz], [bx - qx, by + u, bz - qz], [ax - qx, ay + u, az - qz]];
    return [...a, ...b, ...c, ...a, ...c, ...e];
  }));
}

/** Wie weit die Schraffur über die eigene Parzelle hinausgeht, und wie weit höchstens von der Linie weg, m. */
const PUFFER_M = 2.5, TIEF_M = 20;

/**
 * David 16./17.12.: die Seite einer Linie, auf der nicht gebaut werden darf, grob schraffiert. Die Seite kommt aus der Sperrfläche des
 * Kerns, wo es eine gibt; sonst ist es die vom Gebäude (`bezug`) abgewandte: was man von dort nur über die Linie erreicht. Gezeichnet
 * wird auf der eigenen Parzelle und ${PUFFER_M} m darüber hinaus. Schräge Streifen, je Linienart einmal, ohne Überlappung. Reine Anzeige.
 */
export function schraffiert(
  linien: readonly number[], parzelle: readonly number[], bezug?: readonly [number, number], sperr: ReadonlyArray<readonly Pt[]> = [],
  abstand = 1.3, breite = 0.4,
): Float32Array {
  const lin = kantenVon(linien), par = kantenVon(parzelle);
  if (lin.length === 0 || par.length === 0) return new Float32Array();
  const [mx, mz] = bezug ?? [par.reduce((s, k) => s + k[0]!, 0) / par.length, par.reduce((s, k) => s + k[2]!, 0) / par.length];
  const abstandZu = (x: number, z: number, k: readonly number[]) => {
    const dx = k[3]! - k[0]!, dz = k[5]! - k[2]!, s = Math.max(0, Math.min(1, ((x - k[0]!) * dx + (z - k[2]!) * dz) / (dx * dx + dz * dz || 1)));
    return { d: Math.hypot(x - k[0]! - dx * s, z - k[2]! - dz * s), y: k[1]! + (k[4]! - k[1]!) * s };
  };
  const inParzelle = (x: number, z: number) => par.filter((k) => (k[2]! > z) !== (k[5]! > z) && x < k[0]! + ((k[3]! - k[0]!) * (z - k[2]!)) / (k[5]! - k[2]!)).length % 2 === 1;
  const jenseits = (x: number, z: number) => lin.some((k) => {
    const rx = mx - x, rz = mz - z, sx = k[3]! - k[0]!, sz = k[5]! - k[2]!, n = rx * sz - rz * sx;
    if (Math.abs(n) < 1e-9) return false;
    const u = ((k[0]! - x) * sz - (k[2]! - z) * sx) / n, v = ((k[0]! - x) * rz - (k[2]! - z) * rx) / n;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1;
  });
  /** Höhe, wenn der Punkt schraffiert wird, sonst undefined. */
  const hier = (x: number, z: number): number | undefined => {
    if (!inParzelle(x, z) && !par.some((k) => abstandZu(x, z, k).d <= PUFFER_M)) return undefined;
    let nah = { d: Infinity, y: 0 };
    for (const k of lin) { const a = abstandZu(x, z, k); if (a.d < nah.d) nah = a; }
    if (nah.d > TIEF_M) return undefined;
    // mit Sperrfläche des Kerns genau diese (David 17.12.: nichts darüber hinaus)
    const gesperrt = sperr.length ? sperr.some((r) => imRing([x, z], r)) : jenseits(x, z);
    return gesperrt ? nah.y + 0.6 : undefined;
  };
  // Streifen 45° schräg zur längsten Strecke (sonst sähen sie wie weitere Linien aus)
  let lang = 0, w = 0;
  for (const k of lin) { const l = Math.hypot(k[3]! - k[0]!, k[5]! - k[2]!); if (l > lang) { lang = l; w = Math.atan2(k[5]! - k[2]!, k[3]! - k[0]!); } }
  const tx = Math.cos(w + Math.PI / 4), tz = Math.sin(w + Math.PI / 4), nx = -tz, nz = tx;
  const ecken = par.map((k) => [k[0]!, k[2]!] as const);
  const bereich = (f: (p: readonly [number, number]) => number) => [Math.min(...ecken.map(f)) - PUFFER_M, Math.max(...ecken.map(f)) + PUFFER_M] as const;
  const [qa, qb] = bereich(([x, z]) => x * nx + z * nz), [la, lb] = bereich(([x, z]) => x * tx + z * tz);
  // David 17.12.: kein Strich über den Rand: jeder Strich in vier Bahnen, die Enden auf 1 cm an den Rand herangesucht
  const aus: number[] = [], S = 0.2, STUECK = 5, BAHNEN = 4, bahn = breite / BAHNEN;
  for (let q = Math.ceil(qa / abstand) * abstand; q <= qb; q += abstand) {
    for (let j = 0; j < BAHNEN; j++) {
      const ort = (s: number, seite: number) => [nx * (q + seite) + tx * s, nz * (q + seite) + tz * s] as const;
      const bei = (s: number) => { const [x, z] = ort(s, (j + 0.5) * bahn); return hier(x, z); };
      const rand = (drin: number, draussen: number) => { for (let k = 0; k < 5; k++) { const m = (drin + draussen) / 2; if (bei(m) === undefined) draussen = m; else drin = m; } return drin; };
      let von: { s: number; y: number } | undefined, letzte = { s: la, y: 0 }, schritte = 0;
      const zeichne = () => {
        if (!von || letzte.s <= von.s) return;
        const p = ort(von.s, j * bahn), r = ort(letzte.s, j * bahn), u = ort(letzte.s, (j + 1) * bahn), v = ort(von.s, (j + 1) * bahn);
        for (const [[x, z], y] of [[p, von.y], [r, letzte.y], [u, letzte.y], [p, von.y], [u, letzte.y], [v, von.y]] as const) aus.push(x, y, z);
      };
      for (let s = la; s <= lb + S; s += S) {
        const y = s <= lb ? bei(s) : undefined;
        if (y === undefined) {
          if (von) { const ende = rand(letzte.s, s); letzte = { s: ende, y: letzte.y }; zeichne(); von = undefined; }
          continue;
        }
        if (!von) { const anfang = s > la ? rand(s, s - S) : s; von = { s: anfang, y }; schritte = 0; letzte = { s, y }; continue; }
        letzte = { s, y };
        if (++schritte === STUECK) { zeichne(); von = { s, y }; schritte = 0; }
      }
    }
  }
  return new Float32Array(aus);
}

/** Linien (Punktpaare, Höhe y) aus LINESTRING-Texten; LV95 → Viewer. */
async function linienAusWkt(g: ReadonlyArray<{ wkt: string }>, ab: Abbildung, y: number): Promise<number[]> {
  const aus: number[] = [];
  for (const { wkt } of g) {
    const m = /LINESTRING\s*(?:Z\s*)?\(([^()]*)\)/i.exec(wkt);
    const punkte = await Promise.all((m?.[1] ?? '').split(',').map((t) => t.trim().split(/\s+/).map(Number)).filter((q) => q.length >= 2 && q.every(Number.isFinite)).map(([e, n]) => ab(e, n)));
    for (let i = 0; i + 1 < punkte.length; i++) { const a = punkte[i], b = punkte[i + 1]; if (a && b) aus.push(a.x, y, a.z, b.x, y, b.z); }
  }
  return aus;
}

type P3 = readonly [number, number, number];
/** Ein Vieleck (konvex) an der Halbebene `p[achse] <= wert` (oder `>=` mit `aussen`) geschnitten; die Höhe linear dazwischen. */
function schneide(poly: readonly P3[], achse: 0 | 1, wert: number, groesser: boolean): P3[] {
  const drin = (p: P3) => (groesser ? p[achse] >= wert : p[achse] <= wert), aus: P3[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    if (drin(a)) aus.push(a);
    if (drin(a) !== drin(b)) {
      const t = (wert - a[achse]) / (b[achse] - a[achse]);
      aus.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]);
    }
  });
  return aus;
}

/**
 * UMG.4: die Teile des Dreiecks ausserhalb des Rechtecks [e0, n0, e1, n1] als Dreiecke (LV95 mit Höhe). Vier Streifen ohne Überlappung:
 * links, rechts, und dazwischen unten und oben. Was ganz auf einer Seite liegt, bleibt, wie es ist; was ganz drin liegt, entfällt.
 */
export function ausserhalbRechteck(dreieck: readonly [P3, P3, P3], k: readonly [number, number, number, number]): Array<[P3, P3, P3]> {
  const [e0, n0, e1, n1] = k, alle = (f: (p: P3) => boolean) => dreieck.every(f);
  if (alle((p) => p[0] <= e0) || alle((p) => p[0] >= e1) || alle((p) => p[1] <= n0) || alle((p) => p[1] >= n1)) return [[...dreieck]];
  if (alle((p) => p[0] >= e0 && p[0] <= e1 && p[1] >= n0 && p[1] <= n1)) return [];
  const streifen: Array<Array<[0 | 1, number, boolean]>> = [
    [[0, e0, false]], [[0, e1, true]],
    [[0, e0, true], [0, e1, false], [1, n0, false]], [[0, e0, true], [0, e1, false], [1, n1, true]],
  ];
  const aus: Array<[P3, P3, P3]> = [];
  for (const s of streifen) {
    const poly = s.reduce<P3[]>((p, [achse, wert, gr]) => (p.length ? schneide(p, achse, wert, gr) : p), [...dreieck]);
    for (let i = 1; i + 1 < poly.length; i++) {
      const [a, b, c] = [poly[0], poly[i], poly[i + 1]];
      if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 1e-9) aus.push([a, b, c]);
    }
  }
  return aus;
}

/**
 * Das grosse Gelände als Netz ohne das Rechteck des Mess-TIN: dort zeichnet das Mess-TIN selbst, so sieht es unter dem Haus aus wie ohne
 * grosses Gelände. UMG.4: die Dreiecke am Rand werden genau an der Kante geschnitten; vorher lagen dort beide halbdurchsichtigen
 * Flächen übereinander, und um das Mess-TIN lag ein dunkleres Quadrat (David 3.12.).
 * UMG.6 (DAR.3 A6, «weisse Linie über dem First»): wo der echte Rand des Mess-TIN vom Rechteck abweicht oder die Höhen springen, schien
 * der Hintergrund durch. Darum: ein Dreieck, das nicht ganz unter dem Mess-TIN liegt (Ecken und Schwerpunkt), bleibt ganz; das grosse
 * Gelände liegt GROSS_TIEFER_M tiefer (wo beide übereinander liegen, zeigt sich das Mess-TIN, ohne Flimmern); am echten Rand des
 * Mess-TIN schliesst ein senkrechter Streifen zwischen beiden Höhen die Fuge.
 */
export const GROSS_TIEFER_M = 0.03;
/** Die Dreiecke eines TIN-Textes in LV95 (E, N, H je Ecke). */
const tinDreiecke = (tin: string): number[] => [...tin.matchAll(/\(\(([^()]+)\)\)/g)].flatMap((m) => {
  const e = m[1].split(',').slice(0, 3).map((t) => t.trim().split(/\s+/).map(Number));
  return e.length === 3 && e.every((p) => p.length === 3 && p.every(Number.isFinite)) ? e.flat() : [];
});
async function grossesNetz(g: GeladeneUmgebung, messTin: string | undefined, ab: Abbildung): Promise<MeshData | undefined> {
  const t = g.gelaende;
  if (!t) return undefined;
  const mess = messTin ? tinDreiecke(messTin) : [];
  let k: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mess.length; i += 3) k = [Math.min(k[0], mess[i]), Math.min(k[1], mess[i + 1]), Math.max(k[2], mess[i]), Math.max(k[3], mess[i + 1])];
  const messGelaende = mess.length ? indexTerrain(Float64Array.from(mess)) : undefined;
  const unterMess = (e: number, n: number) => !!messGelaende && drapeSegment([e, n, 0, e + 1e-3, n, 0], messGelaende).length > 0;
  const punkt = (i: number): P3 => [t.punkte[i * 3], t.punkte[i * 3 + 1], t.punkte[i * 3 + 2] - GROSS_TIEFER_M];
  const punkte: P3[] = Array.from({ length: t.punkte.length / 3 }, (_, i) => punkt(i)), indices: number[] = [];
  for (let i = 0; i < t.indices.length; i += 3) {
    const [a, b, c] = t.indices.subarray(i, i + 3), d = [punkte[a], punkte[b], punkte[c]] as const;
    const teile = k.every(Number.isFinite) ? ausserhalbRechteck(d, k) : [[...d]];
    if (teile.length === 1 && teile[0][0] === d[0] && teile[0][1] === d[1] && teile[0][2] === d[2]) { indices.push(a, b, c); continue; }
    const ganzUnter = d.every((p) => unterMess(p[0], p[1])) && unterMess((d[0][0] + d[1][0] + d[2][0]) / 3, (d[0][1] + d[1][1] + d[2][1]) / 3);
    if (!ganzUnter) { indices.push(a, b, c); continue; }   // am echten Rand: ganz, sonst bliebe eine Lücke
    for (const teil of teile) for (const p of teil) { indices.push(punkte.length); punkte.push(p); }   // neue Ecken am Schnitt
  }
  // der Randstreifen: Kanten des Mess-TIN, die nur ein Dreieck hat, von der tieferen bis zur höheren der beiden Flächen
  const gross = indexTerrain(Float64Array.from(Array.from({ length: t.indices.length }, (_, j) => punkte[t.indices[j]]).flat()));
  const hoehe = (e: number, n: number) => drapeSegment([e, n, 0, e + 1e-3, n, 0], gross)[0]?.z0;
  const kanten = new Map<string, [number, number]>();
  const name = (o: number) => `${mess[o]},${mess[o + 1]}`;
  for (let o = 0; o < mess.length; o += 9) for (const [x, y] of [[0, 3], [3, 6], [6, 0]]) {
    const s1 = name(o + x), s2 = name(o + y), schluessel = s1 < s2 ? `${s1}|${s2}` : `${s2}|${s1}`;
    if (kanten.has(schluessel)) kanten.delete(schluessel); else kanten.set(schluessel, [o + x, o + y]);
  }
  for (const [p, q] of kanten.values()) {
    const hp = hoehe(mess[p], mess[p + 1]), hq = hoehe(mess[q], mess[q + 1]);
    if (hp === undefined || hq === undefined) continue;
    const ecke = (o: number, h: number): P3 => [mess[o], mess[o + 1], h];
    const [po, pu] = [Math.max(mess[p + 2], hp), Math.min(mess[p + 2], hp) - 0.3], [qo, qu] = [Math.max(mess[q + 2], hq), Math.min(mess[q + 2], hq) - 0.3];
    for (const e of [ecke(p, po), ecke(q, qo), ecke(q, qu), ecke(p, po), ecke(q, qu), ecke(p, pu)]) { indices.push(punkte.length); punkte.push(e); }
  }
  return gelaendeNetz(punkte, indices, ab);
}

/** Entfernt Gelände, Parzellengrenzen und Nachbargebäude (vor jedem Lauf); ein laufendes Zeichnen oder Nachladen bricht ab. */
export function umgebungLeeren(): void {
  useUmgebungLegende.getState().setze([]);
  kernGelaendeSetzen(undefined);
  umgebung3dLeeren();
}

/** Abbildung über die Georeferenz des Modells, Höhe ±0.00 und Gelände (IfcSite) des geprüften Modells; undefined ohne Georeferenz. */
export function lageImViewer(modelId: string): { ab: Abbildung; bodenY: number; modell: Terrain | undefined } | undefined {
  const state = useViewerStore.getState();
  const anchor = selectAnchorGeoref({
    models: state.models,
    legacyDataStore: state.ifcDataStore as Parameters<typeof selectAnchorGeoref>[0]['legacyDataStore'],
    legacyCoordinateInfo: state.geometryResult?.coordinateInfo,
    anchorModelIdOverride: state.anchorModelIdOverride,
    georefMutations: state.georefMutations,
  });
  if (!anchor) return undefined;
  const off = totalYupOffset(anchor.coordinateInfo);
  const origin = { x: -off.x, y: -off.y, z: -off.z };
  const { projectedCRS, lengthUnitScale } = anchor.eff;
  const ab: Abbildung = async (e, n, h) => {
    const p = await reprojectLv95ToPoint(e, n, projectedCRS, lengthUnitScale);
    return p && projectedPointToViewer(h === undefined ? p : { ...p, height: metersToMapUnits(h, projectedCRS, lengthUnitScale) }, anchor.eff, origin);
  };
  // ±0.00 wie bei den Massketten (IvhbRueckmeldung): die Linien liegen flach auf dieser Höhe, wie vor ALT.1
  const geometrie = state.models.get(modelId)?.geometryResult;
  const store = gatherModelStores(state).find((s) => s.modelId === modelId)?.store;
  const koord = geometrie?.coordinateInfo, h = store?.spatialHierarchy;
  const bodenY = bestimmeBezugsebene({
    nullpunktRenderY: -((koord?.wasmRtcOffset?.z ?? 0) + (koord?.originShift?.y ?? 0)),
    storeys: (store?.getEntitiesByType('IfcBuildingStorey') ?? []).map((g) => ({
      elevation: h?.storeyElevations.get(g.expressId) ?? 0, elementIds: h?.getStoreyElements(g.expressId) ?? [],
    })),
    meshes: geometrie?.meshes ?? [],
  }).renderY;
  const site = verbinde((geometrie?.meshes ?? []).filter((m) => m.ifcType === 'IfcSite').map(dreiecke));
  return { ab, bodenY, modell: site.length ? gelaende(site) : undefined };
}

/**
 * Zeichnet die Umgebung des Laufs und gibt Hinweise zurück: je fehlende Zeichnung den Grund, dazu die angenommene
 * Gebäudehöhe. Wirft nie: die Anzeige darf das Prüfergebnis nicht verhindern. Mit `gross` (nachgeladen) liegt alles auf dem grossen
 * Gelände, und Nachbargebäude haben ihre Höhe und ihr Dach. Wird inzwischen geleert (`signal`), wird nichts mehr gezeichnet.
 */
export async function zeichneUmgebung(modelId: string, d: UmgebungDaten, gross?: GeladeneUmgebung, signal = umgebung3dSignal()): Promise<string[]> {
  const gruende: string[] = [];
  const ohne = (was: string, warum: string) => gruende.push(`Anzeige ohne ${was}: ${warum}`);
  try {
    const lage = lageImViewer(modelId);
    if (!lage) { ohne('Umgebung', 'das Modell hat keine Georeferenz'); return gruende; }
    const { ab, bodenY, modell } = lage;
    const netz = d.tin ? await terrainNetz(d.tin, ab) : undefined;
    const weit = gross && await grossesNetz(gross, netz && d.tin, ab);
    // UMG.4: die beiden Flächen stossen an der Kante des Mess-TIN aneinander, ohne sich zu überlappen
    const tin = netz || weit ? gelaende(verbinde([netz, weit].flatMap((m) => (m ? [dreiecke(m)] : [])))) : undefined;
    const netze: MeshData[] = [netz, weit].flatMap((m) => (m ? [m] : []));
    const linien = async (ringe: ReadonlyArray<readonly Pt[]>) => (await Promise.all(ringe.map((r) => ringLinien(r, ab, bodenY)))).flat();
    const ringe = (g: ReadonlyArray<{ wkt: string }> | undefined) => (g ?? []).flatMap((x) => ringeAusWkt(x.wkt));
    // ohne TIN wie bisher flach auf ±0.00
    const lege = (l: number[], o: { flach?: boolean; weg?: boolean } = {}): Projektion => (tin ? projiziere(l, tin, modell, o) : { linien: l, laenge: 0, aufTin: 0, versatz: 0 });
    const teil = (p: Projektion) => `${p.aufTin.toFixed(1)} von ${p.laenge.toFixed(1)} m`;

    const eigeneRinge = ringe(d.parzelle), eigeneFlach = await linien(eigeneRinge);
    if (!eigeneFlach.length) ohne('eigene Parzelle', 'im Kontext des Laufs nicht vorhanden');
    // UMG.4: mit den Liegenschaften des ganzen Geländes alle Parzellen darauf, sonst die angrenzenden des Vorlaufs
    const alle = gross?.linien?.parzellen, mitte = eigeneRinge[0] && innererPunkt(eigeneRinge[0]);
    const nachbarRinge = alle?.length ? alle.filter((r) => !(mitte && imRing(mitte, r))) : (d.nachbarParzellen ?? []);
    const nachbarnFlach = ohneDoppelte(ohneKanten(await linien(nachbarRinge), eigeneFlach));   // vor dem Teilen: danach haben gleiche Kanten andere Stücke
    if (!nachbarnFlach.length) ohne('Nachbarparzellen', 'im Lauf nicht vorhanden');
    const eigene = lege(eigeneFlach), nachbarn = lege(nachbarnFlach, { weg: !!(alle?.length && weit) });
    if (alle?.length) gruende.push(`Anzeige: ${nachbarRinge.length} Parzellen um die eigene aus dem ganzen Feld des Geländes${weit ? ', nur auf dem Gelände' : ''}`);

    // die Mitte des Gebäudes im Modell: von hier aus zählt «die andere Seite» einer Linie
    const bau = (useViewerStore.getState().models.get(modelId)?.geometryResult?.meshes ?? []).filter((m) => !/IfcSite|IfcSpace|IfcAnnotation|IfcOpening/i.test(m.ifcType ?? ''));
    let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
    for (const m of bau) {
      const o = m.origin ?? [0, 0, 0];
      for (let i = 0; i + 2 < m.positions.length; i += 3) {
        const x = m.positions[i]! + o[0], z = m.positions[i + 2]! + o[2];
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (z < bz0) bz0 = z; if (z > bz1) bz1 = z;
      }
    }
    const bezug: [number, number] | undefined = bau.length && bx0 <= bx1 ? [(bx0 + bx1) / 2, (bz0 + bz1) / 2] : undefined;
    const legende: LegendenEintrag[] = [];
    for (const [art, { name, farbe }] of Object.entries(LINIEN_ARTEN) as Array<[LinienArt, (typeof LINIEN_ARTEN)[LinienArt]]>) {
      const lauf = d.abstandslinien?.[art] ?? [], dazu = gross?.linien?.abstandslinien?.[art] ?? [];
      const flach = ohneDoppelte(await linienAusWkt([...lauf, ...dazu], ab, bodenY));   // die des Laufs liegen meist auch im ganzen Feld
      if (!flach.length) continue;
      const p = lege(flach, { weg: !!weit });   // eine Baulinie reicht oft weit über das Gelände hinaus: nur der Teil darauf
      const positions = baender(p.linien);
      if (positions.length) netze.push(netzAus(positions, [...farbe, 1], true));
      // die Baulinie grau, die Abstandslinien in ihrer Farbe
      const sperr = await Promise.all((d.sperrflaechen?.[art] ?? []).map(async (r) => { const l = await ringLinien(r, ab, bodenY); return Array.from({ length: l.length / 6 }, (_, i): Pt => [l[i * 6]!, l[i * 6 + 2]!]); }));
      const striche = schraffiert(p.linien, eigeneFlach, bezug, sperr);
      // am Hang auf das Gelände legen (TIN, wo höher das Gelände des Modells), sonst verschwinden Striche darin
      for (let i = 0; tin && i + 2 < striche.length; i += 3) {
        const x = striche[i]!, z = striche[i + 2]!;
        const h = [tin, modell].flatMap((g) => (g ? drapeSegment([x, z, 0, x + 1e-3, z, 0], g).map((s) => s.z0) : []));
        if (h.length) striche[i + 1] = Math.max(...h) + 0.25;
      }
      if (striche.length) netze.push(netzAus(striche, art === 'verkehrsbaulinien' ? [0.85, 0.85, 0.88, 0.8] : [...farbe, 0.75], true));
      legende.push({ farbe, text: name });
      gruende.push(`Anzeige: ${name} (${lauf.length}${dazu.length ? `, im ganzen Feld ${dazu.length}` : ''}): ${tin ? `${teil(p)} auf dem Gelände` : 'flach auf ±0.00'}`);
    }

    // Gebäude mit Dach (nachgeladen); was überwiegend auf der eigenen Parzelle steht, ersetzt das Modell
    const echte: Umrissflaeche[] = [];
    let eigeneAus = 0, ersetztAus = 0;
    for (const f of gross?.gebaeude ?? []) {
      const u = grundriss(f), innen = Math.max(0, ...eigeneRinge.map((r) => anteil(u, r)));
      if (aufErsetztem(u, d.ersetzt)) { ersetztAus++; continue; }
      if (innen > EIGEN_ANTEIL) { eigeneAus++; continue; }
      if (innen > 0.02) gruende.push(`Anzeige: Nachbargebäude ${f.name} liegt zu ${(innen * 100).toFixed(0)} % auf der eigenen Parzelle, gezeichnet`);
      const punkte = await Promise.all(Array.from({ length: f.punkte.length / 3 }, (_, i) => ab(f.punkte[i * 3], f.punkte[i * 3 + 1], f.punkte[i * 3 + 2])));
      if (punkte.some((p) => !p)) continue;
      for (const [indices, farbe] of [[f.dach, DACH_FARBE], [f.wand, WAND_FARBE]] as const) {
        if (indices.length) netze.push(netzAus(Float32Array.from([...indices].flatMap((i) => { const p = punkte[i]!; return [p.x, p.y, p.z]; })), [...farbe] as typeof WAND_FARBE));
      }
      echte.push(u);
    }
    const umrisse = ringe(d.gebaeude);
    const offen = umrisse.filter((r) => !echte.some((u) => ueberlappung(u, r) >= 0.5));
    if (gross?.gebaeude) {
      gruende.push(`Anzeige: ${echte.length} Nachbargebäude mit Höhe und Dach aus swissBUILDINGS3D (${TEXT_SWISSTOPO}), damit ${umrisse.length - offen.length} von ${umrisse.length} AV-Nachbarn; geprüft wird daran nichts`);
      if (ersetztAus) gruende.push(`Anzeige: ${ersetztAus} bestehende${ersetztAus === 1 ? 's Gebäude' : ' Gebäude'} der amtlichen Vermessung auf der Parzelle ausgeblendet (Ersatzbau angenommen)`);
      if (eigeneAus) gruende.push(`Anzeige: ${eigeneAus} bestehende Gebäude auf der eigenen Parzelle ausgeblendet (dort steht das Modell)`);
    }

    // UMG.4 (David 3.12.: «tu das nicht mit dem pfosten, der ist viel zu hoch das verwirrt»): ohne Höhe nur der Grundriss auf dem Gelände
    const grundrisse = await Promise.all(offen.map(async (r) => lege(await ringLinien(r, ab, bodenY), { weg: !!weit })));
    const gebaeude = grundrisse.flatMap((p) => p.linien);
    const ohneFuss = tin ? grundrisse.filter((p) => p.laenge > 0 && p.aufTin < p.laenge * 0.5).length : 0;
    if (!umrisse.length) ohne('Nachbargebäude', d.gebaeude ? 'der Geodienst nennt keine' : 'im Lauf nicht abgefragt');
    else if (gebaeude.length) gruende.push(`Anzeige: ${gross ? `${offen.length} von ${umrisse.length} Nachbargebäuden` : 'Nachbargebäude'} nur als Grundriss auf dem Gelände (${gross?.gebaeude ? 'in swissBUILDINGS3D nicht gefunden' : 'die Vermessung kennt keine Höhen'}; geprüft wird daran nichts)`);
    if (signal.aborted) return [];   // geleert, während gerechnet wurde
    // UMG.6 (CHK.3 A1): unter dem Modellgelände nur dieses zeigen; erst jetzt, das Gelände der Linien (tin) bleibt ganz
    const ausgeschnitten = modell ? [netz, weit].reduce((s, m) => s + (m ? unterModellWeg(m, modell) : 0), 0) : 0;
    if (ausgeschnitten) gruende.push(`Anzeige: ${ausgeschnitten} Dreiecke des Umgebungsgeländes unter dem Gelände des Modells (IfcSite) weggelassen (nur Bild)`);
    kernGelaendeSetzen(tin ? { tin, ...(modell ? { modell } : {}) } : undefined, modelId);   // DAR.2: dort liegen auch die Linien des Kerns
    umgebung3dSetzen({ eigene: new Float32Array(eigene.linien), nachbarn: new Float32Array([...nachbarn.linien, ...gebaeude]), gelaende: netz ?? null, weitere: netze.filter((m) => m !== netz) });
    // UMG.9 (A4): die IfcAnnotation liegen auf Modellebene; solange die Umgebung gezeichnet ist, nur in der Anzeige aus (UMG.10: aller Modelle)
    const annotationen = gatherModelStores(useViewerStore.getState()).reduce((n, s) => n + (s.store?.getEntitiesByType('IfcAnnotation').length ?? 0), 0);
    annotationenZahlSetzen(annotationen);
    if (annotationen && useAnnotationenUmgebung.getState().aus) gruende.push(`Anzeige: ${annotationen} IFC-Annotation${annotationen === 1 ? "" : "en"} ausgeblendet (liegen auf Modellebene, nicht auf dem Gelände; Schalter «IFC-Annotationen» in der Leiste)`);
    if (weit || gross?.gebaeude) legende.push({ text: `Gelände und Gebäude: ${TEXT_SWISSTOPO} (nur Anzeige)` });
    useUmgebungLegende.getState().setze(legende);
    // UMG.6: die Nummern der Liegenschaften des ganzen Geländes (nur Anzeige)
    const schilder = gross?.linien?.nummern?.length ? await schilderAus(gross.linien.nummern, ab, bodenY, tin, mitte) : undefined;
    if (!signal.aborted) nummernSetzen('umgebung', schilder);
    // UMG.9: die weggelassenen nennen
    if (schilder?.length || schilder?.ausserhalb) gruende.push(`Anzeige: ${schilder.length} Parzellennummern${schilder.ausserhalb ? ` (${schilder.ausserhalb} ausserhalb des Geländes nicht beschriftet)` : ''} (GIS-ZH, Feld nummer)${schilder.some((x) => x.eigene) ? ', die eigene hervorgehoben' : ''}`);

    if (tin) {
      const bild = modell ? ', wo das Gelände des Modells höher liegt, auf diesem (nur Bild)' : '';
      if (eigene.laenge || nachbarn.laenge) gruende.push(`Anzeige: auf dem Gelände (TIN) liegen eigene Parzelle ${teil(eigene)}, Nachbarparzellen ${teil(nachbarn)}; ausserhalb des TIN ist keine Höhe bekannt, dort ${alle?.length && weit ? "liegt die eigene Parzelle flach auf ±0.00, die übrigen Parzellen sind weggelassen" : "liegen die Linien flach auf ±0.00"}${bild}`);
      if (ohneFuss) gruende.push(`Anzeige: ${ohneFuss} von ${offen.length} Grundrissen liegen überwiegend ausserhalb des Geländes${weit ? ' und sind dort weggelassen' : ', dort flach auf ±0.00'}${bild}`);
      const versatz = Math.max(eigene.versatz, nachbarn.versatz);
      if (versatz > UMGEBUNG_HEBEN_M + 0.005) gruende.push(`Anzeige: Linien auf dem TIN bis ${versatz.toFixed(2)} m höher gezeichnet, damit das Gelände des Modells sie nicht verdeckt (nur Bild)`);
    }
    if (!tin) ohne('Gelände', d.tin ? 'TIN nicht darstellbar' : 'der Kern hat kein Terrain bekommen');
    if (!tin && (eigene.linien.length || nachbarn.linien.length || gebaeude.length)) gruende.push('Anzeige: Linien flach auf ±0.00, nicht auf dem Gelände');
  } catch (err) {
    ohne('Umgebung', err instanceof Error ? err.message.split('\n')[0] : String(err));
  }
  return gruende;
}

/**
 * UMG.3: lädt nach dem Urteil das grosse Gelände und die Nachbargebäude mit Dach und zeichnet die Umgebung neu. Gibt die neuen Hinweise
 * zurück; undefined, wenn die Zeichnung inzwischen weg ist (neuer Lauf, Prüfmodus, Modell entfernt) oder nichts zu zeichnen war. Wirft nie.
 */
export async function umgebungNachladen(modelId: string, d: UmgebungDaten, lade: LadeUmgebung = ladeUmgebung, ladeLinien: (k: Kasten) => Promise<WeiteLinien> = ladeLinienWeit): Promise<string[] | undefined> {
  const signal = umgebung3dSignal();
  const ringe = (g: ReadonlyArray<{ wkt: string }> | undefined) => (g ?? []).flatMap((x) => ringeAusWkt(x.wkt));
  const kasten = anzeigeKasten(ringe(d.parzelle), [...(d.nachbarParzellen ?? []), ...ringe(d.gebaeude)]);
  if (!useUmgebung3d.getState().eigene || !kasten) return undefined;
  const text = (err: unknown) => (err instanceof Error ? err.message.split('\n')[0] : String(err));
  // UMG.4: Parzellen und Abstandslinien für das ganze Gelände gleichzeitig mit dem Gelände
  const [geladen, linien] = await Promise.all([
    lade(kasten, signal).catch((err): GeladeneUmgebung => ({ hinweise: [`Anzeige: nur kleines Gelände, ${text(err)}`] })),
    ladeLinien(kasten).catch((err): WeiteLinien => ({ hinweise: [`Anzeige: Parzellen nur im Feld des Laufs (${text(err)})`] })),
  ]);
  if (signal.aborted) return undefined;
  const gross: GeladeneUmgebung = { ...geladen, linien };
  const gruende = await zeichneUmgebung(modelId, d, gross, signal);
  return signal.aborted ? undefined : [...gross.hinweise, ...linien.hinweise, ...gruende];
}

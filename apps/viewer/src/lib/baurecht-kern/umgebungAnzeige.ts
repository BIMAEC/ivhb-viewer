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
import { useKernLauf } from '@/lib/baurecht-kern/paket';
import { TERRAIN_OVERLAY_EXPRESS_ID } from '@/lib/geo/terrain-mesh';
import { drapeLines, drapeSegment, indexTerrain, type Terrain } from '@/lib/geo/drape-lines';
import { anteil, anzeigeKasten, aufErsetztem, grundriss, ladeUmgebung, TEXT_SWISSTOPO, ueberlappung, type GeladeneUmgebung, type Kasten, type LadeUmgebung, type Pt, type Umrissflaeche } from './umgebungLtplus';
import { ladeLinienWeit, type WeiteLinien } from './umgebungWeit';
import { umgebung3dLeeren, umgebung3dSetzen, umgebung3dSignal, useUmgebung3d } from './overlay3d';
import { GELAENDE_FARBE, gelaendeInLv95 } from './luftbild';
import { kernGelaendeSetzen } from './kernGelaende';
import { LAEDT, useUmgebungLegende, type LegendenEintrag } from './umgebungLegende';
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
  verkehrsbaulinien: { name: 'Verkehrsbaulinie', farbe: [0.72, 0.72, 0.76] },   // David 17.12.: grau, rot nur die Überschreitung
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

/** Tiefe des Schraffurbands, senkrecht zur Linie, m. */
const TIEF_M = 1.5;
type Ort = [number, number, number];

/** Punktpaare zu Linienzügen verketten (Enden auf 0,1 m), jede Kette in einer Richtung. */
function ketten(linien: readonly number[]): Ort[][] {
  const k = kantenVon(linien);
  const key = (x: number, z: number) => `${Math.round(x * 10)}:${Math.round(z * 10)}`;
  const an = new Map<string, number[]>();
  k.forEach((s, i) => { for (const e of [key(s[0]!, s[2]!), key(s[3]!, s[5]!)]) an.set(e, [...(an.get(e) ?? []), i]); });
  const weg = new Array<boolean>(k.length).fill(false), aus: Ort[][] = [];
  const laufe = (i: number, von: string) => {
    const kette: Ort[] = [];
    for (let n: number | undefined = i; n !== undefined;) {
      weg[n] = true;
      const s = k[n]!, vor = key(s[0]!, s[2]!) === von;
      const a: Ort = [s[0]!, s[1]!, s[2]!], b: Ort = [s[3]!, s[4]!, s[5]!];
      if (!kette.length) kette.push(vor ? a : b);
      const ende = vor ? b : a;
      kette.push(ende);
      von = key(ende[0], ende[2]);
      n = an.get(von)!.find((x) => !weg[x]);
    }
    aus.push(kette);
  };
  for (const [e, n] of an) if (n.length === 1 && !weg[n[0]!]) laufe(n[0]!, e);
  k.forEach((s, i) => { if (!weg[i]) laufe(i, key(s[0]!, s[2]!)); });
  return aus;
}

/**
 * David 16./17.12.: die Seite einer Linie, auf der nicht gebaut werden darf, als 1,5 m breites Band schräg schraffiert, entlang der
 * GANZEN sichtbaren Linie. Die Seite je Linienzug: aus der Sperrfläche des Kerns, wo sie anliegt; sonst die vom Gebäude (`bezug`)
 * abgewandte, und liegt eine Linie derselben Art dazwischen (Baulinien beidseits der Strasse, Ufer gegenüber), die zugewandte.
 * Stellen nahe am Gebäude zählen mehr. Reine Anzeige.
 */
export function schraffiert(
  linien: readonly number[], parzelle: readonly number[], bezug?: readonly [number, number], sperr: ReadonlyArray<readonly Pt[]> = [],
  abstand = 0.9, breite = 0.3,
): Float32Array {
  const alle = kantenVon(linien), par = kantenVon(parzelle);
  if (alle.length === 0 || (!bezug && par.length === 0)) return new Float32Array();
  const [mx, mz] = bezug ?? [par.reduce((s, k) => s + k[0]!, 0) / par.length, par.reduce((s, k) => s + k[2]!, 0) / par.length];
  /** Wie viele Linien zwischen Gebäude und Punkt liegen (dicht beieinander zählt einmal, die am Punkt selbst nicht). */
  const dazwischen = (x: number, z: number) => {
    const rx = x - mx, rz = z - mz, weit = Math.hypot(rx, rz), treffer: number[] = [];
    for (const k of alle) {
      const sx = k[3]! - k[0]!, sz = k[5]! - k[2]!, n = rx * sz - rz * sx;
      if (Math.abs(n) < 1e-9) continue;
      const u = ((k[0]! - mx) * sz - (k[2]! - mz) * sx) / n, v = ((k[0]! - mx) * rz - (k[2]! - mz) * rx) / n;
      if (u > 0 && (1 - u) * weit > 1.5 && v >= 0 && v <= 1) treffer.push(u * weit);
    }
    return treffer.sort((a, b) => a - b).filter((d, i, a) => i === 0 || d - a[i - 1]! > 0.5).length;
  };
  const gesperrt = (x: number, z: number) => sperr.some((r) => imRing([x, z], r));
  const aus: number[] = [], belegt = new Set<string>();
  for (const kette of ketten(linien)) {
    const bis = [0];
    for (let i = 1; i < kette.length; i++) bis.push(bis[i - 1]! + Math.hypot(kette[i]![0] - kette[i - 1]![0], kette[i]![2] - kette[i - 1]![2]));
    const lang = bis[bis.length - 1]!;
    if (lang < breite) continue;
    let i = 1;
    /** Punkt und Richtung beim Bogenmass s. */
    const bei = (s: number) => {
      while (i > 1 && bis[i - 1]! > s) i--;
      while (i < kette.length - 1 && bis[i]! < s) i++;
      const a = kette[i - 1]!, b = kette[i]!, l = bis[i]! - bis[i - 1]! || 1, t = (s - bis[i - 1]!) / l;
      return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] as Ort, tx: (b[0] - a[0]) / l, tz: (b[2] - a[2]) / l };
    };
    // welche Seite (+1 = links der Laufrichtung)
    let stimme = 0;
    const schritt = Math.max(2, lang / 50);
    for (let s = Math.min(schritt, lang) / 2; s < lang; s += schritt) {
      const { p, tx, tz } = bei(s), nx = -tz, nz = tx, gewicht = 1 / (1 + (p[0] - mx) ** 2 + (p[2] - mz) ** 2);
      const links = gesperrt(p[0] + nx * 0.5, p[2] + nz * 0.5), rechts = gesperrt(p[0] - nx * 0.5, p[2] - nz * 0.5);
      if (links !== rechts) { stimme += (links ? 1 : -1) * gewicht * 1000; continue; }
      const weg = (mx - p[0]) * nx + (mz - p[2]) * nz > 0 ? -1 : 1;
      stimme += (dazwischen(p[0], p[2]) % 2 ? -weg : weg) * gewicht;
    }
    const seite = stimme < 0 ? -1 : 1;
    for (let s = 0; s + breite <= lang; s += abstand) {
      const a = bei(s), b = bei(s + breite);
      // dieselbe Linie doppelt (Lauf und ganzes Feld): nur einmal schraffieren
      const platz = `${Math.round(a.p[0] / 0.6)}:${Math.round(a.p[2] / 0.6)}`;
      if (belegt.has(platz)) continue;
      belegt.add(platz);
      // 45° schräg, sonst sähen die Striche wie weitere Linien aus
      const dx = (-a.tz * seite + a.tx) * TIEF_M, dz = (a.tx * seite + a.tz) * TIEF_M;
      const ort = (q: Ort, f: number) => [q[0] + dx * f, q[1] + 0.6, q[2] + dz * f] as const;
      for (let n = 0; n < 3; n++) {
        const p = ort(a.p, n / 3), r = ort(b.p, n / 3), u = ort(b.p, (n + 1) / 3), v = ort(a.p, (n + 1) / 3);
        for (const q of [p, r, u, p, u, v]) aus.push(...q);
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

/** Der Teil eines Dreiecks (LV95 mit Höhe) im Rechteck [e0, n0, e1, n1], als Dreiecke. */
export function innerhalbRechteck(dreieck: readonly [P3, P3, P3], [e0, n0, e1, n1]: Kasten): Array<[P3, P3, P3]> {
  const grenzen: Array<[0 | 1, number, boolean]> = [[0, e0, true], [0, e1, false], [1, n0, true], [1, n1, false]];
  const poly = grenzen.reduce<P3[]>((p, [achse, wert, gr]) => (p.length ? schneide(p, achse, wert, gr) : p), [...dreieck]);
  const aus: Array<[P3, P3, P3]> = [];
  for (let i = 1; i + 1 < poly.length; i++) {
    const [a, b, c] = [poly[0], poly[i], poly[i + 1]];
    if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 1e-9) aus.push([a, b, c]);
  }
  return aus;
}

/** Strecken (Punktpaare, Viewer-Lage) auf das konvexe Viereck beschnitten, im Grundriss (x, z). */
export function imViereck(linien: readonly number[], ecken: ReadonlyArray<readonly [number, number]>): number[] {
  const sinn = Math.sign(ecken.reduce((s, p, i) => { const q = ecken[(i + 1) % ecken.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0));
  const aus: number[] = [];
  for (let i = 0; i + 5 < linien.length; i += 6) {
    const [x, y, z, x2, y2, z2] = linien.slice(i, i + 6);
    let t0 = 0, t1 = 1;
    ecken.forEach((p, k) => {
      const q = ecken[(k + 1) % ecken.length];
      const abstand = (px: number, pz: number) => sinn * ((q[0] - p[0]) * (pz - p[1]) - (q[1] - p[1]) * (px - p[0]));   // >= 0: drin
      const a = abstand(x, z), b = abstand(x2, z2);
      if (a < 0 && b < 0) t1 = -1;
      else if (a < 0) t0 = Math.max(t0, a / (a - b));
      else if (b < 0) t1 = Math.min(t1, a / (a - b));
    });
    if (t0 >= t1) continue;
    const bei = (t: number) => [x + t * (x2 - x), y + t * (y2 - y), z + t * (z2 - z)];
    aus.push(...bei(t0), ...bei(t1));
  }
  return aus;
}

/** Das grosse Gelände als Netz, auf den Ausschnitt der Anzeige beschnitten. */
async function grossesNetz(g: GeladeneUmgebung, kasten: Kasten, ab: Abbildung): Promise<MeshData | undefined> {
  const t = g.gelaende;
  if (!t) return undefined;
  const punkte: P3[] = Array.from({ length: t.punkte.length / 3 }, (_, i): P3 => [t.punkte[i * 3], t.punkte[i * 3 + 1], t.punkte[i * 3 + 2]]), indices: number[] = [];
  for (let i = 0; i < t.indices.length; i += 3) {
    const [a, b, c] = t.indices.subarray(i, i + 3), d = [punkte[a], punkte[b], punkte[c]] as const;
    if (d.every((p) => p[0] >= kasten[0] && p[0] <= kasten[2] && p[1] >= kasten[1] && p[1] <= kasten[3])) { indices.push(a, b, c); continue; }
    for (const teil of innerhalbRechteck(d, kasten)) for (const p of teil) { indices.push(punkte.length); punkte.push(p); }
  }
  // nur die benutzten Ecken, sonst reicht das Netz für «alles zeigen» weiter als das Bild
  const neu = new Map<number, number>(), benutzt: P3[] = [];
  const um = indices.map((i) => neu.get(i) ?? (neu.set(i, benutzt.push(punkte[i]) - 1), benutzt.length - 1));
  return gelaendeNetz(benutzt, um, ab);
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
    const ringe = (g: ReadonlyArray<{ wkt: string }> | undefined) => (g ?? []).flatMap((x) => ringeAusWkt(x.wkt));
    // David 17.12.: mit dem nachgeladenen Gelände nur der Ausschnitt «eigene und angrenzende Parzellen», und nur EIN Gelände
    const kasten = gross ? anzeigeKasten(ringe(d.parzelle), d.nachbarParzellen ?? []) : undefined;
    const kastenRing: Pt[] | undefined = kasten && [[kasten[0], kasten[1]], [kasten[2], kasten[1]], [kasten[2], kasten[3]], [kasten[0], kasten[3]]];
    const ecken = kastenRing && (await Promise.all(kastenRing.map(([e, n]) => ab(e, n)))).flatMap((p): Array<[number, number]> => (p ? [[p.x, p.z]] : []));
    const schnitt = (l: number[]) => (ecken?.length === 4 ? imViereck(l, ecken) : l);
    const drin = (u: Umrissflaeche) => !kastenRing || anteil(u, kastenRing) >= 0.5;
    const weit = gross && kasten && await grossesNetz(gross, kasten, ab);
    const netz = !weit && d.tin ? await terrainNetz(d.tin, ab) : undefined;   // das Mess-TIN nur als Ersatz
    const flaeche = weit || netz;
    const tin = flaeche ? gelaende(verbinde([dreiecke(flaeche)])) : undefined;
    const netze: MeshData[] = flaeche ? [flaeche] : [];
    const linien = async (ringe: ReadonlyArray<readonly Pt[]>) => (await Promise.all(ringe.map((r) => ringLinien(r, ab, bodenY)))).flat();
    // ohne TIN wie bisher flach auf ±0.00
    const lege = (l: number[], o: { flach?: boolean; weg?: boolean } = {}): Projektion => (tin ? projiziere(l, tin, modell, o) : { linien: l, laenge: 0, aufTin: 0, versatz: 0 });
    const teil = (p: Projektion) => `${p.aufTin.toFixed(1)} von ${p.laenge.toFixed(1)} m`;

    const eigeneRinge = ringe(d.parzelle), eigeneFlach = await linien(eigeneRinge);
    if (!eigeneFlach.length) ohne('eigene Parzelle', 'im Kontext des Laufs nicht vorhanden');
    // UMG.4: mit den Liegenschaften des ganzen Geländes alle Parzellen darauf, sonst die angrenzenden des Vorlaufs
    const alle = gross?.linien?.parzellen, mitte = eigeneRinge[0] && innererPunkt(eigeneRinge[0]);
    const nachbarRinge = alle?.length ? alle.filter((r) => !(mitte && imRing(mitte, r))) : (d.nachbarParzellen ?? []);
    const nachbarnFlach = schnitt(ohneDoppelte(ohneKanten(await linien(nachbarRinge), eigeneFlach)));   // vor dem Teilen: danach haben gleiche Kanten andere Stücke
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
      const flach = schnitt(ohneDoppelte(await linienAusWkt([...lauf, ...dazu], ab, bodenY)));   // die des Laufs liegen meist auch im ganzen Feld
      if (!flach.length) continue;
      const p = lege(flach, { weg: !!weit });   // eine Baulinie reicht oft weit über das Gelände hinaus: nur der Teil darauf
      const positions = baender(p.linien);
      if (positions.length) netze.push(netzAus(positions, [...farbe, 1], true));
      // die Baulinie grau, die Abstandslinien in ihrer Farbe
      // David 17.12.: die verbotene Seite aus der Fläche des Kerns (Sperrfläche, sonst die nicht bebaubare Fläche), gezeichnet wird nur das Band
      const anzeigeArt = art === 'waldabstandslinien' ? 'wald' : art === 'gewaesserabstandslinien' ? 'gewaesser' : undefined;
      const ausAnzeige = (useKernLauf.getState().lauf?.darstellung?.anzeige?.flaechen ?? []).filter((f) => f.art === anzeigeArt).flatMap((f) => f.ringe.slice(0, 1) as unknown as Array<Array<[number, number]>>);
      const sperr = await Promise.all((d.sperrflaechen?.[art]?.length ? d.sperrflaechen[art]! : ausAnzeige).map(async (r) => { const l = await ringLinien(r, ab, bodenY); return Array.from({ length: l.length / 6 }, (_, i): Pt => [l[i * 6]!, l[i * 6 + 2]!]); }));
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
    const ziele = new Set((useKernLauf.getState().lauf?.darstellung?.messlinien ?? []).flatMap((m) => /EGID (\d+)/.exec(m.ziel ?? '')?.[1] ?? []));
    let eigeneAus = 0, ersetztAus = 0;
    for (const f of gross?.gebaeude ?? []) {
      const u = grundriss(f), innen = Math.max(0, ...eigeneRinge.map((r) => anteil(u, r)));
      // David 18.12.: jedes Gebäude auf einer angrenzenden Parzelle und jedes Ziel des Gebäudeabstands ganz zeigen, auch wenn es über den Ausschnitt des Geländes hinausreicht
      if (!drin(u) && !ziele.has(/EGID (\d+)/.exec(f.name)?.[1] ?? '') && !(d.nachbarParzellen ?? []).some((r) => anteil(u, r) >= 0.5)) continue;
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
    const umrisse = ringe(d.gebaeude).filter((r) => drin(r.map(([x, y]) => ({ x, y }))));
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
    const ausgeschnitten = modell ? [flaeche].reduce((s, m) => s + (m ? unterModellWeg(m, modell) : 0), 0) : 0;
    if (ausgeschnitten) gruende.push(`Anzeige: ${ausgeschnitten} Dreiecke des Umgebungsgeländes unter dem Gelände des Modells (IfcSite) weggelassen (nur Bild)`);
    kernGelaendeSetzen(tin ? { tin, ...(modell ? { modell } : {}) } : undefined, modelId);   // DAR.2: dort liegen auch die Linien des Kerns
    umgebung3dSetzen({ eigene: new Float32Array(eigene.linien), nachbarn: new Float32Array([...nachbarn.linien, ...gebaeude]), gelaende: flaeche ?? null, weitere: netze.filter((m) => m !== flaeche) });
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
 * David 17.12.: holt Gelände, Gebäude, Parzellen und Linien für den Ausschnitt; läuft neben dem Prüfen. Bis zur Zeichnung steht
 * «Umgebung wird geladen» in der Legende, gezeichnet wird nur einmal. undefined ohne Parzelle.
 */
export function umgebungLaden(d: Pick<UmgebungDaten, 'parzelle' | 'nachbarParzellen'>, lade: LadeUmgebung = ladeUmgebung, ladeLinien: (k: Kasten) => Promise<WeiteLinien> = ladeLinienWeit): Promise<GeladeneUmgebung | undefined> {
  const signal = umgebung3dSignal();
  const kasten = anzeigeKasten((d.parzelle ?? []).flatMap((x) => ringeAusWkt(x.wkt)), d.nachbarParzellen ?? []);
  if (!kasten) return Promise.resolve(undefined);
  useUmgebungLegende.getState().setze([{ text: LAEDT }]);
  const text = (err: unknown) => (err instanceof Error ? err.message.split('\n')[0] : String(err));
  return Promise.all([
    lade(kasten, signal).catch((err): GeladeneUmgebung => ({ hinweise: [`Anzeige: nur kleines Gelände, ${text(err)}`] })),
    ladeLinien(kasten).catch((err): WeiteLinien => ({ hinweise: [`Anzeige: Parzellen nur im Feld des Laufs (${text(err)})`] })),
  ]).then(([geladen, linien]) => ({ ...geladen, linien }));
}


/**
 * Zeichnet die geladene Umgebung. Gibt die Hinweise zurück; undefined, wenn inzwischen geleert wurde (neuer Lauf, Prüfmodus, Modell
 * entfernt) oder nichts zu zeichnen war. Wirft nie.
 */
export async function umgebungNachladen(modelId: string, d: UmgebungDaten, lade: LadeUmgebung = ladeUmgebung, ladeLinien: (k: Kasten) => Promise<WeiteLinien> = ladeLinienWeit, signal = umgebung3dSignal(), laedt = umgebungLaden(d, lade, ladeLinien)): Promise<string[] | undefined> {
  const gross = await laedt;
  if (!gross || signal.aborted) return undefined;
  const gruende = await zeichneUmgebung(modelId, d, gross, signal);
  if (useUmgebungLegende.getState().eintraege[0]?.text === LAEDT) useUmgebungLegende.getState().setze([]);
  return signal.aborted ? undefined : [...gross.hinweise, ...(gross.linien?.hinweise ?? []), ...gruende];
}

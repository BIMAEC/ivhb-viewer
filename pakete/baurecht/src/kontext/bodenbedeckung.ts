/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Aus apps/viewer/src/lib/geo/av-bodenbedeckung.ts in den Kern verschoben, unverändert (Grünarten aus der Ontologie).
 * Bodenbedeckung der amtlichen Vermessung (GIS-ZH, WFS `ogd-0401`): Gebäude, befestigte und humusierte Flächen,
 * Strassen. Zwei Prüfungen brauchen sie:
 *  - Gebäudeabstand (IVHB 7.2): die Entfernung zwischen den projizierten Fassadenlinien zweier Gebäude, hier zu den
 *    Nachbargebäuden der amtlichen Vermessung;
 *  - Hinweise auf die Flächen rund um die Parzelle (Strassenanteil, IVHB 8.1).
 *
 * Die Bodenbedeckung beschreibt den *heutigen* Zustand. Die Grünflächenziffer prüft der Viewer nicht.
 *
 * Nur der Kanton Zürich ist abgedeckt; ausserhalb liefert der Dienst nichts und das Ergebnis ist `null`.
 */

import { pointSegmentDistance, ringToSegments, type Pt } from './geometrie2d.ts';
import { datumIso } from './protokoll.ts';
import { MESSPARAMETER } from '../messparameter-vorgabe.ts';

export const BODENBEDECKUNG_WFS_URL = 'https://maps.zh.ch/wfs/OGDZHWFS';
export const BODENBEDECKUNG_LAYER = 'ms:ogd-0401_arv_basis_avzh_bodenbedeckung_f';
export const BODENBEDECKUNG_SOURCE_LABEL = 'Bodenbedeckung der amtlichen Vermessung (GIS-ZH, WFS)';

/** The area searched around the parcel, metres: a neighbouring building farther away no longer matters. */
export const SUCHRAND_M = 30;

export type BodenArt = 'gebaeude' | 'unterirdisch' | 'befestigt' | 'gruen' | 'strasse' | 'andere';

export interface BodenFlaeche {
  art: BodenArt;
  /** Kind as the survey names it, e.g. `Gebäude Wohnen`, `Hausumschwung humusiert`. */
  bezeichnung: string;
  /** The polygons of the feature, each as its rings (outer first, then holes), LV95. */
  polygone: Pt[][][];
  /** Eidgenössischer Gebäudeidentifikator (Feld `gwr_egid` der AV-Bodenbedeckung GIS-ZH), nur bei Gebäuden mit Eintrag. */
  egid?: string;
  /** Datenstand (bearbeitungsdatum der AV) als xsd:date */
  datenstand?: string;
  /** BFS-Nummer der Gemeinde (Feld `bfsnr` der AV GIS-ZH), als Text */
  bfs?: string;
}

/** BFS-Nummer als Text (WFS liefert eine Zahl), nur ganze positive Zahlen, sonst undefined. */
export const bfsVon = (v: unknown): string | undefined => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? String(v) : typeof v === 'string' && /^[1-9]\d*$/.test(v.trim()) ? v.trim() : undefined);

/** EGID als Text (WFS liefert eine Zahl), sonst undefined. */
export function egidVon(v: unknown): string | undefined {
  return typeof v === 'number' && Number.isInteger(v) && v > 0 ? String(v) : typeof v === 'string' && /^[1-9]\d*$/.test(v.trim()) ? v.trim() : undefined;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * What a land-cover feature is, from its type (`art`) and its Zurich detail (`artzh`). Green is what is natural or planted
 * and unsealed: garden, meadow, field, vineyard, hedge, bushes, forest; sealed areas, buildings and roads are none.
 */
export function bodenArtVon(art: string, artzh: string): BodenArt {
  const a = `${art} ${artzh}`.toLowerCase();
  // Die Arten aus der Ontologie (ivhba:MP_Boden_…, kontext.ttl; ivhba:MP_Gruen_Bodenarten, messung.ttl), in dieser Reihenfolge;
  // MP_Gruen_Ausschluss ist genau die Vereinigung der vier Listen vor «grün» (test/kontext/messparameter.test.mjs prüft das)
  const hat = (liste: readonly string[]) => liste.some((w) => a.includes(w));
  if (hat(MESSPARAMETER.MP_Boden_Unterirdisch)) return 'unterirdisch';
  if (hat(MESSPARAMETER.MP_Boden_Gebaeude)) return 'gebaeude';
  if (hat(MESSPARAMETER.MP_Boden_Strasse)) return 'strasse';
  if (hat(MESSPARAMETER.MP_Boden_Befestigt)) return 'befestigt';
  if (hat(MESSPARAMETER.MP_Gruen_Bodenarten)) return 'gruen';
  return 'andere';
}

interface WfsFeature {
  geometry?: { type?: string; coordinates?: unknown };
  properties?: Record<string, unknown>;
}

function polygoneVon(geometry: WfsFeature['geometry']): Pt[][][] {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  return (polys as number[][][][])
    .map((poly) => poly.map((ring) => ring.map((c): Pt => [c[0], c[1]])))
    .filter((poly) => poly.length > 0 && poly[0].length >= 3);
}

/** The land-cover areas of a WFS GeoJSON answer. */
export function parseBodenbedeckung(features: readonly WfsFeature[]): BodenFlaeche[] {
  const out: BodenFlaeche[] = [];
  for (const f of features) {
    const p = f.properties ?? {};
    const polygone = polygoneVon(f.geometry);
    if (polygone.length === 0) continue;
    const egid = egidVon(p.gwr_egid), datenstand = datumIso(p.bearbeitungsdatum), bfs = bfsVon(p.bfsnr);
    out.push({ art: bodenArtVon(text(p.art), text(p.artzh)), bezeichnung: text(p.artzh) || text(p.art), polygone, ...(egid ? { egid } : {}), ...(datenstand ? { datenstand } : {}), ...(bfs ? { bfs } : {}) });
  }
  return out;
}

// ── Geometry ───────────────────────────────────────────────────────────────

function imRing(p: Pt, ring: readonly Pt[]): boolean {
  let innen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
}

function imPolygon(p: Pt, ringe: readonly Pt[][]): boolean {
  return imRing(p, ringe[0]) && !ringe.slice(1).some((loch) => imRing(p, loch));
}

function segmenteSchneiden(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const orient = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
}

/** Shortest distance between two closed outlines (0 where they touch, cross or one lies in the other). */
export function abstandZwischenUmrissen(a: readonly Pt[], b: readonly Pt[]): number {
  if (a.length < 3 || b.length < 3) return Infinity;
  if (a.some((p) => imRing(p, b)) || b.some((p) => imRing(p, a))) return 0;
  const ka = ringToSegments([...a]);
  const kb = ringToSegments([...b]);
  let best = Infinity;
  for (const [p, q] of ka) {
    for (const [r, s] of kb) {
      if (segmenteSchneiden(p, q, r, s)) return 0;
      best = Math.min(best, pointSegmentDistance(p, r, s), pointSegmentDistance(q, r, s), pointSegmentDistance(r, p, q), pointSegmentDistance(s, p, q));
    }
  }
  return best;
}

function flaeche(ring: readonly Pt[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return Math.abs(a) / 2;
}

/** The share of the area of `a` that lies in `b` (sampled), 0…1. */
function anteilIn(a: readonly Pt[], b: readonly Pt[]): number {
  const xs = a.map((p) => p[0]);
  const ys = a.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const schritt = Math.max(0.25, Math.sqrt(Math.max(flaeche(a), 1)) / 12);
  let innen = 0;
  let drin = 0;
  for (let y = y0 + schritt / 2; y < y1; y += schritt) {
    for (let x = x0 + schritt / 2; x < x1; x += schritt) {
      if (!imRing([x, y], a)) continue;
      innen++;
      if (imRing([x, y], b)) drin++;
    }
  }
  return innen === 0 ? 0 : drin / innen;
}

export interface Nachbargebaeude {
  bezeichnung: string;
  /** Outer ring, LV95. */
  umriss: Pt[];
  /** Distance to the building examined, m. */
  abstand: number;
  /** EGID des Gebäudes der Vermessung, wenn vorhanden. */
  egid?: string;
  datenstand?: string;
  /** BFS-Nummer der Gemeinde */
  bfs?: string;
  /** EGAID der Gebäudeadresse, nur bei genau einer (live.ts, verweise.ts) */
  adresse?: string;
}

/**
 * The neighbouring buildings of the survey with their distance to the outline `eigener`: buildings above ground only,
 * and not the one the model stands for (a survey building that mostly lies within the outline, or that holds it,
 * is the same building).
 */
export function nachbargebaeude(flaechen: readonly BodenFlaeche[], eigener: readonly Pt[], suchradiusM = SUCHRAND_M): Nachbargebaeude[] {
  const out: Nachbargebaeude[] = [];
  for (const f of flaechen) {
    if (f.art !== 'gebaeude') continue;
    for (const polygon of f.polygone) {
      const umriss = polygon[0];
      const eigenerAnteil = Math.max(anteilIn(umriss, [...eigener]), anteilIn([...eigener], umriss));
      if (eigenerAnteil > MESSPARAMETER.MP_AVGebaeude_EigenerAnteil) continue; // dasselbe Gebäude (Messparameter der Ontologie)
      const abstand = abstandZwischenUmrissen(eigener, umriss);
      if (abstand <= suchradiusM) out.push({ bezeichnung: f.bezeichnung, umriss, abstand, ...(f.egid ? { egid: f.egid } : {}), ...(f.datenstand ? { datenstand: f.datenstand } : {}), ...(f.bfs ? { bfs: f.bfs } : {}) });
    }
  }
  return out.sort((p, q) => p.abstand - q.abstand);
}

export interface Flaechenanteil {
  /** Share of the parcel covered by the land cover asked for and not built on by the building examined, 0…1. */
  anteil: number;
  /** Area of it, m². */
  flaecheM2: number;
  parzellenFlaecheM2: number;
}

/**
 * The share of a parcel covered by land cover of the kind `art` and not by one of the footprints `ueberbautRoh`
 * (sampled, about ±1.5 % of the area). `null` for a parcel without area.
 */
function anteilDerParzelle(
  parzelle: readonly Pt[],
  flaechen: readonly BodenFlaeche[],
  art: BodenArt,
  ueberbautRoh: readonly Pt[] | ReadonlyArray<readonly Pt[]> = [],
): Flaechenanteil | null {
  const gesucht = flaechen.filter((f) => f.art === art);
  // One outline, or the outlines of several buildings.
  const ueberbaut: ReadonlyArray<readonly Pt[]> =
    ueberbautRoh.length > 0 && Array.isArray(ueberbautRoh[0][0]) ? (ueberbautRoh as ReadonlyArray<readonly Pt[]>) : [ueberbautRoh as readonly Pt[]];
  const xs = parzelle.map((p) => p[0]);
  const ys = parzelle.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const flaecheM2 = flaeche(parzelle);
  const schritt = Math.min(1.5, Math.max(0.25, Math.sqrt(Math.max(flaecheM2, 1)) / 60));
  let total = 0;
  let treffer = 0;
  for (let y = y0 + schritt / 2; y < y1; y += schritt) {
    for (let x = x0 + schritt / 2; x < x1; x += schritt) {
      const p: Pt = [x, y];
      if (!imRing(p, parzelle)) continue;
      total++;
      if (ueberbaut.some((u) => u.length >= 3 && imRing(p, u))) continue;
      if (gesucht.some((f) => f.polygone.some((poly) => imPolygon(p, poly)))) treffer++;
    }
  }
  if (total === 0) return null;
  return { anteil: treffer / total, flaecheM2: (treffer / total) * flaecheM2, parzellenFlaecheM2: flaecheM2 };
}

/**
 * The part of a parcel the survey records as road, path or the like (`strasse`). Anrechenbare Grundstücksfläche (IVHB 8.1,
 * § 259 PBG): the areas of the Grund-, Grob- and Feinerschliessung do not count, Hauszufahrten do. The survey does not tell
 * the two apart, so this is the upper bound of what could drop out, a note for the reader and no deduction.
 */
export function strassenanteilDerParzelle(parzelle: readonly Pt[], flaechen: readonly BodenFlaeche[]): Flaechenanteil | null {
  return anteilDerParzelle(parzelle, flaechen, 'strasse');
}

// ── WFS ────────────────────────────────────────────────────────────────────

export interface BodenbedeckungOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  noCache?: boolean;
}

const cache = new Map<string, Promise<BodenFlaeche[] | null>>();

async function query(punkte: readonly Pt[], options: BodenbedeckungOptions): Promise<BodenFlaeche[] | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const xs = punkte.map((p) => p[0]);
  const ys = punkte.map((p) => p[1]);
  const params = new URLSearchParams({
    SERVICE: 'WFS',
    VERSION: '2.0.0',
    REQUEST: 'GetFeature',
    TYPENAMES: BODENBEDECKUNG_LAYER,
    OUTPUTFORMAT: 'geojson',
    SRSNAME: 'urn:ogc:def:crs:EPSG::2056',
    BBOX: `${Math.min(...xs) - SUCHRAND_M},${Math.min(...ys) - SUCHRAND_M},${Math.max(...xs) + SUCHRAND_M},${Math.max(...ys) + SUCHRAND_M},urn:ogc:def:crs:EPSG::2056`,
  });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort);
  try {
    const resp = await fetchImpl(`${BODENBEDECKUNG_WFS_URL}?${params}`, { signal: controller.signal });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { features?: WfsFeature[] };
    return Array.isArray(data.features) ? parseBodenbedeckung(data.features) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

/** The land cover around the points (LV95, e.g. the parcel ring); `[]` where there is none, `null` when the service fails. */
export function fetchBodenbedeckung(punkte: readonly Pt[], options: BodenbedeckungOptions = {}): Promise<BodenFlaeche[] | null> {
  if (punkte.length < 2) return Promise.resolve(null);
  const key = punkte.map((p) => `${p[0].toFixed(0)},${p[1].toFixed(0)}`).join(';');
  if (!options.noCache) {
    const hit = cache.get(key);
    if (hit) return hit;
  }
  const promise = query(punkte, options).then((r) => {
    if (r === null) cache.delete(key); // never keep a failure
    return r;
  });
  if (!options.noCache) cache.set(key, promise);
  return promise;
}

export function clearBodenbedeckungCache(): void {
  cache.clear();
}

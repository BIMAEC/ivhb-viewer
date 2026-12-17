/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.K1 (D17): aus apps/viewer/src/lib/geo/nutzungsplanung.ts in den Kern verschoben, unverändert.
 * Zones of a parcel from the cantonal land-use plan (GIS-ZH, ÖREB theme
 * «Grundnutzung», WFS `ogd-0156`): in which zone(s) the parcel lies, with what
 * share of its area, and the limits the zone carries as attributes (Vollgeschosse,
 * Ausnützungsziffer, Fassadenhöhe traufseitig) where the municipality has
 * entered them.
 *
 * Variants A/B/C take the zone from here: it tells the prompt which zone the
 * parcel is in, including the shares on a parcel that spans several zones. The
 * attributes are incomplete (no Grenzabstand, and not every municipality fills
 * every field), so they only add to the limits of the prompt where entered.
 *
 * Variant D takes zone, share and Grundbuchfläche from the ÖREB extract
 * (`oereb.ts`); this WFS result is then only the cross-check, and a difference
 * becomes a hint, never an abort.
 *
 * Only the Canton of Zurich is covered. Outside it the service returns nothing
 * and the result is `null`. The shares are computed by sampling the parcel on a
 * grid (about ±1.5 % of the area); geometry never enters the RDF graph.
 */

import type { Pt } from './geometrie2d.ts';

export const NUTZUNGSPLAN_WFS_URL = 'https://maps.zh.ch/wfs/OGDZHWFS';
export const NUTZUNGSPLAN_LAYER = 'ms:ogd-0156_arv_basis_np_gn_zonenflaeche_f';
export const NUTZUNGSPLAN_SOURCE_LABEL = 'Nutzungsplanung Grundnutzung (GIS-ZH, WFS)';

export interface ZoneLimits {
  /** Vollgeschosse (maximum). */
  vollgeschosse?: number;
  /** Ausnützungsziffer as a ratio (0.40 for 40 %). */
  ausnuetzungsziffer?: number;
  /** Fassadenhöhe traufseitig in metres. */
  fassadenHoeheTraufseitig?: number;
  /** Höchstzahl der Dachgeschosse (`dachgeschosse_max`). */
  dachgeschosse?: number;
  /** Höchstzahl der Attikageschosse (`attikageschosse`). */
  attikageschosse?: number;
  /** Anrechenbare Untergeschosse (`untergeschosse_max`), in Normalgeschossflächen; may be a fraction (0.5). */
  untergeschosse?: number;
}

export interface ZoneInfo {
  /** Municipal zone code, e.g. `W40`. */
  code: string;
  /** Municipal zone name, e.g. `Wohnzone W 40`. */
  bezeichnung: string;
  /** Cantonal category code, e.g. `W2`. */
  kategorie?: string;
  gemeinde?: string;
  /** BFS number of the municipality (`typ_bfsnr`). */
  bfs?: number;
  limits: ZoneLimits;
  /** Link to the legal document (BZO). */
  dokument?: string;
}

export interface ParcelZone extends ZoneInfo {
  /** Share of the parcel area in this zone, 0…1. */
  anteil: number;
  flaecheM2: number;
}

export interface ParcelZones {
  /** Zones the parcel touches, largest share first. */
  zonen: ParcelZone[];
  /** Area of the parcel from its geometry, m². */
  parzellenFlaecheM2: number;
}

/** A zone polygon as the WFS delivers it: GeoJSON rings, outer first. */
export interface ZoneFeature {
  info: ZoneInfo;
  polygons: Pt[][][];
}

export function ringArea(ring: readonly Pt[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(a) / 2;
}

function inRing(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(p: Pt, polygon: readonly Pt[][]): boolean {
  return inRing(p, polygon[0]) && !polygon.slice(1).some((hole) => inRing(p, hole));
}

/** Shares of the parcel per zone, by sampling the parcel on a grid. */
export function computeZoneShares(parcelRing: readonly Pt[], zones: readonly ZoneFeature[]): ParcelZones {
  const area = ringArea(parcelRing);
  const xs = parcelRing.map((p) => p[0]);
  const ys = parcelRing.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const step = Math.min(1.5, Math.max(0.25, Math.sqrt(Math.max(area, 1)) / 60));

  const counts = new Map<number, number>();
  let total = 0;
  for (let y = minY + step / 2; y < maxY; y += step) {
    for (let x = minX + step / 2; x < maxX; x += step) {
      const pt: Pt = [x, y];
      if (!inRing(pt, parcelRing)) continue;
      total++;
      const k = zones.findIndex((z) => z.polygons.some((poly) => inPolygon(pt, poly)));
      if (k >= 0) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  if (total === 0) return { zonen: [], parzellenFlaecheM2: area };

  // The same zone code can occur as several polygons: merge them.
  const merged = new Map<string, ParcelZone>();
  for (const [k, n] of counts) {
    const info = zones[k].info;
    const key = `${info.code}|${info.bezeichnung}`;
    const part = n / total;
    const known = merged.get(key);
    if (known) {
      known.anteil += part;
      known.flaecheM2 += part * area;
    } else {
      merged.set(key, { ...info, anteil: part, flaecheM2: part * area });
    }
  }
  return { zonen: [...merged.values()].sort((a, b) => b.anteil - a.anteil), parzellenFlaecheM2: area };
}

// ── WFS ────────────────────────────────────────────────────────────────────

interface WfsFeature {
  geometry?: { type?: string; coordinates?: unknown };
  properties?: Record<string, unknown>;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
/** A count of storeys (whole number, also delivered as a numeric string); anything else is no value. */
const count = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : undefined;
};

function toPolygons(geometry: WfsFeature['geometry']): Pt[][][] {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  return (polys as unknown[][])
    .map((poly) => poly.map((ring) => (ring as number[][]).map((c): Pt => [c[0], c[1]])))
    .filter((poly) => poly.length > 0 && poly[0].length >= 3);
}

/** Zones from a WFS GeoJSON answer; only legally effective ones (`inKraft`). */
export function parseZoneFeatures(features: readonly WfsFeature[]): ZoneFeature[] {
  const out: ZoneFeature[] = [];
  for (const f of features) {
    const p = f.properties ?? {};
    if (text(p.rechtsstatus) !== '' && text(p.rechtsstatus) !== 'inKraft') continue;
    const polygons = toPolygons(f.geometry);
    if (polygons.length === 0) continue;
    const az = num(p.ausnuetzungsziffer_max);
    out.push({
      polygons,
      info: {
        code: text(p.typ_gde_abkuerzung),
        bezeichnung: text(p.typ_gde_bezeichnung) || text(p.typ_gde_beschreibung),
        kategorie: text(p.typ_zh_abkuerzung) || undefined,
        gemeinde: text(p.typ_gemeindename) || undefined,
        bfs: num(p.typ_bfsnr),
        dokument: text(p.dokument) || undefined,
        limits: {
          vollgeschosse: num(p.vollgeschosse_max),
          ausnuetzungsziffer: az !== undefined ? az / 100 : undefined,
          fassadenHoeheTraufseitig: num(p.fassadenhoehe_traufseitig),
          dachgeschosse: count(p.dachgeschosse_max),
          attikageschosse: count(p.attikageschosse),
          // May be a fraction (1/2 = 0.5): Vielfaches der Normalgeschossfläche.
          untergeschosse: ((v) => (v !== undefined && v >= 0 ? v : undefined))(num(p.untergeschosse_max)),
        },
      },
    });
  }
  return out;
}

const cache = new Map<string, Promise<ParcelZones | null>>();

function ringKey(ring: readonly Pt[]): string {
  return ring.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(';');
}

export interface ZoneQueryOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  noCache?: boolean;
}

async function query(ring: readonly Pt[], options: ZoneQueryOptions): Promise<ParcelZones | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const params = new URLSearchParams({
    SERVICE: 'WFS',
    VERSION: '2.0.0',
    REQUEST: 'GetFeature',
    TYPENAMES: NUTZUNGSPLAN_LAYER,
    OUTPUTFORMAT: 'geojson',
    SRSNAME: 'urn:ogc:def:crs:EPSG::2056',
    BBOX: `${Math.min(...xs)},${Math.min(...ys)},${Math.max(...xs)},${Math.max(...ys)},urn:ogc:def:crs:EPSG::2056`,
  });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort);
  try {
    // API.1: kein Dienst (Netz, Zeitüberschreitung, HTTP-Status, keine features) wirft; null nur, wenn der Dienst keine Zone liefert
    const resp = await fetchImpl(`${NUTZUNGSPLAN_WFS_URL}?${params}`, { signal: controller.signal });
    if (!resp.ok) throw new Error(`maps.zh.ch: HTTP ${resp.status}`);
    const data = (await resp.json()) as { features?: WfsFeature[] };
    if (!Array.isArray(data.features)) throw new Error('maps.zh.ch: Antwort ohne features');
    const result = computeZoneShares(ring, parseZoneFeatures(data.features));
    return result.zonen.length > 0 ? result : null;
  } catch (e) {
    if (controller.signal.aborted && !options.signal?.aborted) throw new Error('maps.zh.ch: Zeitüberschreitung (15 s)');
    throw e;
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

/** Zones of the parcel `ring` (LV95); `null` outside the canton (no zone); API.1: throws when the service is unreachable. */
export function fetchZonesForRing(ring: readonly Pt[], options: ZoneQueryOptions = {}): Promise<ParcelZones | null> {
  if (ring.length < 3) return Promise.resolve(null);
  const key = ringKey(ring);
  if (!options.noCache) {
    const hit = cache.get(key);
    if (hit) return hit;
  }
  const promise = query(ring, options).then((r) => {
    if (r === null) cache.delete(key); // never keep a failure
    return r;
  }, (e) => { cache.delete(key); throw e; });
  if (!options.noCache) cache.set(key, promise);
  return promise;
}

export function clearZoneCache(): void {
  cache.clear();
}

/**
 * Zones that are no Bauzone: their share of the parcel is not anrechenbare Grundstücksfläche (aGSF, IVHB 10.1 /
 * § 255 PBG: only land in the Bauzone counts). Recognised by the municipal name; an unknown zone counts as Bauzone,
 * so the parcel area is only reduced where the plan says clearly that part of it is not buildable.
 */
const KEINE_BAUZONE = /freihalte|landwirtschaft|erholung|reserve|wald|gew(ä|ae)sser|(ü|ue)briges\s+gemeindegebiet|kantonale\s+freihalte|naturschutz/i;

export function istBauzone(zone: Pick<ZoneInfo, 'code' | 'bezeichnung' | 'kategorie'>): boolean {
  return !KEINE_BAUZONE.test(`${zone.bezeichnung} ${zone.kategorie ?? ''}`);
}

/** The share of the parcel that lies in a Bauzone, 0…1 (1 where the plan names no zone). */
export function bauzonenAnteil(zones: ParcelZones | null | undefined): number {
  if (!zones || zones.zonen.length === 0) return 1;
  const gesamt = zones.zonen.reduce((s, z) => s + z.anteil, 0);
  if (gesamt <= 0) return 1;
  const bau = zones.zonen.filter(istBauzone).reduce((s, z) => s + z.anteil, 0);
  return Math.min(1, bau / gesamt);
}

/** The zone that decides: the one with the largest share of the parcel. */
export function mainZone(zones: ParcelZones | null | undefined): ParcelZone | undefined {
  return zones?.zonen[0];
}

function normalise(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9äöü]/g, '');
}

/**
 * Whether the zone named by the bot (free text, e.g. «Wohnzone 2.5 (W 2.5) (100 %)»)
 * is the zone of the land-use plan: the plan's code or name appears in it.
 */
export function zoneMatchesText(zone: Pick<ZoneInfo, 'code' | 'bezeichnung'>, botZoneText: string): boolean {
  const text = normalise(botZoneText);
  if (text === '') return true; // nothing to compare
  const code = normalise(zone.code);
  const name = normalise(zone.bezeichnung);
  return (code !== '' && text.includes(code)) || (name !== '' && text.includes(name));
}

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A parcel from its EGRID (eidgenössischer Grundstücksidentifikator, «CH» + 12 digits) instead of an address:
 * number, canton and outline come from the cadastral web map of the cantons (geo.admin.ch `find`, the same
 * service the cadastral lookup uses). The outline gives a point on the parcel for the prompt and the zones of
 * the land-use plan, so a model without a usable georeference can still be checked against the right parcel.
 */

import type { Pt } from './grenzabstand-geometry';

const FIND_URL = 'https://api3.geo.admin.ch/rest/services/ech/MapServer/find';
const CADASTRAL_LAYER = 'ch.kantone.cadastralwebmap-farbe';

/** The EGRID in a text field («CH771077879906», also with spaces, dots or dashes between the digits), or `null`. */
export function parseEgrid(text: string): string | null {
  const m = text.trim().toUpperCase().replace(/[\s.\-]/g, '').match(/^CH(\d{12})$/);
  return m ? `CH${m[1]}` : null;
}

export interface EgridParcel {
  egrid: string;
  /** Parcel number without canton, e.g. «2575». */
  nummer?: string;
  kanton?: string;
  /** Outer ring in LV95. */
  ring: Pt[];
  /** A point inside the parcel's extent (area centroid of the ring), LV95. */
  punkt: { e: number; n: number };
}

interface FindResult {
  properties?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
  geometry?: { type?: unknown; coordinates?: unknown };
}

function ringArea(ring: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

function centroid(ring: readonly Pt[]): { e: number; n: number } {
  const a = ringArea(ring);
  if (Math.abs(a) < 1e-9) {
    const e = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const n = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    return { e, n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    const f = x0 * y1 - x1 * y0;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  return { e: cx / (6 * a), n: cy / (6 * a) };
}

/** The outer ring of a Polygon, or of the largest polygon of a MultiPolygon. */
function outerRing(geometry: FindResult['geometry']): Pt[] | null {
  if (!geometry || !Array.isArray(geometry.coordinates)) return null;
  const toRing = (r: unknown): Pt[] | null =>
    Array.isArray(r) && r.length >= 3 && r.every((p) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number')
      ? (r as number[][]).map((p) => [p[0], p[1]] as Pt)
      : null;
  if (geometry.type === 'Polygon') return toRing((geometry.coordinates as unknown[])[0]);
  if (geometry.type === 'MultiPolygon') {
    const rings = (geometry.coordinates as unknown[][]).map((poly) => toRing(poly[0])).filter((r): r is Pt[] => r !== null);
    return rings.sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a)))[0] ?? null;
  }
  return null;
}

/** The parcel of a `find` result for this EGRID, or `null` when the result names another or has no outline. */
export function parcelFromFindResults(egrid: string, results: readonly FindResult[]): EgridParcel | null {
  for (const r of results) {
    const p = r.properties ?? r.attributes ?? {};
    if (typeof p.egris_egrid !== 'string' || p.egris_egrid.toUpperCase() !== egrid) continue;
    const ring = outerRing(r.geometry);
    if (!ring) continue;
    return {
      egrid,
      nummer: typeof p.number === 'string' ? p.number : undefined,
      kanton: typeof p.ak === 'string' ? p.ak : undefined,
      ring,
      punkt: centroid(ring),
    };
  }
  return null;
}

/** Looks up a parcel by EGRID. Throws German, user-facing messages. */
export async function fetchParcelByEgrid(
  egrid: string,
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<EgridParcel> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const params = new URLSearchParams({
    layer: CADASTRAL_LAYER,
    searchText: egrid,
    searchField: 'egris_egrid',
    returnGeometry: 'true',
    geometryFormat: 'geojson',
    sr: '2056',
  });
  const controller = new AbortController();
  // The `find` call is slower than the point lookups (seconds, not milliseconds).
  const timeoutId = setTimeout(() => controller.abort(), 25000);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort);
  try {
    const resp = await fetchImpl(`${FIND_URL}?${params}`, { signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as { results?: unknown };
    const found = parcelFromFindResults(egrid, Array.isArray(data.results) ? (data.results as FindResult[]) : []);
    if (!found) throw new Error('keine Parzelle mit dieser EGRID im Kataster');
    return found;
  } catch (err) {
    throw new Error(`EGRID ${egrid} konnte nicht aufgelöst werden: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

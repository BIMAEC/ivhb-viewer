/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Reverse-geocodes the model's georeferenced anchor point (LV95) to a
 * street address, so the Atlas call in `BaurechtCheckDialog.tsx` no longer
 * needs the address typed in by hand.
 *
 * Source: the federal building register (GWR,
 * `ch.bfs.gebaeude_wohnungs_register`) through the same CORS-enabled
 * geo.admin.ch `identify` endpoint the cadastral lookup uses — an envelope
 * query around the point returns every addressed building entry nearby with
 * its street/house number, postcode, locality, parcel EGRID and coordinates.
 *
 * Picking the right entry is the only judgement call: the anchor is usually
 * the model's own origin, so the building on the target parcel nearest to it
 * wins. Entries without an address, demolished/not-realised buildings and
 * "Unterirdisches Gebäude" garage entries (which carry their own
 * house number) are skipped.
 */

const IDENTIFY_URL = 'https://api3.geo.admin.ch/rest/services/ech/MapServer/identify';
const GWR_LAYER = 'ch.bfs.gebaeude_wohnungs_register';

/** First search radius (m) around the anchor; widened once when empty. */
export const ADDRESS_SEARCH_RADIUS_M = 25;
const ADDRESS_SEARCH_RADIUS_WIDE_M = 60;

/** GWR `gstat` codes that are not (or no longer) a standing building. */
const EXCLUDED_STATUS = new Set([1007, 1008]);

export interface GwrFeature {
  properties?: Record<string, unknown>;
}

export interface AnchorAddress {
  /** `Strasse Nr, PLZ Ort` — ready for the Atlas request. */
  address: string;
  egid?: string;
  /** EGRID of the parcel the chosen building stands on. */
  egrid?: string;
  /** Political municipality (GWR `ggdename`); differs from the Postort of the address for Ortsteile like Ebmatingen (Maur). */
  gemeinde?: string;
  /** Distance from the anchor to the chosen building (m). */
  distanceM: number;
  /** Other candidate addresses nearby (same parcel first), for the UI. */
  alternatives: string[];
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function addressOf(p: Record<string, unknown>): string | null {
  // `strname_deinr` is "Im Boden 3"; fall back to street + number columns.
  const street = str(p.strname_deinr) || [str(p.strname), str(p.deinr)].filter(Boolean).join(' ');
  if (street === '') return null;
  const plz = str(p.dplz4) || str(p.plz_plz6).split('/')[0];
  const ort = str(p.dplzname) || str(p.ggdename);
  const place = [plz, ort].filter(Boolean).join(' ');
  return place === '' ? street : `${street}, ${place}`;
}

/** Pure choice of the address for an anchor point — no network. */
export function pickAnchorAddress(
  features: readonly GwrFeature[],
  point: { e: number; n: number },
  options: { targetEgrid?: string } = {},
): AnchorAddress | null {
  interface Candidate {
    address: string;
    egid?: string;
    egrid?: string;
    gemeinde?: string;
    distanceM: number;
    onTarget: boolean;
  }
  const byAddress = new Map<string, Candidate>();
  for (const f of features) {
    const p = f.properties;
    if (!p) continue;
    const status = num(p.gstat);
    if (status !== null && EXCLUDED_STATUS.has(status)) continue;
    if (/unterirdisch/i.test(str(p.gbez))) continue;
    const address = addressOf(p);
    if (!address) continue;
    const e = num(p.gkode) ?? num(p.dkode);
    const n = num(p.gkodn) ?? num(p.dkodn);
    const distanceM = e !== null && n !== null ? Math.hypot(e - point.e, n - point.n) : Number.POSITIVE_INFINITY;
    const egrid = str(p.egrid) || undefined;
    const candidate: Candidate = {
      address,
      egid: str(p.egid) || undefined,
      egrid,
      gemeinde: str(p.ggdename) || undefined,
      distanceM,
      onTarget: options.targetEgrid !== undefined && egrid === options.targetEgrid,
    };
    const known = byAddress.get(address);
    if (!known || candidate.distanceM < known.distanceM) byAddress.set(address, candidate);
  }
  const sorted = [...byAddress.values()].sort(
    (a, b) => Number(b.onTarget) - Number(a.onTarget) || a.distanceM - b.distanceM,
  );
  const best = sorted[0];
  if (!best) return null;
  return {
    address: best.address,
    egid: best.egid,
    egrid: best.egrid,
    gemeinde: best.gemeinde,
    distanceM: best.distanceM,
    alternatives: sorted.slice(1, 5).map((c) => c.address),
  };
}

async function identifyBuildings(
  point: { e: number; n: number },
  radiusM: number,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<GwrFeature[]> {
  const params = new URLSearchParams({
    geometryType: 'esriGeometryEnvelope',
    geometry: [point.e - radiusM, point.n - radiusM, point.e + radiusM, point.n + radiusM].join(','),
    tolerance: '0',
    layers: `all:${GWR_LAYER}`,
    geometryFormat: 'geojson',
    sr: '2056',
  });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const resp = await fetchImpl(`${IDENTIFY_URL}?${params}`, { signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as { results?: unknown };
    return Array.isArray(data.results) ? (data.results as GwrFeature[]) : [];
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Looks up the address of the building nearest to an LV95 point.
 * Throws German, user-facing messages (same convention as
 * `fetchParcelGeoJsonText`).
 */
export async function fetchAddressNearPoint(
  point: { e: number; n: number },
  options: { targetEgrid?: string; signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<AnchorAddress> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let found: AnchorAddress | null = null;
  for (const radius of [ADDRESS_SEARCH_RADIUS_M, ADDRESS_SEARCH_RADIUS_WIDE_M]) {
    let features: GwrFeature[];
    try {
      features = await identifyBuildings(point, radius, fetchImpl, options.signal);
    } catch (err) {
      throw new Error(`geo.admin.ch nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`);
    }
    found = pickAnchorAddress(features, point, { targetEgrid: options.targetEgrid });
    if (found) break;
  }
  if (!found) {
    throw new Error(
      'Im Umkreis des Modells wurde keine Gebäudeadresse im GWR gefunden — bitte die Adresse von Hand eingeben.',
    );
  }
  return found;
}

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The political municipality at an LV95 point (swissBOUNDARIES3D through the same CORS-enabled geo.admin.ch
 * `identify` endpoint the cadastral and address lookups use). Needed when the model has no address: the
 * parcel number alone is ambiguous across municipalities, the municipality makes it unique (together with the
 * EGRID and the coordinates the prompt names).
 */

const IDENTIFY_URL = 'https://api3.geo.admin.ch/rest/services/ech/MapServer/identify';
const GEMEINDE_LAYER = 'ch.swisstopo.swissboundaries3d-gemeinde-flaeche.fill';

export interface GemeindeAt {
  /** e.g. «Buchs (ZH)». */
  name: string;
  /** BFS number. */
  bfs?: number;
  kanton?: string;
}

interface IdentifyResult {
  attributes?: Record<string, unknown>;
}

/** The current municipality among the results (the layer also carries historic ones), or `null`. */
export function pickGemeinde(results: readonly IdentifyResult[]): GemeindeAt | null {
  const kandidaten = results
    .map((r) => r.attributes ?? {})
    .filter((a) => typeof a.gemname === 'string' && a.gemname.trim() !== '');
  if (kandidaten.length === 0) return null;
  const aktuell = kandidaten.filter((a) => a.is_current_jahr === true);
  const pool = aktuell.length > 0 ? aktuell : kandidaten;
  // Without a current flag the newest year wins.
  const best = [...pool].sort((a, b) => Number(b.jahr ?? 0) - Number(a.jahr ?? 0))[0];
  return {
    name: String(best.gemname).trim(),
    bfs: typeof best.gde_nr === 'number' ? best.gde_nr : undefined,
    kanton: typeof best.kanton === 'string' ? best.kanton : undefined,
  };
}

/** Looks up the municipality at a point. Throws German, user-facing messages. */
export async function fetchGemeindeAt(
  point: { e: number; n: number },
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<GemeindeAt> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const params = new URLSearchParams({
    geometryType: 'esriGeometryPoint',
    geometry: `${point.e},${point.n}`,
    tolerance: '0',
    layers: `all:${GEMEINDE_LAYER}`,
    sr: '2056',
    returnGeometry: 'false',
  });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort);
  try {
    const resp = await fetchImpl(`${IDENTIFY_URL}?${params}`, { signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as { results?: unknown };
    const found = pickGemeinde(Array.isArray(data.results) ? (data.results as IdentifyResult[]) : []);
    if (!found) throw new Error('keine Gemeinde an diesem Punkt');
    return found;
  } catch (err) {
    throw new Error(`Gemeinde konnte nicht ermittelt werden: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

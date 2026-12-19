/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Client for the Atlas / Squaretech IVHB API: address in, Soll-Graph out.
 *
 * What the API returns (verified against the live staging endpoint):
 *
 *   200  application/ld+json — the same document the "Direkt als JSON-LD"
 *        prompt asks the Atlas chat for: `@graph` with the SHACL shapes
 *        (`ivhb:VollgeschosszahlShape`, `…AusnuetzungszifferShape`,
 *        `…HauptwohnseiteShape`, `…AndereGebaeudeseiteShape`; a shape is simply
 *        absent when the zone has no such limit) plus an `ivhb:Eingabedaten`
 *        node (`adresse`, `grundstuecksflaeche`, `untergeschossAngerechnet`).
 *        Takes ~40 s. Diagnostics in `X-Prompt-Version` / `X-Request-Id`.
 *   404  `{"detail":"Address could not be resolved"}`
 *   401  `{"detail":"Missing X-API-Key header"}` (or invalid key)
 *   400/422  body not parseable / `address` missing
 *
 * With a `prompt` (and optionally an `egrid` instead of an address) the API answers that question itself,
 * as `text/plain`: the answer of the Baurecht bot to the prompt the app built — the same text a user would
 * paste from the Atlas chat. It is handed on as it is (`modus: 'prompt'`) for the existing paste path
 * (`parseShapesAutoDetect` / the classic JSON-LD parser), which knows every format the prompts ask for.
 *
 * The browser cannot call the upstream directly (no CORS, preflight rejects
 * `X-API-Key`), so the call goes through the same-origin relay
 * `/api/atlas-ivhb` (`server/sources/atlas-ivhb-relay.ts`).
 *
 * Because the document has the same shape as a pasted bot answer, it feeds
 * the existing Soll-Graph path unchanged (`parseShapesAutoDetect` →
 * `runBaurechtCheck(..., customShapes)`); this module only fetches and
 * sanity-checks it.
 */

export const ATLAS_IVHB_RELAY_PATH = '/api/atlas-ivhb';
/** SF.1: the key is no longer stored in the browser. This is the name of the old entry, which is only ever deleted. */
const ALTER_API_KEY_SPEICHER = 'ifc-lite.atlasIvhbApiKey';
/** Client-side ceiling; the relay's own upstream timeout is slightly lower. */
const DEFAULT_TIMEOUT_MS = 125_000;

export type AtlasIvhbErrorKind =
  | 'not-found'
  | 'unauthorized'
  | 'bad-request'
  | 'timeout'
  | 'cancelled'
  | 'network'
  | 'upstream'
  | 'invalid-response';

export class AtlasIvhbError extends Error {
  /** HTTP 429: wait this long before the next try (header Retry-After of the relay); undefined without the header. */
  readonly retryAfterMs?: number;
  /** Number of tries behind this error (TS.V11b: retried on 429), when more than one. */
  readonly versuche?: number;
  constructor(
    readonly kind: AtlasIvhbErrorKind,
    message: string,
    readonly status?: number,
    extra: { retryAfterMs?: number; versuche?: number } = {},
  ) {
    super(message);
    this.name = 'AtlasIvhbError';
    this.retryAfterMs = extra.retryAfterMs;
    this.versuche = extra.versuche;
  }
}

/** Header Retry-After (seconds or HTTP date) in ms; undefined if missing or unreadable. */
export function retryAfterMs(header: string | null | undefined, jetzt = Date.now()): number | undefined {
  const h = header?.trim();
  if (!h) return undefined;
  if (/^\d+$/.test(h)) return Number(h) * 1000;
  const t = Date.parse(h);
  return Number.isNaN(t) ? undefined : Math.max(0, t - jetzt);
}

export interface AtlasSollGraph {
  /** The address as sent (empty where only an EGRID was sent). */
  readonly address: string;
  /** `sollgraph`: the API's fixed Soll-Graph; `prompt`: the answer to the prompt sent along. */
  readonly modus: 'sollgraph' | 'prompt';
  /**
   * `sollgraph`: pretty-printed JSON-LD, ready for the Soll-Graph field.
   * `prompt`: the answer text as the bot gave it (a surrounding code fence removed).
   */
  readonly jsonLd: string;
  /** ATL.13: die Dokumente, die Atlas für die Antwort benutzt hat (nur im Chat-Weg) */
  readonly quellen?: ReadonlyArray<import('./chatApi').Quelle>;
  readonly promptVersion?: string;
  readonly requestId?: string;
  readonly durationMs: number;
}

export interface FetchAtlasSollGraphOptions {
  readonly apiKey?: string;
  /** The parcel by its EGRID (`CH` and twelve digits): exact, needs no address. */
  readonly egrid?: string;
  /** The question to the bot, e.g. `buildTriplesPrompt(…)`: the API then answers it instead of returning its fixed Soll-Graph. */
  readonly prompt?: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
  readonly relayPath?: string;
}

function detailOf(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const o = body as { detail?: unknown; error?: unknown };
  const d = o.detail ?? o.error;
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) {
    return d
      .map((e) => (e && typeof e === 'object' && 'msg' in e ? String((e as { msg: unknown }).msg) : null))
      .filter((m): m is string => m !== null)
      .join('; ') || null;
  }
  return null;
}

/** The answer text without a code fence that wraps all of it (chat answers often come as ```json … ```). */
export function ohneCodeZaun(text: string): string {
  const t = text.trim();
  if (t.length < 6 || !t.startsWith('```') || !t.endsWith('```')) return t;
  const innen = t.slice(3, -3);
  // The line after the opening fence is the language tag («json»), if there is one.
  const umbruch = innen.indexOf('\n');
  const sprache = umbruch >= 0 ? innen.slice(0, umbruch).trim() : '';
  return (umbruch >= 0 && /^[A-Za-z0-9_-]*$/.test(sprache) ? innen.slice(umbruch + 1) : innen).trim();
}

export async function fetchAtlasSollGraph(
  address: string,
  options: FetchAtlasSollGraphOptions = {},
): Promise<AtlasSollGraph> {
  const trimmed = address.trim();
  const egrid = options.egrid?.trim().toUpperCase() || undefined;
  const prompt = options.prompt?.trim() || undefined;
  if (egrid !== undefined && !/^CH\d{12}$/.test(egrid)) {
    throw new AtlasIvhbError('bad-request', 'Die EGRID ist ungültig (erwartet: CH und zwölf Ziffern).');
  }
  if (trimmed.length < 3 && !egrid) throw new AtlasIvhbError('bad-request', 'Bitte eine Adresse eingeben (z. B. «Im Boden 3, 8353 Elgg»).');

  // An already-aborted signal never fires its 'abort' event, so check it here.
  if (options.signal?.aborted) throw new AtlasIvhbError('cancelled', 'Abfrage abgebrochen.');

  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort);

  const started = Date.now();
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/ld+json, application/json' };
    if (options.apiKey?.trim()) headers['x-api-key'] = options.apiKey.trim();

    let response: Response;
    try {
      response = await fetchImpl(options.relayPath ?? ATLAS_IVHB_RELAY_PATH, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...(trimmed.length >= 3 ? { address: trimmed } : {}), ...(egrid ? { egrid } : {}), ...(prompt ? { prompt } : {}) }),
        signal: controller.signal,
      });
    } catch (err) {
      if (timedOut) throw new AtlasIvhbError('timeout', 'Atlas hat nicht rechtzeitig geantwortet (Zeitlimit).');
      if (options.signal?.aborted) throw new AtlasIvhbError('cancelled', 'Abfrage abgebrochen.');
      throw new AtlasIvhbError('network', `Atlas-API nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`);
    }

    const text = await response.text();
    const durationMs = Date.now() - started;

    if (!response.ok) {
      let detail: string | null = null;
      try {
        detail = detailOf(JSON.parse(text));
      } catch {
        // non-JSON error body
      }
      const status = response.status;
      // ALT.1b (HOST.1): Atlas answers an unknown address with 404 and a JSON `detail`. A 404 without it comes from the page
      // itself: the relay /api/atlas-ivhb is missing (e.g. a static build on GitHub Pages), not the address.
      if (status === 404 && detail === null) {
        throw new AtlasIvhbError('network', 'Atlas ist auf dieser Seite nicht verfügbar: der Relay /api/atlas-ivhb fehlt (HTTP 404). Prüfen B und der Atlas-Chat brauchen den Viewer mit Relay (Dev-Server).', status);
      }
      if (status === 404) {
        throw new AtlasIvhbError('not-found', 'Atlas konnte diese Adresse nicht auflösen. Schreibweise/Hausnummer prüfen.', status);
      }
      if (status === 401 || status === 403) {
        throw new AtlasIvhbError('unauthorized', detail ?? 'API-Key fehlt oder ist ungültig.', status);
      }
      if (status === 400 || status === 413 || status === 422) {
        throw new AtlasIvhbError('bad-request', detail ?? 'Ungültige Anfrage.', status);
      }
      if (status === 429) {
        throw new AtlasIvhbError('upstream', `Atlas-API Fehler (HTTP 429, Abfragelimit)${detail ? `: ${detail}` : ''}`, status,
          { retryAfterMs: retryAfterMs(response.headers?.get?.('retry-after')) });
      }
      if (status === 504) throw new AtlasIvhbError('timeout', detail ?? 'Atlas hat nicht rechtzeitig geantwortet.', status);
      throw new AtlasIvhbError('upstream', `Atlas-API Fehler (HTTP ${status})${detail ? `: ${detail}` : ''}`, status);
    }

    // The answer to a prompt is the bot's text, in whatever format the prompt asked for: handed on as it is.
    if (prompt) {
      const antwort = ohneCodeZaun(text);
      if (antwort === '') throw new AtlasIvhbError('invalid-response', 'Atlas hat eine leere Antwort geliefert.', response.status);
      return {
        address: trimmed,
        modus: 'prompt',
        jsonLd: antwort,
        promptVersion: response.headers.get('x-prompt-version') ?? undefined,
        requestId: response.headers.get('x-request-id') ?? undefined,
        durationMs,
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new AtlasIvhbError('invalid-response', 'Antwort der Atlas-API ist kein gültiges JSON.', response.status);
    }
    const graph = (parsed as { '@graph'?: unknown } | null)?.['@graph'];
    if (!Array.isArray(graph)) {
      throw new AtlasIvhbError('invalid-response', 'Antwort der Atlas-API enthält keinen @graph.', response.status);
    }

    return {
      address: trimmed,
      modus: 'sollgraph',
      jsonLd: JSON.stringify(parsed, null, 2),
      promptVersion: response.headers.get('x-prompt-version') ?? undefined,
      requestId: response.headers.get('x-request-id') ?? undefined,
      durationMs,
    };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/** One-line German summary of what an Atlas Soll-Graph contains, for the UI. */
export function describeSollGraph(jsonLd: string): string {
  let doc: { '@graph'?: unknown };
  try {
    doc = JSON.parse(jsonLd);
  } catch {
    return '';
  }
  const graph = Array.isArray(doc['@graph']) ? (doc['@graph'] as Record<string, unknown>[]) : [];
  const parts: string[] = [];
  const num = (id: string, key: string): unknown => {
    const node = graph.find((n) => String(n['@id'] ?? '').replace(/^ivhb:/, '') === id);
    const prop = node?.['sh:property'] as Record<string, unknown> | undefined;
    return prop?.[key];
  };
  const vg = num('VollgeschosszahlShape', 'sh:maxInclusive');
  const fh = num('FassadenHoeheShape', 'sh:maxInclusive');
  const gh = num('GesamtHoeheShape', 'sh:maxInclusive');
  const az = num('AusnuetzungszifferShape', 'sh:maxInclusive');
  const bmz = num('BaumassenzifferShape', 'sh:maxInclusive');
  const gr = num('HauptwohnseiteShape', 'sh:minInclusive');
  const kl = num('AndereGebaeudeseiteShape', 'sh:minInclusive');
  if (vg !== undefined) parts.push(`Vollgeschosse ≤ ${vg}`);
  if (gh !== undefined) parts.push(`Gesamthöhe ≤ ${gh} m`);
  if (fh !== undefined) parts.push(`Fassadenhöhe ≤ ${fh} m`);
  const kn = num('KniestockHoeheShape', 'sh:maxInclusive');
  const dg = num('DachgeschosszahlShape', 'sh:maxInclusive');
  const ag = num('AttikageschosszahlShape', 'sh:maxInclusive');
  const ug = num('UntergeschosszahlShape', 'sh:maxInclusive');
  if (kn !== undefined) parts.push(`Kniestock ≤ ${kn} m`);
  if (dg !== undefined) parts.push(`Dachgeschosse ≤ ${dg}`);
  if (ag !== undefined) parts.push(`Attikageschosse ≤ ${ag}`);
  if (ug !== undefined) parts.push(`Untergeschosse ≤ ${ug}`);
  if (az !== undefined) parts.push(`AZ ≤ ${az}`);
  if (bmz !== undefined) parts.push(`BMZ ≤ ${bmz}`);
  const uz = num('UeberbauungszifferShape', 'sh:maxInclusive');
  if (uz !== undefined) parts.push(`ÜZ ≤ ${uz}`);
  const ga = num('GebaeudeabstandShape', 'sh:minInclusive');
  const gz = num('GruenflaechenzifferShape', 'sh:minInclusive');
  if (ga !== undefined) parts.push(`Gebäudeabstand ≥ ${ga} m`);
  if (gz !== undefined) parts.push(`Grünflächenziffer ≥ ${gz}`);
  const kb = num('KleinbauteGrenzabstandShape', 'sh:minInclusive');
  if (kb !== undefined) parts.push(`Kleinbauten ≥ ${kb} m`);
  if (gr !== undefined || kl !== undefined) parts.push(`Grenzabstand ≥ ${gr ?? '–'} / ${kl ?? '–'} m`);
  const aux = graph.find((n) => String(n['@id'] ?? '').replace(/^ivhb:/, '') === 'Eingabedaten');
  const area = aux?.['ivhb:grundstuecksflaeche'];
  if (typeof area === 'number') parts.push(`Fläche ${area} m²`);
  if (parts.length === 0) return 'Keine Grenzwerte geliefert.';
  return parts.join(' · ');
}

/**
 * SF.1: deletes an API key that an earlier version saved in plain text in localStorage. The key is never written any more;
 * it lives on the server (relay, ATLAS_IVHB_API_KEY), or, outside Prüfmodus, only in the state of the dialog.
 */
export function atlasApiKeyAltlastLoeschen(speicher?: Pick<Storage, 'removeItem'>): void {
  try {
    (speicher ?? localStorage).removeItem(ALTER_API_KEY_SPEICHER);
  } catch {
    // storage unavailable (private mode, tests): nothing to delete
  }
}

// On load, in every mode (also Prüfmodus): the old entry goes away as soon as this module is used.
atlasApiKeyAltlastLoeschen();

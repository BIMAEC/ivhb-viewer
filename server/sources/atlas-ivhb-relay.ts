/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Same-origin relay for the Atlas / Squaretech IVHB API
 * (`POST /api/v1/ivhb/bauvorschriften`).
 *
 * The API answers with the Soll-Graph (SHACL shapes + `ivhb:Eingabedaten`) as
 * `application/ld+json` — exactly what "Baurecht prüfen" otherwise gets by
 * copy-pasting the "Direkt als JSON-LD" prompt into the Atlas chat. It sends
 * no CORS headers and its preflight rejects `X-API-Key`, so a browser cannot
 * call it directly; the app therefore calls this relay on its own origin.
 *
 * With a `prompt` the API answers that question itself (`text/plain`: the answer of
 *   the Baurechtsbot, e.g. the JSON-LD / Turtle the app asks for) instead of returning
 *   the fixed Soll-Graph; the `egrid` names the parcel without any address.
 *
 * Properties kept deliberately narrow:
 *
 *   - POST only, body `{ "address"?: string, "egrid"?: string, "prompt"?: string }`
 *     with at least an address or an EGRID (validated and re-serialised, never
 *     forwarded verbatim). Nothing else can be sent upstream.
 *   - The upstream URL is configuration, never taken from the request, so the
 *     relay cannot be pointed at another host.
 *   - The API key comes from the caller (`X-API-Key`) or, if absent, from the
 *     server environment (`ATLAS_IVHB_API_KEY`). It is never put into a
 *     response, a log line or an error message.
 *   - Cookies never cross in either direction; only a small header allowlist
 *     is passed back.
 *   - Cross-origin callers are refused unless explicitly allowed.
 *
 * Residual risk (same class as the Dalux relay): with a server-held key the
 * deployment becomes an anonymous way to spend the partner's quota. Hold the
 * key server-side only on a deployment you control, and rate-limit the route.
 *
 * Rate limit (RL.1): at most `maxCallsPerMinute` upstream calls per sliding minute, counted per relay
 * instance (in memory, shared by all callers; Atlas limits the whole account to 10 per minute). Beyond it the
 * relay answers 429 with `Retry-After` and does not call Atlas. A restart resets the count.
 */

export interface AtlasIvhbRelayConfig {
  /** Full https URL of the bauvorschriften endpoint; empty when not configured (the relay then answers 503). */
  readonly upstreamUrl: string;
  /** Optional server-held key, used when the caller sends none. */
  readonly serverApiKey?: string;
  /** Browser origins (besides the relay's own) allowed to call the relay. */
  readonly allowedOrigins: readonly string[];
  /** Upstream timeout in ms. The API takes ~40 s per address. */
  readonly timeoutMs: number;
  /** Upstream calls allowed per sliding minute; 0 = no limit. Default 8 (Atlas: 10 per minute for the whole account). */
  readonly maxCallsPerMinute?: number;
}

/** Default of `maxCallsPerMinute`: below the Atlas limit of 10 per minute, so other users of the account keep some room. */
export const ATLAS_IVHB_DEFAULT_MAX_CALLS_PER_MINUTE = 8;
const WINDOW_MS = 60_000;

export const ATLAS_IVHB_MAX_ADDRESS_LENGTH = 200;
/** The Atlas chat takes at most 10 000 characters per message; the same ceiling, with some room. */
export const ATLAS_IVHB_MAX_PROMPT_LENGTH = 12_000;
/** 12 000 characters at up to 4 bytes each, plus the address and the EGRID. */
const MAX_BODY_BYTES = 50_000;

export interface AtlasIvhbRelayDeps {
  readonly fetchImpl: typeof fetch;
  /** Clock in ms, replaceable in tests. */
  readonly now?: () => number;
}

/** Response headers passed back. Notably absent: set-cookie. */
const FORWARDED_RESPONSE_HEADERS = ['content-type', 'x-prompt-version', 'x-request-id', 'retry-after'];

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/** Returns the trimmed address, or a German reason it is not acceptable. */
export function validateAddress(raw: unknown): { ok: true; address: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') return { ok: false, reason: 'Feld "address" fehlt oder ist kein Text.' };
  const address = raw.trim();
  if (address.length < 3) return { ok: false, reason: 'Adresse ist zu kurz.' };
  if (address.length > ATLAS_IVHB_MAX_ADDRESS_LENGTH) {
    return { ok: false, reason: `Adresse ist zu lang (max. ${ATLAS_IVHB_MAX_ADDRESS_LENGTH} Zeichen).` };
  }
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  if (/[\u0000-\u001f\u007f]/.test(address)) return { ok: false, reason: 'Adresse enthält Steuerzeichen.' };
  return { ok: true, address };
}

/** Returns the EGRID («CH» and twelve digits), or a German reason it is not acceptable. */
export function validateEgrid(raw: unknown): { ok: true; egrid: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') return { ok: false, reason: 'Feld "egrid" ist kein Text.' };
  const egrid = raw.trim().toUpperCase();
  if (!/^CH\d{12}$/.test(egrid)) return { ok: false, reason: 'EGRID ungültig (erwartet: CH und zwölf Ziffern).' };
  return { ok: true, egrid };
}

/** Returns the prompt, or a German reason it is not acceptable. Line breaks and tabs are fine, other control characters are not. */
export function validatePrompt(raw: unknown): { ok: true; prompt: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') return { ok: false, reason: 'Feld "prompt" ist kein Text.' };
  const prompt = raw.trim();
  if (prompt.length === 0) return { ok: false, reason: 'Prompt ist leer.' };
  if (prompt.length > ATLAS_IVHB_MAX_PROMPT_LENGTH) {
    return { ok: false, reason: `Prompt ist zu lang (max. ${ATLAS_IVHB_MAX_PROMPT_LENGTH} Zeichen).` };
  }
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(prompt)) return { ok: false, reason: 'Prompt enthält Steuerzeichen.' };
  return { ok: true, prompt };
}

export function createAtlasIvhbRelayHandler(
  config: AtlasIvhbRelayConfig,
  deps: AtlasIvhbRelayDeps,
): (request: Request) => Promise<Response> {
  const now = deps.now ?? Date.now;
  const limit = config.maxCallsPerMinute ?? ATLAS_IVHB_DEFAULT_MAX_CALLS_PER_MINUTE;
  const callTimes: number[] = [];
  /** Takes a slot for one upstream call; returns 0 if taken, else the seconds to wait. */
  const takeSlot = (): number => {
    if (limit <= 0) return 0;
    const t = now();
    while (callTimes.length && t - callTimes[0] >= WINDOW_MS) callTimes.shift();
    if (callTimes.length >= limit) return Math.max(1, Math.ceil((callTimes[0] + WINDOW_MS - t) / 1000));
    callTimes.push(t);
    return 0;
  };

  return async function handleAtlasIvhbRelay(request: Request): Promise<Response> {
    const ownOrigin = new URL(request.url).origin;
    const origin = request.headers.get('origin');
    const originAllowed = !origin || origin === ownOrigin || config.allowedOrigins.includes(origin);

    if (!originAllowed) return jsonError(403, 'Origin not allowed');

    const cors: Record<string, string> =
      origin && origin !== ownOrigin
        ? {
            'access-control-allow-origin': origin,
            'access-control-allow-methods': 'POST, OPTIONS',
            'access-control-allow-headers': 'Content-Type, X-API-Key',
            'access-control-max-age': '600',
            vary: 'Origin',
          }
        : {};

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return jsonError(405, 'Only POST is relayed');

    const callerKey = request.headers.get('x-api-key')?.trim() || undefined;
    const serverKey = config.serverApiKey?.trim() || undefined;
    const apiKey = callerKey || serverKey;
    if (!apiKey) {
      return jsonError(401, 'Kein API-Key: weder im Request (X-API-Key) noch serverseitig (ATLAS_IVHB_API_KEY) hinterlegt.');
    }

    let bodyText: string;
    try {
      bodyText = await request.text();
    } catch {
      return jsonError(400, 'Request-Body nicht lesbar.');
    }
    if (new TextEncoder().encode(bodyText).length > MAX_BODY_BYTES) return jsonError(413, 'Request-Body zu gross.');

    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyText);
    } catch {
      return jsonError(400, 'Request-Body ist kein gültiges JSON.');
    }
    const fields = (parsed && typeof parsed === 'object' ? parsed : {}) as { address?: unknown; egrid?: unknown; prompt?: unknown };
    const hasAddress = fields.address !== undefined && fields.address !== null && fields.address !== '';
    const hasEgrid = fields.egrid !== undefined && fields.egrid !== null && fields.egrid !== '';
    const hasPrompt = fields.prompt !== undefined && fields.prompt !== null;
    if (!hasAddress && !hasEgrid) return jsonError(400, 'Feld "address" oder "egrid" fehlt.');
    const upstreamBody: { address?: string; egrid?: string; prompt?: string } = {};
    if (hasAddress) {
      const address = validateAddress(fields.address);
      if (!address.ok) return jsonError(400, address.reason);
      upstreamBody.address = address.address;
    }
    if (hasEgrid) {
      const egrid = validateEgrid(fields.egrid);
      if (!egrid.ok) return jsonError(400, egrid.reason);
      upstreamBody.egrid = egrid.egrid;
    }
    if (hasPrompt) {
      const prompt = validatePrompt(fields.prompt);
      if (!prompt.ok) return jsonError(400, prompt.reason);
      upstreamBody.prompt = prompt.prompt;
    }

    if (!config.upstreamUrl) {
      return jsonError(503, 'Atlas-API-Adresse nicht konfiguriert: ATLAS_IVHB_API_URL (https) setzen.');
    }

    const wait = takeSlot();
    if (wait > 0) {
      const res = jsonError(429, `Zu viele Atlas-Aufrufe (höchstens ${limit} pro Minute). Bitte ${wait} s warten.`);
      res.headers.set('retry-after', String(wait));
      return res;
    }

    const callUpstream = (key: string): Promise<Response> =>
      deps.fetchImpl(config.upstreamUrl, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'content-type': 'application/json; charset=utf-8',
          accept: 'application/ld+json, application/json, text/plain',
          'x-api-key': key,
        },
        body: JSON.stringify(upstreamBody),
        signal: AbortSignal.timeout(config.timeoutMs),
      });

    let upstream: Response;
    try {
      upstream = await callUpstream(apiKey);
      // A stale key left in the browser (saved from an earlier attempt) must
      // not shadow a working server-held key: retry once with the latter.
      // The second call counts against the limit; without a free slot the first answer stands.
      if ((upstream.status === 401 || upstream.status === 403) && callerKey && serverKey && callerKey !== serverKey && takeSlot() === 0) {
        await upstream.body?.cancel().catch(() => undefined);
        upstream = await callUpstream(serverKey);
      }
    } catch (err) {
      // Never include request headers here: they carry the key.
      const reason = err instanceof Error ? err.message : String(err);
      const timedOut = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return jsonError(timedOut ? 504 : 502, timedOut ? 'Atlas-API hat nicht rechtzeitig geantwortet.' : `Atlas-API nicht erreichbar: ${reason}`);
    }

    // A redirect would re-send the key to whatever host it names; refuse.
    if (upstream.status >= 300 && upstream.status < 400) {
      return jsonError(502, 'Atlas-API hat auf einen anderen Host umgeleitet; wird nicht gefolgt.');
    }

    const headers = new Headers(cors);
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    headers.set('cache-control', 'no-store');
    // Let the browser client read the diagnostics headers across origins.
    if (cors['access-control-allow-origin']) headers.set('access-control-expose-headers', 'X-Prompt-Version, X-Request-Id');

    return new Response(upstream.body, { status: upstream.status, headers });
  };
}

/**
 * Reads relay configuration from the environment.
 *
 *   ATLAS_IVHB_API_URL                 upstream URL (https only); required, there is no built-in default
 *   ATLAS_IVHB_API_KEY                 optional server-held key
 *   ATLAS_IVHB_RELAY_ALLOWED_ORIGINS   comma-separated extra origins (default: APP_URL)
 *   ATLAS_IVHB_TIMEOUT_MS              default 110000
 *   ATLAS_IVHB_MAX_CALLS_PER_MINUTE    default 8; 0 switches the limit off
 */
export function loadAtlasIvhbRelayConfig(env: Record<string, string | undefined>): AtlasIvhbRelayConfig {
  // No built-in default: the endpoint is deployment configuration, not source code.
  // A missing, malformed or non-https value leaves the URL empty; the handler then answers 503.
  let upstreamUrl = '';
  try {
    const u = new URL(env.ATLAS_IVHB_API_URL?.trim() ?? '');
    if (u.protocol === 'https:') upstreamUrl = u.toString();
  } catch {
    // not configured or not a valid URL
  }
  const allowedOrigins = (env.ATLAS_IVHB_RELAY_ALLOWED_ORIGINS ?? env.APP_URL ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  const timeout = Number(env.ATLAS_IVHB_TIMEOUT_MS);
  const maxCalls = env.ATLAS_IVHB_MAX_CALLS_PER_MINUTE?.trim() ? Number(env.ATLAS_IVHB_MAX_CALLS_PER_MINUTE) : NaN;
  return {
    upstreamUrl,
    serverApiKey: env.ATLAS_IVHB_API_KEY?.trim() || undefined,
    allowedOrigins,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 110_000,
    maxCallsPerMinute: Number.isInteger(maxCalls) && maxCalls >= 0 ? maxCalls : ATLAS_IVHB_DEFAULT_MAX_CALLS_PER_MINUTE,
  };
}

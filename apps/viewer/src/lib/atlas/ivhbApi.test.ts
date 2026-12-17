/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert';

import {
  AtlasIvhbError,
  describeSollGraph,
  fetchAtlasSollGraph,
  retryAfterMs,
} from './ivhbApi.js';
import {
  createAtlasIvhbRelayHandler,
  loadAtlasIvhbRelayConfig,
} from '../../../../../server/sources/atlas-ivhb-relay.js';
import { parseShapesAutoDetect, extractShapeThreshold, extractAuxiliaryInputData } from '../rdf/shaclSerialize.js';

// Verbatim shape of a live answer from the staging API (Elgg, Im Boden 3).
const ELGG_RESPONSE = JSON.stringify({
  '@context': {
    sh: 'http://www.w3.org/ns/shacl#',
    ivhb: 'http://example.org/ivhb#',
    xsd: 'http://www.w3.org/2001/XMLSchema#',
  },
  '@graph': [
    { '@id': 'ivhb:VollgeschosszahlShape', '@type': 'sh:NodeShape', 'sh:targetClass': 'ivhb:Gebaeude',
      'sh:property': { 'sh:path': 'ivhb:vollgeschossZahl', 'sh:maxInclusive': 3, 'sh:message': 'Die Vollgeschosszahl darf 3 nicht überschreiten.' } },
    { '@id': 'ivhb:AusnuetzungszifferShape', '@type': 'sh:NodeShape', 'sh:targetClass': 'ivhb:Grundstueck',
      'sh:property': { 'sh:path': 'ivhb:Ausnuetzungsziffer', 'sh:maxInclusive': 0.55, 'sh:message': 'Die Ausnützungsziffer darf 0.55 nicht überschreiten.' } },
    { '@id': 'ivhb:HauptwohnseiteShape', '@type': 'sh:NodeShape', 'sh:targetClass': 'ivhb:Hauptwohnseite',
      'sh:property': { 'sh:path': 'ivhb:grenzAbstand', 'sh:minInclusive': 12.0, 'sh:message': 'Der grosse Grenzabstand zur Hauptwohnseite muss mindestens 12.0 m betragen.' } },
    { '@id': 'ivhb:AndereGebaeudeseiteShape', '@type': 'sh:NodeShape', 'sh:targetClass': 'ivhb:AndereGebaeudeseite',
      'sh:property': { 'sh:path': 'ivhb:grenzAbstand', 'sh:minInclusive': 6.0, 'sh:message': 'Der kleine Grenzabstand muss mindestens 6.0 m betragen.' } },
    { '@id': 'ivhb:Eingabedaten', '@type': 'ivhb:Eingabedaten', 'ivhb:adresse': 'Im Boden 3, 8353 Elgg',
      'ivhb:grundstuecksflaeche': 2776, 'ivhb:kellergeschossAngerechnet': true },
  ],
});

function fakeFetch(status: number, body: string, headers: Record<string, string> = {}): typeof fetch {
  return (async () => new Response(body, { status, headers })) as unknown as typeof fetch;
}

describe('fetchAtlasSollGraph', () => {
  it('returns the Soll-Graph and the diagnostics headers on 200', async () => {
    const res = await fetchAtlasSollGraph('Im Boden 3, 8353 Elgg', {
      fetchImpl: fakeFetch(200, ELGG_RESPONSE, { 'content-type': 'application/ld+json', 'x-prompt-version': 'abc123', 'x-request-id': 'req-1' }),
    });
    assert.strictEqual(res.promptVersion, 'abc123');
    assert.strictEqual(res.requestId, 'req-1');
    assert.ok(res.jsonLd.includes('\n'), 'pretty-printed');
    assert.strictEqual(res.address, 'Im Boden 3, 8353 Elgg');
  });

  it('feeds the existing Soll-Graph pipeline unchanged (parser + auxiliary data)', async () => {
    const res = await fetchAtlasSollGraph('Im Boden 3, 8353 Elgg', { fetchImpl: fakeFetch(200, ELGG_RESPONSE) });
    const ds = parseShapesAutoDetect(res.jsonLd);
    assert.strictEqual(extractShapeThreshold(ds, 'VollgeschosszahlShape'), 3);
    assert.strictEqual(extractShapeThreshold(ds, 'AusnuetzungszifferShape'), 0.55);
    assert.strictEqual(extractShapeThreshold(ds, 'HauptwohnseiteShape'), 12);
    assert.strictEqual(extractShapeThreshold(ds, 'AndereGebaeudeseiteShape'), 6);
    assert.strictEqual(extractShapeThreshold(ds, 'GesamtHoeheShape'), undefined);
    const aux = extractAuxiliaryInputData(ds);
    assert.strictEqual(aux.grundstuecksflaeche, 2776);
    assert.strictEqual(aux.untergeschossAngerechnet, true);
    assert.strictEqual(aux.adresse, 'Im Boden 3, 8353 Elgg');
  });

  it('maps 404 to not-found, 401 to unauthorized, 422 to bad-request', async () => {
    const cases: [number, string, string][] = [
      [404, JSON.stringify({ detail: 'Address could not be resolved' }), 'not-found'],
      [401, JSON.stringify({ detail: 'Missing X-API-Key header' }), 'unauthorized'],
      [422, JSON.stringify({ detail: [{ msg: 'Field required' }] }), 'bad-request'],
      [504, JSON.stringify({ error: 'timeout' }), 'timeout'],
      [500, 'boom', 'upstream'],
      // ALT.1b (HOST.1): a 404 without Atlas' JSON detail is the missing relay of a static page, not an unknown address
      [404, '<!doctype html><title>404</title>', 'network'],
    ];
    for (const [status, body, kind] of cases) {
      await assert.rejects(
        fetchAtlasSollGraph('Teststrasse 1, 8000 Zürich', { fetchImpl: fakeFetch(status, body) }),
        (err: unknown) => err instanceof AtlasIvhbError && err.kind === kind,
        `status ${status}`,
      );
    }
  });

  it('TS.V11b: 429 carries the wait of the relay header Retry-After (seconds or date), none without it', async () => {
    await assert.rejects(
      fetchAtlasSollGraph('Teststrasse 1, 8000 Zürich', { fetchImpl: fakeFetch(429, '{"detail":"Limit"}', { 'retry-after': '30' }) }),
      (err: unknown) => err instanceof AtlasIvhbError && err.kind === 'upstream' && err.status === 429 && err.retryAfterMs === 30_000,
    );
    await assert.rejects(
      fetchAtlasSollGraph('Teststrasse 1, 8000 Zürich', { fetchImpl: fakeFetch(429, '{}') }),
      (err: unknown) => err instanceof AtlasIvhbError && err.status === 429 && err.retryAfterMs === undefined,
    );
    const jetzt = Date.parse('2026-12-07T10:00:00Z');
    assert.strictEqual(retryAfterMs('Mon, 07 Dec 2026 10:00:12 GMT', jetzt), 12_000);
    assert.strictEqual(retryAfterMs('Mon, 07 Dec 2026 09:59:00 GMT', jetzt), 0);
    assert.strictEqual(retryAfterMs('bald', jetzt), undefined);
    assert.strictEqual(retryAfterMs(null, jetzt), undefined);
  });

  it('rejects a 200 that is not a Soll-Graph', async () => {
    await assert.rejects(
      fetchAtlasSollGraph('Teststrasse 1, 8000 Zürich', { fetchImpl: fakeFetch(200, '<html>') }),
      (err: unknown) => err instanceof AtlasIvhbError && err.kind === 'invalid-response',
    );
    await assert.rejects(
      fetchAtlasSollGraph('Teststrasse 1, 8000 Zürich', { fetchImpl: fakeFetch(200, '{"foo":1}') }),
      (err: unknown) => err instanceof AtlasIvhbError && err.kind === 'invalid-response',
    );
  });

  it('turns a network failure and an external abort into typed errors', async () => {
    const failing = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await assert.rejects(
      fetchAtlasSollGraph('Teststrasse 1, 8000 Zürich', { fetchImpl: failing }),
      (err: unknown) => err instanceof AtlasIvhbError && err.kind === 'network',
    );

    const ctrl = new AbortController();
    ctrl.abort();
    const aborting = (async (_url: unknown, init?: RequestInit) => {
      if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
      return new Response('{}');
    }) as unknown as typeof fetch;
    await assert.rejects(
      fetchAtlasSollGraph('Teststrasse 1, 8000 Zürich', { fetchImpl: aborting, signal: ctrl.signal }),
      (err: unknown) => err instanceof AtlasIvhbError && err.kind === 'cancelled',
    );
  });

  it('sends the key header only when one is given and never puts it in the body', async () => {
    let seen: RequestInit | undefined;
    const spy = (async (_url: unknown, init?: RequestInit) => {
      seen = init;
      return new Response(ELGG_RESPONSE);
    }) as unknown as typeof fetch;
    await fetchAtlasSollGraph('Im Boden 3, 8353 Elgg', { fetchImpl: spy });
    assert.strictEqual((seen!.headers as Record<string, string>)['x-api-key'], undefined);
    await fetchAtlasSollGraph('Im Boden 3, 8353 Elgg', { fetchImpl: spy, apiKey: ' k-123 ' });
    assert.strictEqual((seen!.headers as Record<string, string>)['x-api-key'], 'k-123');
    assert.deepStrictEqual(JSON.parse(String(seen!.body)), { address: 'Im Boden 3, 8353 Elgg' });
  });

  it('sends the EGRID and the prompt along; the answer comes back as the bot gave it, without a wrapping code fence', async () => {
    let seen: RequestInit | undefined;
    const spy = (async (_url: unknown, init?: RequestInit) => {
      seen = init;
      return new Response('```json\n{"@graph": []}\n```', { status: 200, headers: { 'content-type': 'text/plain', 'x-prompt-version': 'p1' } });
    }) as unknown as typeof fetch;
    const res = await fetchAtlasSollGraph('Im Boden 3, 8353 Elgg', { fetchImpl: spy, egrid: ' ch478277927021', prompt: ' Frage ' });
    assert.deepStrictEqual(JSON.parse(String(seen!.body)), { address: 'Im Boden 3, 8353 Elgg', egrid: 'CH478277927021', prompt: 'Frage' });
    assert.strictEqual(res.modus, 'prompt');
    assert.strictEqual(res.jsonLd, '{"@graph": []}');
    assert.strictEqual(res.promptVersion, 'p1');
  });

  it('with an EGRID no address is needed; with a prompt any text is an answer, an empty one is not', async () => {
    let seen: RequestInit | undefined;
    const spy = (async (_url: unknown, init?: RequestInit) => {
      seen = init;
      return new Response('Die Parzelle liegt in der WG3.', { status: 200 });
    }) as unknown as typeof fetch;
    const res = await fetchAtlasSollGraph('', { fetchImpl: spy, egrid: 'CH478277927021', prompt: 'Zone?' });
    assert.deepStrictEqual(JSON.parse(String(seen!.body)), { egrid: 'CH478277927021', prompt: 'Zone?' });
    assert.strictEqual(res.jsonLd, 'Die Parzelle liegt in der WG3.');
    assert.strictEqual(res.address, '');
    await assert.rejects(
      fetchAtlasSollGraph('', { fetchImpl: fakeFetch(200, '  \n'), egrid: 'CH478277927021', prompt: 'Zone?' }),
      (err: unknown) => err instanceof AtlasIvhbError && err.kind === 'invalid-response',
    );
  });

  it('without a prompt the fixed Soll-Graph is expected, also for an EGRID', async () => {
    const res = await fetchAtlasSollGraph('', { fetchImpl: fakeFetch(200, ELGG_RESPONSE), egrid: 'CH478277927021' });
    assert.strictEqual(res.modus, 'sollgraph');
    assert.ok(res.jsonLd.includes('VollgeschosszahlShape'));
    await assert.rejects(fetchAtlasSollGraph('', { fetchImpl: fakeFetch(200, 'Text, kein Graph'), egrid: 'CH478277927021' }), AtlasIvhbError);
  });

  it('refuses a malformed EGRID and a missing address without a request', async () => {
    let called = false;
    const spy = (async () => {
      called = true;
      return new Response('{}');
    }) as unknown as typeof fetch;
    await assert.rejects(fetchAtlasSollGraph('Im Boden 3, 8353 Elgg', { fetchImpl: spy, egrid: 'CH123' }), AtlasIvhbError);
    await assert.rejects(fetchAtlasSollGraph('', { fetchImpl: spy, prompt: 'Frage' }), AtlasIvhbError);
    assert.strictEqual(called, false);
  });

  it('refuses a too-short address without a request', async () => {
    let called = false;
    const spy = (async () => {
      called = true;
      return new Response('{}');
    }) as unknown as typeof fetch;
    await assert.rejects(fetchAtlasSollGraph(' ', { fetchImpl: spy }), AtlasIvhbError);
    assert.strictEqual(called, false);
  });
});

describe('describeSollGraph', () => {
  it('summarises thresholds and area, and says so when no limit is present', () => {
    assert.strictEqual(
      describeSollGraph(ELGG_RESPONSE),
      'Vollgeschosse ≤ 3 · AZ ≤ 0.55 · Grenzabstand ≥ 12 / 6 m · Fläche 2776 m²',
    );
    assert.strictEqual(describeSollGraph(JSON.stringify({ '@graph': [] })), 'Keine Grenzwerte geliefert.');
    assert.strictEqual(describeSollGraph('not json'), '');
  });
});

describe('atlas-ivhb relay', () => {
  const config = loadAtlasIvhbRelayConfig({ ATLAS_IVHB_API_KEY: 'server-key', ATLAS_IVHB_API_URL: 'https://upstream.example/api' });
  // A relay without a server key: the upstream URL is mandatory, there is no built-in default.
  const configWithoutKey = loadAtlasIvhbRelayConfig({ ATLAS_IVHB_API_URL: 'https://upstream.example/api' });

  function post(body: unknown, headers: Record<string, string> = {}, url = 'https://app.example/api/atlas-ivhb'): Request {
    return new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  }

  it('forwards only {address} to the configured upstream with the key and relays the diagnostics headers', async () => {
    let upstreamInit: RequestInit | undefined;
    let upstreamUrl = '';
    const handler = createAtlasIvhbRelayHandler(config, {
      fetchImpl: (async (url: unknown, init?: RequestInit) => {
        upstreamUrl = String(url);
        upstreamInit = init;
        return new Response(ELGG_RESPONSE, { status: 200, headers: { 'content-type': 'application/ld+json', 'x-prompt-version': 'v1', 'set-cookie': 'a=b', 'x-secret': 'no' } });
      }) as unknown as typeof fetch,
    });
    const res = await handler(post({ address: '  Im Boden 3, 8353 Elgg ', extra: 'ignored', url: 'https://evil.example' }));
    assert.strictEqual(res.status, 200);
    assert.strictEqual(upstreamUrl, 'https://upstream.example/api');
    assert.deepStrictEqual(JSON.parse(String(upstreamInit!.body)), { address: 'Im Boden 3, 8353 Elgg' });
    assert.strictEqual((upstreamInit!.headers as Record<string, string>)['x-api-key'], 'server-key');
    assert.strictEqual(res.headers.get('x-prompt-version'), 'v1');
    assert.strictEqual(res.headers.get('set-cookie'), null);
    assert.strictEqual(res.headers.get('x-secret'), null);
    assert.strictEqual(res.headers.get('cache-control'), 'no-store');
  });

  it('forwards the EGRID and the prompt, trimmed and validated, and nothing else; the EGRID alone is enough', async () => {
    const bodies: unknown[] = [];
    const handler = createAtlasIvhbRelayHandler(config, {
      fetchImpl: (async (_u: unknown, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init!.body)));
        return new Response('Antwort', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }) as unknown as typeof fetch,
    });
    const prompt = 'Welche Zone gilt?\n\nAntworte als JSON-LD mit „Grenzabständen“.';
    const res = await handler(post({ address: ' Im Boden 3, 8353 Elgg ', egrid: ' ch478277927021 ', prompt: `  ${prompt}  `, evil: 'x' }));
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.strictEqual(await res.text(), 'Antwort');
    await handler(post({ egrid: 'CH478277927021', prompt }));
    assert.deepStrictEqual(bodies, [
      { address: 'Im Boden 3, 8353 Elgg', egrid: 'CH478277927021', prompt },
      { egrid: 'CH478277927021', prompt },
    ]);
  });

  it('prefers the caller key, and answers 401 without any key', async () => {
    let usedKey = '';
    const handler = createAtlasIvhbRelayHandler(configWithoutKey, {
      fetchImpl: (async (_u: unknown, init?: RequestInit) => {
        usedKey = (init!.headers as Record<string, string>)['x-api-key'];
        return new Response(ELGG_RESPONSE);
      }) as unknown as typeof fetch,
    });
    assert.strictEqual((await handler(post({ address: 'Im Boden 3, 8353 Elgg' }))).status, 401);
    assert.strictEqual((await handler(post({ address: 'Im Boden 3, 8353 Elgg' }, { 'x-api-key': 'caller' }))).status, 200);
    assert.strictEqual(usedKey, 'caller');
  });

  it('rejects non-POST, bad bodies, bad addresses and foreign origins without calling upstream', async () => {
    let calls = 0;
    const handler = createAtlasIvhbRelayHandler(config, {
      fetchImpl: (async () => {
        calls++;
        return new Response('{}');
      }) as unknown as typeof fetch,
    });
    assert.strictEqual((await handler(new Request('https://app.example/api/atlas-ivhb', { method: 'GET' }))).status, 405);
    assert.strictEqual((await handler(post('{not json'))).status, 400);
    assert.strictEqual((await handler(post({ address: 5 }))).status, 400);
    assert.strictEqual((await handler(post({ address: 'ab' }))).status, 400);
    assert.strictEqual((await handler(post({ address: 'x'.repeat(201) }))).status, 400);
    assert.strictEqual((await handler(post({ address: 'Im Boden\n3' }))).status, 400);
    assert.strictEqual((await handler(post({ address: 'x'.repeat(5000) }))).status, 400, 'an address of 5000 characters is no address');
    assert.strictEqual((await handler(post({ address: 'x'.repeat(60_000) }))).status, 413);
    assert.strictEqual((await handler(post({}))).status, 400, 'neither address nor EGRID');
    assert.strictEqual((await handler(post({ prompt: 'Frage' }))).status, 400, 'a prompt alone names no parcel');
    assert.strictEqual((await handler(post({ egrid: 'CH12' }))).status, 400);
    assert.strictEqual((await handler(post({ egrid: 478277927021 }))).status, 400);
    assert.strictEqual((await handler(post({ address: 'Im Boden 3, 8353 Elgg', prompt: '   ' }))).status, 400);
    assert.strictEqual((await handler(post({ address: 'Im Boden 3, 8353 Elgg', prompt: 'x'.repeat(12_001) }))).status, 400);
    assert.strictEqual((await handler(post({ address: 'Im Boden 3, 8353 Elgg', prompt: 'Frage\u0007' }))).status, 400);
    assert.strictEqual((await handler(post({ address: 'Im Boden 3, 8353 Elgg', prompt: 5 }))).status, 400);
    assert.strictEqual((await handler(post({ address: 'Im Boden 3, 8353 Elgg' }, { origin: 'https://evil.example' }))).status, 403);
    assert.strictEqual(calls, 0);
  });

  it('passes upstream 404 through and refuses upstream redirects', async () => {
    const notFound = createAtlasIvhbRelayHandler(config, {
      fetchImpl: fakeFetch(404, JSON.stringify({ detail: 'Address could not be resolved' })),
    });
    const r404 = await notFound(post({ address: 'Nirgendwo 99, 8000 Zürich' }));
    assert.strictEqual(r404.status, 404);

    const redirect = createAtlasIvhbRelayHandler(config, {
      fetchImpl: (async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } })) as unknown as typeof fetch,
    });
    assert.strictEqual((await redirect(post({ address: 'Im Boden 3, 8353 Elgg' }))).status, 502);
  });

  it('retries once with the server key when a stale caller key is rejected', async () => {
    const seen: string[] = [];
    const handler = createAtlasIvhbRelayHandler(config, {
      fetchImpl: (async (_u: unknown, init?: RequestInit) => {
        const key = (init!.headers as Record<string, string>)['x-api-key'];
        seen.push(key);
        return key === 'server-key'
          ? new Response(ELGG_RESPONSE, { status: 200 })
          : new Response(JSON.stringify({ detail: 'Invalid API key' }), { status: 401 });
      }) as unknown as typeof fetch,
    });
    const res = await handler(post({ address: 'Im Boden 3, 8353 Elgg' }, { 'x-api-key': 'stale' }));
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(seen, ['stale', 'server-key']);
  });

  it('does not retry when there is no distinct server key, and passes the 401 through', async () => {
    let calls = 0;
    const handler = createAtlasIvhbRelayHandler(configWithoutKey, {
      fetchImpl: (async () => {
        calls++;
        return new Response(JSON.stringify({ detail: 'Invalid API key' }), { status: 401 });
      }) as unknown as typeof fetch,
    });
    const res = await handler(post({ address: 'Im Boden 3, 8353 Elgg' }, { 'x-api-key': 'stale' }));
    assert.strictEqual(res.status, 401);
    assert.strictEqual(calls, 1);
  });

  it('has no built-in upstream: a missing, malformed or non-https ATLAS_IVHB_API_URL answers 503 without calling upstream', async () => {
    let calls = 0;
    const deps = {
      fetchImpl: (async () => {
        calls++;
        return new Response(ELGG_RESPONSE);
      }) as unknown as typeof fetch,
    };
    for (const env of [{}, { ATLAS_IVHB_API_URL: '' }, { ATLAS_IVHB_API_URL: 'not a url' }, { ATLAS_IVHB_API_URL: 'http://upstream.example/api' }]) {
      const cfg = loadAtlasIvhbRelayConfig({ ...env, ATLAS_IVHB_API_KEY: 'server-key' });
      assert.strictEqual(cfg.upstreamUrl, '');
      const res = await createAtlasIvhbRelayHandler(cfg, deps)(post({ address: 'Im Boden 3, 8353 Elgg' }));
      assert.strictEqual(res.status, 503);
    }
    assert.strictEqual(calls, 0);
  });
});

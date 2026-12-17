/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UMG.7: Abfragen der Anzeige: Abbruch mit dem Modell, Obergrenze der Treffer, Speicher begrenzt und geleert, Abrufprotokoll (GEO.1). */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { WfsAbfrage } from './umgebung';
import { anzeigeAbrufe, HOECHSTENS_GEMERKT, HOECHSTENS_TREFFER, ladeLinienWeit, weiteLinienAbbrechen, weiteLinienVergessen } from './umgebungWeit';

const E0 = 2690000, N0 = 1230000;
const ring = (e: number, n: number) => [[e, n], [e + 5, n], [e + 5, n + 5], [e, n + 5], [e, n]];
const feature = (i: number) => ({ geometry: { type: 'Polygon', coordinates: [ring(E0 + i, N0)] }, properties: { nummer: String(i) } });
const echt = globalThis.fetch;
const urls: string[] = [];

beforeEach(() => { weiteLinienVergessen(); urls.length = 0; });
afterEach(() => { globalThis.fetch = echt; });

describe('Abfragen der Anzeige (UMG.7)', () => {
  it('Abrufprotokoll wie GEO.1: Quelle der Ebene, Adresse mit COUNT, Status, Bytes, SHA-256', async () => {
    globalThis.fetch = (async (u: string) => { urls.push(u); return new Response(JSON.stringify({ features: [feature(1)] }), { status: 200 }); }) as typeof fetch;
    const vorher = anzeigeAbrufe().length;
    const r = await ladeLinienWeit([E0, N0, E0 + 10, N0 + 10], undefined, { parzellen: true });
    assert.equal(r.parzellen?.length, 1);
    assert.equal(urls.length, 1);
    assert.equal(new URL(urls[0]).searchParams.get('COUNT'), String(HOECHSTENS_TREFFER + 1));
    const a = anzeigeAbrufe().slice(vorher);
    assert.equal(a.length, 1);
    assert.equal(a[0].quelle, 'https://w3id.org/ivhb/quelle/giszh-ogd-0404');
    assert.equal(a[0].url, urls[0]);
    assert.equal(a[0].status, 200);
    assert.ok(a[0].bytes! > 0);
    assert.match(a[0].sha256!, /^[0-9a-f]{64}$/);
  });

  it('mehr als HOECHSTENS_TREFFER Objekte: nur die ersten, mit Hinweis', async () => {
    const wfs: WfsAbfrage = async () => Array.from({ length: HOECHSTENS_TREFFER + 1 }, (_, i) => feature(i));
    const r = await ladeLinienWeit([E0, N0, E0 + 10, N0 + 10], wfs, { parzellen: true });
    assert.equal(r.parzellen?.length, HOECHSTENS_TREFFER);
    assert.ok(r.hinweise.some((h) => h === `Anzeige: liegenschaften mehr als ${HOECHSTENS_TREFFER} Objekte im Feld, nur die ersten ${HOECHSTENS_TREFFER} gezeichnet`));
  });

  it('Modell entfernt: laufende Abfrage bricht ab, nichts zu zeichnen, der Speicher ist leer (dasselbe Feld fragt neu)', async () => {
    globalThis.fetch = ((u: string, init?: RequestInit) => {
      urls.push(u);
      return new Promise<Response>((_, nein) => { init?.signal?.addEventListener('abort', () => nein(new DOMException('abgebrochen', 'AbortError'))); });
    }) as typeof fetch;
    const p = ladeLinienWeit([E0, N0, E0 + 10, N0 + 10], undefined, { parzellen: true });
    await new Promise((r) => { setTimeout(r, 10); });
    weiteLinienAbbrechen();
    const r = await p;
    assert.equal(r.abgebrochen, true);
    assert.equal(r.parzellen, undefined);
    globalThis.fetch = (async (u: string) => { urls.push(u); return new Response(JSON.stringify({ features: [] })); }) as typeof fetch;
    const neu = await ladeLinienWeit([E0, N0, E0 + 10, N0 + 10], undefined, { parzellen: true });
    assert.equal(neu.abgebrochen, undefined);
    assert.equal(urls.length, 2);
  });

  it('Speicher: höchstens HOECHSTENS_GEMERKT Einträge, das älteste geht zuerst', async () => {
    let n = 0;
    const wfs: WfsAbfrage = async () => { n++; return []; };
    const feld = (i: number) => [E0 + i * 1000, N0, E0 + i * 1000 + 10, N0 + 10] as const;
    for (let i = 0; i <= HOECHSTENS_GEMERKT; i++) await ladeLinienWeit(feld(i), wfs, { parzellen: true });
    assert.equal(n, HOECHSTENS_GEMERKT + 1);
    await ladeLinienWeit(feld(HOECHSTENS_GEMERKT), wfs, { parzellen: true });
    assert.equal(n, HOECHSTENS_GEMERKT + 1, 'das jüngste ist gemerkt');
    await ladeLinienWeit(feld(0), wfs, { parzellen: true });
    assert.equal(n, HOECHSTENS_GEMERKT + 2, 'das älteste ist weg');
  });
});

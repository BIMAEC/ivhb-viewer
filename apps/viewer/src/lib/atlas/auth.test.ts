/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

/** ATL.3: the login in its own window. Fake window, storage and token endpoint; the BroadcastChannel is real. */
const speicher = new Map<string, string>();
let adresse = '';
Object.assign(globalThis, {
  sessionStorage: { getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, v: string) => void speicher.set(k, v), removeItem: (k: string) => void speicher.delete(k) },
  window: { location: { origin: 'http://localhost:3000' }, open: () => ({ location: { assign: (u: string) => { adresse = u; } } }) },
  fetch: async () => new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }), { status: 200 }),
});

describe('Atlas-Anmeldung im Fenster (ATL.3)', () => {
  it('der Rückruf aus dem Anmeldefenster meldet den Viewer an; ein fremder state nicht', async () => {
    const { anmeldenImFenster, uebergibAnViewer, useAtlasAuth } = await import('./auth');
    const angemeldet = anmeldenImFenster();
    while (!adresse) await new Promise((r) => setTimeout(r, 10));
    const state = new URL(adresse).searchParams.get('state')!;
    assert.equal(await uebergibAnViewer('?code=c&state=fremd', 100), false);
    assert.equal(useAtlasAuth.getState().angemeldet, false);
    assert.equal(await uebergibAnViewer(`?code=c&state=${state}`), true);
    await angemeldet;
    assert.equal(useAtlasAuth.getState().angemeldet, true);
  });
  it('ohne wartenden Viewer übernimmt niemand (dann: der Weg mit Weiterleitung)', async () => {
    const { uebergibAnViewer } = await import('./auth');
    assert.equal(await uebergibAnViewer('?code=c&state=x', 100), false);
  });
});

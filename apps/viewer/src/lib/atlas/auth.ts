/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * «Mit Atlas anmelden»: OAuth2 code flow with PKCE against Kinde (Atlas chat integration guide, section 2). The client ID
 * is public (no secret). Tokens live in sessionStorage (this tab only) and are never logged.
 */

import { create } from 'zustand';

const KINDE = 'https://auth.squaretech.ch';
const CLIENT_ID = '0a2a818cc61947bba080ad7f5c23a52b';
const AUDIENCE = `${KINDE}/api`;
const SCOPE = 'openid profile email offline';
const K_TOKENS = 'atlas.tokens';
const K_STATE = 'atlas.state';
const K_VERIFIER = 'atlas.verifier';

interface Tokens {
  access: string;
  refresh: string;
  /** Epoch ms when the access token expires. */
  ablauf: number;
  name: string;
}

export class AtlasLoginError extends Error {}

/** Callback and logout targets: `<origin><BASE_URL>callback` and `<origin><BASE_URL>`. */
export function callbackUrl(): string {
  return `${window.location.origin}${import.meta.env?.BASE_URL ?? '/'}callback`;
}
function startUrl(): string {
  return `${window.location.origin}${import.meta.env?.BASE_URL ?? '/'}`;
}

function zufall(bytes: number): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return base64url(b);
}
function base64url(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function pkceChallenge(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

function lies(): Tokens | null {
  try {
    const t = sessionStorage.getItem(K_TOKENS);
    return t ? (JSON.parse(t) as Tokens) : null;
  } catch {
    return null;
  }
}

interface AuthZustand {
  angemeldet: boolean;
  name: string;
}
export const useAtlasAuth = create<AuthZustand>(() => ({ angemeldet: !!lies(), name: lies()?.name ?? '' }));

function speichere(t: Tokens | null): void {
  if (t) sessionStorage.setItem(K_TOKENS, JSON.stringify(t));
  else sessionStorage.removeItem(K_TOKENS);
  useAtlasAuth.setState({ angemeldet: !!t, name: t?.name ?? '' });
}

function nameAusIdToken(idToken: string | undefined): string {
  try {
    const p = JSON.parse(atob((idToken ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return [p.given_name, p.family_name].filter(Boolean).join(' ') || p.email || '';
  } catch {
    return '';
  }
}

function alsTokens(j: { access_token?: string; refresh_token?: string; id_token?: string; expires_in?: number }, alterName: string): Tokens {
  if (!j.access_token || !j.refresh_token) throw new AtlasLoginError('Anmeldung unvollständig.');
  return {
    access: j.access_token,
    refresh: j.refresh_token,
    ablauf: Date.now() + (j.expires_in ?? 3600) * 1000,
    name: nameAusIdToken(j.id_token) || alterName,
  };
}

async function tokenAnfrage(body: Record<string, string>): Promise<Response> {
  return fetch(`${KINDE}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...body }),
  });
}

async function anmeldeAdresse(state: string, verifier: string): Promise<string> {
  const q = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: callbackUrl(),
    response_type: 'code',
    scope: SCOPE,
    audience: AUDIENCE,
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: 'S256',
  });
  return `${KINDE}/oauth2/auth?${q}`;
}

/** BroadcastChannel between the login window and the viewer (COOP cuts window.opener once the window was on Kinde). */
export const LOGIN_KANAL = 'atlas-login';
let fensterAbbrechen: (() => void) | null = null;

/**
 * ATL.3: the same login in a window of its own, so the loaded model stays. State and verifier stay in this page; the window's
 * `/callback` sends its query back over `LOGIN_KANAL`. Call directly in the click (popup blocker). Resolves once logged in;
 * with a blocked popup it falls back to the redirect. A newer call replaces an older one that is still waiting.
 */
export function anmeldenImFenster(): Promise<void> {
  const fenster = window.open('', 'atlas-anmeldung', 'popup,width=520,height=720');
  if (!fenster) return anmelden();
  fensterAbbrechen?.();
  const state = zufall(32);
  const verifier = zufall(48);
  return new Promise<void>((fertig, fehler) => {
    const kanal = new BroadcastChannel(LOGIN_KANAL);
    fensterAbbrechen = () => kanal.close();
    kanal.onmessage = (e: MessageEvent<{ art?: string; suche?: string }>) => {
      const p = new URLSearchParams(e.data?.suche ?? '');
      if (e.data?.art !== 'callback' || p.get('state') !== state) return;
      kanal.postMessage({ art: 'angenommen' });
      kanal.close();
      fensterAbbrechen = null;
      const code = p.get('code');
      if (!code) fehler(new AtlasLoginError('Anmeldung fehlgeschlagen.'));
      else tausche(code, verifier).then(fertig, fehler);
    };
    anmeldeAdresse(state, verifier).then((url) => fenster.location.assign(url), fehler);
  });
}

async function tausche(code: string, verifier: string): Promise<void> {
  const r = await tokenAnfrage({ grant_type: 'authorization_code', code, redirect_uri: callbackUrl(), code_verifier: verifier });
  if (!r.ok) throw new AtlasLoginError('Anmeldung fehlgeschlagen.');
  speichere(alsTokens(await r.json(), ''));
}

/** `/callback` in the login window: hands the query to the viewer. False if no viewer takes it (then: the normal redirect flow). */
export function uebergibAnViewer(suche: string, warteMs = 1500): Promise<boolean> {
  return new Promise((fertig) => {
    const kanal = new BroadcastChannel(LOGIN_KANAL);
    const ende = (ok: boolean) => { kanal.close(); fertig(ok); };
    const frist = setTimeout(() => ende(false), warteMs);
    kanal.onmessage = (e: MessageEvent<{ art?: string }>) => { if (e.data?.art === 'angenommen') { clearTimeout(frist); ende(true); } };
    kanal.postMessage({ art: 'callback', suche });
  });
}

/** Starts the login: state and verifier into sessionStorage, then to Kinde. */
export async function anmelden(): Promise<void> {
  const state = zufall(32);
  const verifier = zufall(48);
  sessionStorage.setItem(K_STATE, state);
  sessionStorage.setItem(K_VERIFIER, verifier);
  window.location.assign(await anmeldeAdresse(state, verifier));
}

/** The route `/callback`: checks state, exchanges the code, then back to the viewer. */
export async function verarbeiteCallback(): Promise<void> {
  const p = new URLSearchParams(window.location.search);
  const state = sessionStorage.getItem(K_STATE);
  const verifier = sessionStorage.getItem(K_VERIFIER);
  sessionStorage.removeItem(K_STATE);
  sessionStorage.removeItem(K_VERIFIER);
  const code = p.get('code');
  if (!code || !state || !verifier || p.get('state') !== state) throw new AtlasLoginError('Anmeldung fehlgeschlagen (state stimmt nicht).');
  await tausche(code, verifier);
}

let laufenderRefresh: Promise<string> | null = null;

/** Refresh with rotation, single flight: the new refresh token is stored; on a 4xx the tokens are dropped. */
function erneuere(): Promise<string> {
  laufenderRefresh ??= (async () => {
    const alt = lies();
    if (!alt) throw new AtlasLoginError('Nicht angemeldet.');
    const r = await tokenAnfrage({ grant_type: 'refresh_token', refresh_token: alt.refresh });
    if (!r.ok) {
      if (r.status >= 400 && r.status < 500) speichere(null);
      throw new AtlasLoginError('Sitzung abgelaufen, bitte neu anmelden.');
    }
    const neu = alsTokens(await r.json(), alt.name);
    speichere(neu);
    return neu.access;
  })().finally(() => {
    laufenderRefresh = null;
  });
  return laufenderRefresh;
}

/** The access token; renewed when it expires within a minute, or when `erzwinge` (after a 401). */
export async function zugangsToken(erzwinge = false): Promise<string> {
  const t = lies();
  if (!t) throw new AtlasLoginError('Nicht angemeldet.');
  if (erzwinge || t.ablauf - Date.now() < 60_000) return erneuere();
  return t.access;
}

export function abmelden(): void {
  speichere(null);
  window.location.assign(`${KINDE}/logout?redirect=${encodeURIComponent(startUrl())}`);
}

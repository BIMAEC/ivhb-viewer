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

/** Starts the login: state and verifier into sessionStorage, then to Kinde. */
export async function anmelden(): Promise<void> {
  const state = zufall(32);
  const verifier = zufall(48);
  sessionStorage.setItem(K_STATE, state);
  sessionStorage.setItem(K_VERIFIER, verifier);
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
  window.location.assign(`${KINDE}/oauth2/auth?${q}`);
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
  const r = await tokenAnfrage({ grant_type: 'authorization_code', code, redirect_uri: callbackUrl(), code_verifier: verifier });
  if (!r.ok) throw new AtlasLoginError('Anmeldung fehlgeschlagen.');
  speichere(alsTokens(await r.json(), ''));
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

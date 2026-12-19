/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Direct Atlas chat API (integration guide, section 3): `POST /chat/stream` (SSE), fallback `POST /chat`. The session_id
 * holds the conversation on the server. Errors follow section 4, in short German.
 */

import { zugangsToken } from './auth';

export const ATLAS_API = 'https://ca-lex-orchestrator-staging.blackcoast-fbc5953b.switzerlandnorth.azurecontainerapps.io';
const TIMEOUT_MS = 300_000;

export interface Rueckfrage {
  question: string;
  header?: string;
  options?: string[];
  auto_submit?: boolean;
}
/** ATL.13: ein Dokument, das Atlas für die Antwort benutzt hat (`sources` im done-Event, Integrationsleitfaden 3.3). */
export interface Quelle {
  law?: string;
  reference?: string;
  section?: string;
  printed_page?: number | string;
  url?: string;
  /** Auszug aus dem Dokument, auf 600 Zeichen gekürzt */
  excerpt?: string;
}

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined);

/** `sources` einer Antwort in die kleine Form; was kein Objekt ist, entfällt. Nichts wird ergänzt (auch keine Adresse). */
export function quellenVon(roh: unknown): Quelle[] {
  if (!Array.isArray(roh)) return [];
  return roh.flatMap((x): Quelle[] => {
    if (!x || typeof x !== 'object') return [];
    const o = x as Record<string, unknown>;
    const q: Quelle = {
      law: text(o.law), reference: text(o.reference), section: text(o.section), printed_page: text(o.printed_page),
      url: /^https?:\/\//i.test(String(o.url ?? '')) ? String(o.url) : undefined, excerpt: text(o.excerpt)?.slice(0, 600),
    };
    return Object.values(q).some(Boolean) ? [Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined)) as Quelle] : [];
  });
}

export interface ChatAntwort {
  answer: string;
  sources?: unknown[];
  response_meta?: { synthesizer_llm?: string; knowledge_base_version?: string };
  clarification_questions?: Rueckfrage[] | null;
}
export interface ChatHandler {
  onStatus?: (text: string) => void;
  onToken?: (text: string) => void;
}

export class AtlasChatError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
  }
}

/** Debug (no token): what went out and what came back; in the console and as window.__atlasDebug. */
function debug(art: string, info: Record<string, unknown>): void {
  const eintrag = { zeit: new Date().toISOString(), art, ...info };
  const w = window as unknown as { __atlasDebug?: unknown[] };
  (w.__atlasDebug ??= []).push(eintrag);
  console.warn('[atlas]', eintrag);
}

export function neueSession(): string {
  return crypto.randomUUID();
}

export function fehlerText(status: number): string {
  switch (status) {
    case 401: return 'Anmeldung abgelaufen, bitte neu anmelden.';
    case 403: return 'Zugriff verweigert: neues Gespräch beginnen.';
    case 409: return 'Es läuft bereits eine Anfrage in diesem Gespräch.';
    case 429: return 'Zu viele Anfragen, bitte kurz warten.';
    case 502:
    case 504: return 'Atlas ist gerade nicht erreichbar oder zu langsam. Bitte erneut versuchen.';
    default: return `Atlas-Fehler (${status}).`;
  }
}

async function post(pfad: string, body: unknown, signal: AbortSignal | undefined, erzwinge = false): Promise<Response> {
  const token = await zugangsToken(erzwinge);
  debug('anfrage', { pfad, session_id: (body as { session_id?: string }).session_id, zeichen: String((body as { message?: string }).message?.length ?? 0), erzwungenerRefresh: erzwinge });
  const r = await fetch(`${ATLAS_API}${pfad}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(TIMEOUT_MS)]),
  });
  debug('antwort', { pfad, status: r.status, typ: r.headers.get('content-type'), requestId: r.headers.get('x-request-id') ?? r.headers.get('x-correlation-id') ?? r.headers.get('traceparent') });
  // 401: one silent refresh, then once more
  if (r.status === 401 && !erzwinge) return post(pfad, body, signal, true);
  if (!r.ok) {
    debug('fehler-body', { status: r.status, body: (await r.clone().text().catch(() => '')).slice(0, 1000) });
    throw new AtlasChatError(fehlerText(r.status), r.status);
  }
  return r;
}

/** Parses SSE frames from a stream; heartbeat comments (`: heartbeat`) carry no event and are skipped. */
export async function leseSse(body: ReadableStream<Uint8Array>, bei: (ereignis: string, daten: unknown) => void): Promise<void> {
  const leser = body.getReader();
  const dec = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await leser.read();
    rest += dec.decode(value, { stream: !done }).replace(/\r\n/g, '\n');
    let i: number;
    while ((i = rest.indexOf('\n\n')) >= 0) {
      const frame = rest.slice(0, i);
      rest = rest.slice(i + 2);
      let ereignis = 'message';
      const daten: string[] = [];
      for (const z of frame.split('\n')) {
        if (z.startsWith(':')) continue;
        if (z.startsWith('event:')) ereignis = z.slice(6).trim();
        else if (z.startsWith('data:')) daten.push(z.slice(5).replace(/^ /, ''));
      }
      if (daten.length === 0) continue;
      try {
        bei(ereignis, JSON.parse(daten.join('\n')));
      } catch (e) {
        if (e instanceof AtlasChatError) throw e;
      }
    }
    if (done) return;
  }
}

/** One question: streamed; if the stream cannot be opened for another reason than status, the plain `/chat`. */
export async function frageAtlas(message: string, sessionId: string, handler: ChatHandler = {}, signal?: AbortSignal): Promise<ChatAntwort> {
  const body = { message, session_id: sessionId };
  let r: Response;
  try {
    r = await post('/chat/stream', body, signal);
  } catch (e) {
    // a network failure (not an HTTP status, not an abort): try the synchronous endpoint once
    if (e instanceof AtlasChatError || signal?.aborted || (e instanceof Error && e.name === 'AbortError')) throw e;
    if (e instanceof TypeError) return synchron(body, signal);
    throw e;
  }
  let fertig: ChatAntwort | null = null;
  let text = '';
  await leseSse(r.body!, (ereignis, d) => {
    const o = d as Record<string, unknown>;
    if (ereignis !== 'token') debug('sse', { ereignis, daten: ereignis === 'done' ? Object.keys(o) : o });
    if (ereignis === 'status' && typeof o.message === 'string') handler.onStatus?.(o.message);
    else if (ereignis === 'token' && typeof o.content === 'string') {
      text += o.content;
      handler.onToken?.(o.content);
    } else if (ereignis === 'done') fertig = d as ChatAntwort;
    else if (ereignis === 'error') throw new AtlasChatError(typeof o.message === 'string' ? o.message : 'Atlas meldet einen Fehler.');
  });
  if (fertig) return fertig;
  if (text) return { answer: text };
  throw new AtlasChatError('Atlas hat nicht geantwortet. Bitte erneut versuchen.');
}

async function synchron(body: unknown, signal?: AbortSignal): Promise<ChatAntwort> {
  const r = await post('/chat', body, signal);
  return (await r.json()) as ChatAntwort;
}

/** The line under an answer: model and state of the knowledge base. */
export function metaZeile(meta: ChatAntwort['response_meta']): string {
  if (!meta) return '';
  return [meta.synthesizer_llm && `Modell ${meta.synthesizer_llm}`, meta.knowledge_base_version && `Wissensbasis ${meta.knowledge_base_version}`]
    .filter(Boolean)
    .join(' · ');
}

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ATL.3: Atlas questions through the chat API with the person's login (no key, no relay). Same signature and result as
 * `fetchAtlasSollGraph` in prompt mode, so «Atlas fragen» and Variante B only change the function they call.
 *   - `fetchAtlasUeberChat(address, { egrid, prompt, signal })`: the answer text as Atlas gave it (code fence around all removed).
 *   - with `json: true` (Variante B): the JSON part of the answer; invalid or cut off → asked once more, then an error.
 * Without login: «Mit Atlas anmelden», no request.
 */

import { useAtlasAuth } from './auth';
import { AtlasChatError, frageAtlas, neueSession, quellenVon, type Quelle } from './chatApi';
import { AtlasIvhbError, ohneCodeZaun, type AtlasSollGraph, type FetchAtlasSollGraphOptions } from './ivhbApi';

export type FetchUeberChatOptions = Pick<FetchAtlasSollGraphOptions, 'egrid' | 'prompt' | 'signal'> & { readonly json?: boolean };

/** The first balanced `{…}` or `[…]` of `text` (strings respected), or null. */
function ersteKlammer(text: string): string | null {
  for (let start = 0; start < text.length; start++) {
    const auf = text[start];
    if (auf !== '{' && auf !== '[') continue;
    const zu = auf === '{' ? '}' : ']';
    let tiefe = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inString) {
        if (c === '\\') i++;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === auf) tiefe++;
      else if (c === zu && --tiefe === 0) return text.slice(start, i + 1);
    }
    return null; // opened but never closed: cut off
  }
  return null;
}

/** The JSON(-LD) part of an answer: the whole text, a ```json block, or the first {…}/[…]; only valid JSON, else null. */
export function extrahiereJson(antwort: string): string | null {
  const kandidaten: string[] = [ohneCodeZaun(antwort)];
  const block = antwort.match(/```(?:json|jsonld|json-ld)?\s*\n([\s\S]*?)```/i);
  if (block) kandidaten.push(block[1].trim());
  const klammer = ersteKlammer(antwort);
  if (klammer) kandidaten.push(klammer);
  for (const k of kandidaten) {
    try {
      const v = JSON.parse(k);
      if (v !== null && typeof v === 'object') return k;
    } catch {
      // next candidate
    }
  }
  return null;
}

function alsIvhbFehler(e: unknown, signal?: AbortSignal): AtlasIvhbError {
  if (e instanceof AtlasIvhbError) return e;
  if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) return new AtlasIvhbError('cancelled', 'Abfrage abgebrochen.');
  if (e instanceof Error && e.name === 'TimeoutError') return new AtlasIvhbError('timeout', 'Atlas hat nicht rechtzeitig geantwortet (Zeitlimit).');
  if (e instanceof AtlasChatError) {
    const s = e.status;
    if (s === 401 || s === 403) return new AtlasIvhbError('unauthorized', e.message, s);
    if (s === 504) return new AtlasIvhbError('timeout', e.message, s);
    return new AtlasIvhbError('upstream', e.message, s || undefined);
  }
  if (e instanceof Error && /anmeld|Sitzung/i.test(e.message)) return new AtlasIvhbError('unauthorized', e.message);
  return new AtlasIvhbError('network', `Atlas nicht erreichbar: ${e instanceof Error ? e.message : String(e)}`);
}

export async function fetchAtlasUeberChat(address: string, options: FetchUeberChatOptions = {}): Promise<AtlasSollGraph> {
  const egrid = options.egrid?.trim().toUpperCase() || undefined;
  const prompt = options.prompt?.trim();
  if (!prompt) throw new AtlasIvhbError('bad-request', 'Kein Prompt für die Atlas-Abfrage.');
  if (egrid !== undefined && !/^CH\d{12}$/.test(egrid)) {
    throw new AtlasIvhbError('bad-request', 'Die EGRID ist ungültig (erwartet: CH und zwölf Ziffern).');
  }
  if (options.signal?.aborted) throw new AtlasIvhbError('cancelled', 'Abfrage abgebrochen.');
  if (!useAtlasAuth.getState().angemeldet) throw new AtlasIvhbError('unauthorized', 'Mit Atlas anmelden: für Atlas-Abfragen ist ein Atlas-Konto nötig (Atlas-Fenster der Seitenleiste).');

  const started = Date.now();
  const versuche = options.json ? 2 : 1;
  let quellen: Quelle[] = [];
  for (let i = 1; i <= versuche; i++) {
    let antwort: string;
    try {
      // a new session per query: the prompt carries everything, and sessions of different queries must not mix
      const a = await frageAtlas(prompt, neueSession(), {}, options.signal);
      antwort = a.answer;
      quellen = quellenVon(a.sources);
    } catch (e) {
      throw alsIvhbFehler(e, options.signal);
    }
    const text = ohneCodeZaun(antwort);
    if (text === '') throw new AtlasIvhbError('invalid-response', 'Atlas hat eine leere Antwort geliefert.');
    if (!options.json) return { address: address.trim(), modus: 'prompt', jsonLd: text, quellen, durationMs: Date.now() - started };
    const json = extrahiereJson(antwort);
    if (json) return { address: address.trim(), modus: 'prompt', jsonLd: json, quellen, durationMs: Date.now() - started };
    if (i === versuche) throw new AtlasIvhbError('invalid-response', `Atlas hat kein gültiges JSON geliefert (Antwort ungültig oder abgeschnitten): ${text.slice(0, 120)}`);
  }
  throw new AtlasIvhbError('invalid-response', 'Atlas hat nicht geantwortet.');
}

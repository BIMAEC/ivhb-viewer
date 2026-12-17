/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung TS.V8 (David 27.11.: «es soll alles browserseiteig laufen wegen datenschutz»): `pruefe_baurecht` und
 * `pruefpaket_lesen` für den Browser-Einstieg (browser.ts), mit demselben Schema und denselben Antworten wie in Node
 * (tools/baurecht.ts; der gemeinsame Teil steht in baurecht-gemeinsam.ts).
 *
 * Unterschied zu Node: der Kern kommt nicht über PRUEF_BAURECHT, sondern die Seite übergibt `pruefeImBrowser` aus
 * @pruefung/baurecht, die Bibliotheken (BrowserWerkzeuge), die Ontologie und geo3d.ttl, wie der Viewer (TS.V2). Kein Netz:
 * die IFC hat der Nutzer im Browser geöffnet, den Kontext gibt er als Objekt (`kontext`) oder als gewählte Datei; dann ist
 * `kontext_pfad` (und `messwerte_pfad`) der Name, unter dem die Seite die Datei über `datei()` liefert.
 */

import { READ_ONLY } from './annotations.js';
import type { Tool } from './types.js';
import type { LoadedModel } from '../context.js';
import { resolveModel } from './util.js';
import { kontextAusEingabe, modellName, pruefFehler, textBegrenzen, pruefpaketLesenWerkzeug, turtlePruefen, ungueltig, zusammenfassen,
  PRUEFE_BAURECHT_BESCHREIBUNG, PRUEFE_BAURECHT_SCHEMA, type PaketSpeicher, type Pruefpaket } from './baurecht-gemeinsam.js';

/** Was die Seite für die Prüfung im Browser mitgibt. */
export interface BaurechtBrowserUmgebung {
  /** @pruefung/baurecht (src/browser.ts): pruefeImBrowser(bytes, kontext, werkzeuge) */
  kern: { pruefeImBrowser(bytes: Uint8Array, kontext: Record<string, unknown>, werkzeuge: unknown): Promise<unknown> };
  /** BrowserWerkzeuge des Kerns: n3, oxigraph (initialisiert), shacl-engine, Comunica-Teile, ifc-lite, wasm, GeometryProcessor */
  werkzeuge: { n3: { Parser?: new () => { parse(t: string): unknown } } } & Record<string, unknown>;
  /** ivhb.ttl, sia416.ttl, regeln.ttl, ivhb-zh.ttl, recht-zh.ttl, recht-gemeinden.ttl, kontext.ttl in dieser Reihenfolge */
  ontologie: Array<{ name: string; turtle: string }>;
  geo3dTtl: string;
  /** Eine vom Nutzer gewählte Datei als Text, für kontext_pfad und messwerte_pfad (ihr Name); fehlt sie: undefined. */
  datei?(name: string): Promise<string | undefined> | string | undefined;
}

/** sha256 als Hex, mit Web Crypto (Browser und Node ≥ 19). */
async function sha256(text: string): Promise<string> {
  const h = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Die IFC-Bytes des Modells für die Dauer von `f` (store.source wie netzeAus in baurecht.ts). */
function mitBytes<T>(m: LoadedModel, f: (b: Uint8Array) => Promise<T>): Promise<T> {
  const source = m.store.source as unknown as { byteLength: number; withMaterializedAsync?<R>(g: (b: Uint8Array) => Promise<R>): Promise<R> } | Uint8Array;
  if (source instanceof Uint8Array) return source.byteLength > 0 ? f(source) : Promise.reject(ohneBytes());
  if (source && source.byteLength > 0 && typeof source.withMaterializedAsync === 'function') return source.withMaterializedAsync(f);
  return Promise.reject(ohneBytes());
}
const ohneBytes = () => ungueltig('Die Prüfung im Browser braucht die IFC-Bytes des geladenen Modells (store.source ist leer).');

/** pruefe_baurecht und pruefpaket_lesen für den Browser; je Aufruf ein eigener Paketspeicher. */
export function baurechtBrowserTools(u: BaurechtBrowserUmgebung): Tool[] {
  const pakete: PaketSpeicher = new Map();
  let geo3dSha: Promise<string> | undefined;
  const lies = async (name: string, feld: string): Promise<string> => {
    const t = await u.datei?.(name);
    if (typeof t !== 'string') throw ungueltig(`${feld}: keine Datei «${name}» gewählt (im Browser gibt es nur die Dateien, die der Nutzer gewählt hat).`);
    return textBegrenzen(t, feld);
  };
  // kontext als Objekt: dieselbe Grenze wie für die Datei (UTF-8 des JSON-Texts), damit ein Objekt sie nicht umgeht
  const objektBegrenzen = (roh: unknown): void => {
    if (roh === undefined) return;
    let text: string | undefined;
    try { text = JSON.stringify(roh); } catch { throw ungueltig('kontext: nicht als JSON darstellbar.'); }
    if (typeof text === 'string') textBegrenzen(text, 'kontext');
  };
  const pruefe: Tool = {
    name: 'pruefe_baurecht', title: 'Check building law', annotations: READ_ONLY,
    description: PRUEFE_BAURECHT_BESCHREIBUNG,
    scope: 'read',
    inputSchema: PRUEFE_BAURECHT_SCHEMA,
    async handler(input, ctx) {
      const m = resolveModel(ctx, input.model_id as string | undefined);
      objektBegrenzen(input.kontext);
      const kontext = await kontextAusEingabe(input, lies);
      turtlePruefen(kontext, u.werkzeuge.n3.Parser);
      const t0 = performance.now();
      // wie Node: ohne Messgraph misst der Kern selbst (pruefeImBrowser, Netze von @ifc-lite/geometry); mit messwerte nimmt er diese
      const misst = kontext.messwerte === undefined;
      let paket: Pruefpaket;
      try {
        paket = await mitBytes(m, (bytes) => u.kern.pruefeImBrowser(bytes, {
          modell: modellName(m.name), ...kontext, ontologie: u.ontologie, geo3dTtl: u.geo3dTtl,
        }, u.werkzeuge) as Promise<Pruefpaket>);
      } catch (e) {
        throw pruefFehler(e);
      }
      const ms = performance.now() - t0;
      const messen = misst ? { geo3dSha256: await (geo3dSha ??= sha256(u.geo3dTtl)) } : undefined;
      return zusammenfassen(m, paket, kontext, ms, messen, pakete);
    },
  };
  return [pruefe, pruefpaketLesenWerkzeug(pakete)];
}

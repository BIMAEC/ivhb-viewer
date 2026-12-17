/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Baurechtsprüfung (pruefung TS.K, David 26.11.: «ja, mcp ins bestehende hängen»).
 *
 * `pruefe_baurecht` prüft ein geladenes Modell mit `pruefeStore` aus dem Paket `@pruefung/baurecht` und merkt sich das
 * Prüfpaket; `pruefpaket_lesen` gibt daraus Urteile, R3-Gründe, Hinweise oder Zustände gefiltert zurück. Beide lesen nur
 * (scope 'read'), das Modell bleibt unverändert, darum auch mit --read-only. Das Modell wird nicht neu gelesen.
 *
 * Das Paket ist keine Abhängigkeit von ifc-lite-mcp (Variante A, Orchestrator 26.11.): Es wird zur Laufzeit von dem Pfad in
 * PRUEF_BAURECHT geladen (pakete/baurecht/src/index.ts, Node mit Type-Stripping), die Werkzeuge (n3, Comunica, shacl-engine)
 * und die Ontologie über die Node-Hülle daneben (pakete/baurecht/cli/umgebung.mjs). Weitere Umgebung: PRUEF_WERKZEUGE
 * (Ordner mit shacl-npm), PRUEF_ONTOLOGIE (Ordner mit den Ontologie-Dateien). Ohne PRUEF_BAURECHT melden die Werkzeuge
 * «nicht eingerichtet». Kein Netz: Terrain, Geodienst-Antworten und Sollwerte kommen im Kontext.
 *
 * Messen (TS.V5): ohne Messgraph (messwerte, messwerte_pfad) misst der Kern selbst (kontext.messen, V2) wie die CLI und der
 * Viewer: Netze des geladenen Modells von @ifc-lite/geometry (je Modell einmal), Comunica mit allen Angleichungen, oxigraph und
 * geo3d.ttl über ladeMessen (umgebung.mjs), dazu die ifc-lite-WASM. Der sha256 von geo3d.ttl steht in der Antwort.
 */

import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as parser from '@ifc-lite/parser';
import { RelationshipType } from '@ifc-lite/data';
import { GeometryProcessor } from '@ifc-lite/geometry';
import { READ_ONLY } from './annotations.js';
import type { Tool } from './types.js';
import type { LoadedModel, ToolContext } from '../context.js';
import { resolveModel } from './util.js';
import { resolveSafePath } from '../safe-path.js';
import { ToolErrorCode, ToolExecutionError } from '../errors.js';
import { DATEI_HOECHSTENS, kontextAusEingabe, modellName, pruefFehler, pruefpaketLesenWerkzeug, turtlePruefen, ungueltig, zusammenfassen,
  PRUEFE_BAURECHT_BESCHREIBUNG, PRUEFE_BAURECHT_SCHEMA, type PaketSpeicher, type Pruefpaket } from './baurecht-gemeinsam.js';

export { kontextPruefen } from './baurecht-gemeinsam.js';

/** Was die Werkzeuge vom Kern brauchen (pakete/baurecht/src/index.ts), schmal beschrieben. */
interface Kern {
  pruefeStore(store: unknown, kontext: Record<string, unknown>): Promise<Pruefpaket>;
}
interface Umgebung {
  ladeWerkzeuge(kern: unknown, ordner?: string): Promise<unknown>;
  leseOntologie(ordner?: string): Array<{ name: string; turtle: string }>;
  /** Comunica (ladeComunica, alle Patches), oxigraph und geo3d.ttl für kontext.messen; ältere Hüllen haben es nicht */
  ladeMessen?(kern: unknown, ordner?: string, onto?: string): Promise<{ engine: unknown; ox: unknown; geo3dTtl: string }>;
}
interface Messen { engine: unknown; ox: unknown; geo3dTtl: string; geo3dSha256: string; wasm: unknown }
interface Geladen { kern: Kern; umgebung: Umgebung; werkzeuge: unknown; ontologie: Array<{ name: string; turtle: string }> }

const nichtEingerichtet = (warum: string) => new ToolExecutionError({
  code: ToolErrorCode.UNSUPPORTED_OPERATION,
  message: `Baurechtsprüfung nicht eingerichtet: ${warum}`,
  hint: 'PRUEF_BAURECHT auf pakete/baurecht/src/index.ts setzen; PRUEF_WERKZEUGE (shacl-npm) und PRUEF_ONTOLOGIE nach Bedarf.',
});

let geladen: Promise<Geladen> | undefined;
/** Kern, Werkzeuge und Ontologie einmal laden; schlägt es fehl, wird beim nächsten Aufruf neu versucht. */
function lade(): Promise<Geladen> {
  const pfad = process.env.PRUEF_BAURECHT;
  if (!pfad) return Promise.reject(nichtEingerichtet('PRUEF_BAURECHT (Pfad zu pakete/baurecht/src/index.ts) fehlt.'));
  geladen ??= (async () => {
    const kern = await import(pathToFileURL(pfad).href) as Kern;
    if (typeof kern.pruefeStore !== 'function') throw nichtEingerichtet(`${pfad} hat kein pruefeStore.`);
    const u = await import(pathToFileURL(join(dirname(pfad), '..', 'cli', 'umgebung.mjs')).href) as Umgebung;
    const werkzeuge = await u.ladeWerkzeuge(kern, process.env.PRUEF_WERKZEUGE);
    const ontologie = u.leseOntologie(process.env.PRUEF_ONTOLOGIE);
    return { kern, umgebung: u, werkzeuge, ontologie };
  })();
  geladen.catch(() => { geladen = undefined; messenGeladen = undefined; });
  return geladen.catch((e: unknown) => {
    if (e instanceof ToolExecutionError) throw e;
    throw nichtEingerichtet(`Laden fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
  });
}

/** ifc-lite-WASM wie packages/geometry (ifc-lite-bridge.ts): dasselbe Paket, von @ifc-lite/geometry aus aufgelöst, mit den Bytes initialisiert. */
async function ladeWasm(): Promise<unknown> {
  const vonGeometrie = createRequire(createRequire(import.meta.url).resolve('@ifc-lite/geometry'));
  const js = vonGeometrie.resolve('@ifc-lite/wasm');
  const w = await import(pathToFileURL(js).href) as { initSync(a: { module: BufferSource }): unknown };
  w.initSync({ module: await readFile(vonGeometrie.resolve('@ifc-lite/wasm/ifc-lite_bg.wasm')) });   // schon initialisiert: ohne Wirkung
  return w;
}

let messenGeladen: Promise<Messen | undefined> | undefined;
/** Werkzeuge für das Messen einmal laden (rund 2 s für Comunica), erst wenn ohne Messgraph geprüft wird; ohne ladeMessen: undefined. */
function ladeMessenEinmal(g: Geladen): Promise<Messen | undefined> {
  const lm = g.umgebung.ladeMessen;
  if (!lm) return Promise.resolve(undefined);
  if (!messenGeladen) {
    const p = (async () => {
      const [m, wasm] = await Promise.all([lm(g.kern, process.env.PRUEF_WERKZEUGE, process.env.PRUEF_ONTOLOGIE), ladeWasm()]);
      return { ...m, wasm, geo3dSha256: createHash('sha256').update(m.geo3dTtl, 'utf8').digest('hex') };
    })();
    messenGeladen = p;
    p.catch(() => { if (messenGeladen === p) messenGeladen = undefined; });   // nur dieses Laden vergessen, nicht ein neueres
  }
  return messenGeladen.catch((e: unknown) => {
    throw nichtEingerichtet(`Laden der Messwerkzeuge fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
  });
}

/** Netze je geladenem Modell (Store), einmal headless erzeugt wie clash.ts; ein neu geladenes Modell gleicher ID bekommt neue.
 *  Gemerkt wird das Promise, damit zwei gleichzeitige Prüfungen nicht doppelt tessellieren; scheitert es, wird es vergessen. */
type Netze = { netze: unknown[]; koordinaten: unknown };
const netzeJeStore = new WeakMap<object, Promise<Netze>>();
function netzeAus(m: LoadedModel): Promise<Netze> {
  const da = netzeJeStore.get(m.store);
  if (da) return da;
  const mitBytes = async (bytes: Uint8Array): Promise<Netze> => {
    const gp = new GeometryProcessor();
    try { await gp.init(); const r = await gp.process(bytes); return { netze: r.meshes as unknown[], koordinaten: r.coordinateInfo as unknown }; } finally { gp.dispose(); }
  };
  const p = m.store.source.byteLength > 0 ? m.store.source.withMaterializedAsync(mitBytes)
    : m.filePath ? readFile(m.filePath).then(mitBytes)
      : Promise.reject(ungueltig('Messen braucht die IFC-Bytes des Modells (weder im Speicher noch als Datei); sonst messwerte mitgeben.'));
  netzeJeStore.set(m.store, p);
  p.catch(() => { if (netzeJeStore.get(m.store) === p) netzeJeStore.delete(m.store); });
  return p;
}

/** console.log, .info und .debug (in Node alle nach stdout) nach stderr, solange mindestens eine Prüfung läuft: stdout gehört
 *  JSON-RPC. Mit Zähler, damit gleichzeitige Prüfungen das Original nicht überschreiben. ifc-lite schreibt Fortschritt mit
 *  console.log (JS) und console.info (WASM, z. B. «[IFC-LITE] Opening classifier»). */
const NACH_STDERR = ['log', 'info', 'debug'] as const;
let umgeleitet = 0;
let originale: Partial<Record<typeof NACH_STDERR[number], (...a: unknown[]) => void>> = {};
async function mitLogNachStderr<T>(f: () => Promise<T>): Promise<T> {
  if (umgeleitet++ === 0) {
    const fehler = console.error;
    for (const n of NACH_STDERR) { originale[n] = console[n]; console[n] = (...a: unknown[]) => fehler(...a); }
  }
  try { return await f(); } finally {
    if (--umgeleitet === 0) { for (const n of NACH_STDERR) if (originale[n]) console[n] = originale[n]; originale = {}; }
  }
}

/** Prüfpakete je Modell, solange der Server läuft; mit dem Store, damit ein neu geladenes Modell gleicher ID nicht das alte Paket zeigt. */
const pakete: PaketSpeicher = new Map();
const lite = { ...parser, RelationshipType };

async function liesBegrenzt(pfad: string, ctx: ToolContext, feld: string): Promise<string> {
  const p = await resolveSafePath(pfad, ctx, 'read');
  const g = (await stat(p)).size;
  if (g > DATEI_HOECHSTENS) throw ungueltig(`${feld}: Datei zu gross (${g} Bytes, höchstens ${DATEI_HOECHSTENS}).`);
  return readFile(p, 'utf8');
}

/** Kontext aus der Eingabe (Schema und Prüfung in baurecht-gemeinsam.ts); Terrain als Rückruf wie kontextPruefen. */
async function kontextAus(input: Record<string, unknown>, ctx: ToolContext): Promise<Record<string, unknown>> {
  const k = await kontextAusEingabe(input, (pfad, feld) => liesBegrenzt(pfad, ctx, feld));
  if (typeof k.terrain === 'string') {
    const tin = k.terrain;
    k.terrain = async () => tin;   // MCP: das mitgegebene TIN, unabhängig von den Umrissen
  }
  return k;
}

export const pruefeBaurecht: Tool = {
  name: 'pruefe_baurecht', title: 'Check building law', annotations: READ_ONLY,
  description: PRUEFE_BAURECHT_BESCHREIBUNG,
  scope: 'read',
  inputSchema: PRUEFE_BAURECHT_SCHEMA,
  async handler(input, ctx) {
    const m = resolveModel(ctx, input.model_id as string | undefined);
    const kontext = await kontextAus(input, ctx);
    const g = await lade();
    const n3 = (g.werkzeuge as { n3: { DataFactory: unknown; Store: unknown; Parser?: new () => { parse(t: string): unknown } } }).n3;
    turtlePruefen(kontext, n3.Parser);
    const t0 = performance.now();
    // ohne Messgraph misst der Kern selbst (V2); die Werkzeuge dafür werden erst hier geladen
    const messen = kontext.messwerte === undefined ? await ladeMessenEinmal(g) : undefined;
    let paket: Pruefpaket;
    try {
      paket = await mitLogNachStderr(() => g.kern.pruefeStore(m.store, {
        modell: modellName(m.name), ...kontext, ifclite: lite, werkzeuge: g.werkzeuge, ontologie: g.ontologie,
        rdf: { fabrik: n3.DataFactory, Store: n3.Store },
        ...(messen ? { wasm: messen.wasm, messen: { engine: messen.engine, ox: messen.ox, geo3dTtl: messen.geo3dTtl, netze: () => netzeAus(m) } } : {}),
      }));
    } catch (e) {
      throw pruefFehler(e);   // netzeAus: Modell ohne Bytes bleibt INVALID_INPUT
    }
    return zusammenfassen(m, paket, kontext, performance.now() - t0, messen, pakete);
  },
};

export const pruefpaketLesen: Tool = pruefpaketLesenWerkzeug(pakete);

export const baurechtTools: Tool[] = [pruefeBaurecht, pruefpaketLesen];

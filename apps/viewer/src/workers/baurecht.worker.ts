/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V: Prüfkern @pruefung/baurecht im Web-Worker. Der Hauptthread schickt eine Kopie der schon geladenen IFC-Bytes
 * (`store.source`) und den Kontext ohne Funktionen; der Worker parst (ifc-lite, rund 80 ms), lädt einmal n3, Comunica und
 * shacl-engine und oxigraph (Regelmotor R0–R1, TS.I; ein Motor für alle Prüfungen), setzt die Zahl-Angleichungen von Comunica
 * (bleibt für die Rezepte und shacl-engine) und ruft `pruefe` (→ pruefeStore). Regeln und SHACL laufen so nicht im Hauptthread. Das Terrain ist ein Rückruf: der Worker fragt den Hauptthread mit den Umrissen, der antwortet.
 * Ebenso die Nachbargebäude (K1b): der Kern fragt mit den Umrissen seiner Baukörper, der Hauptthread sucht sie (Netz: maps.zh.ch).
 * TS.V2 Messen im Kern (kontext.messen, V2): kommen Netze mit (Kopie aus geometryResult), misst der Kern selbst; dafür lädt der
 * Worker einmal Comunica mit den Angleichungen (lib/baurecht-kern/comunicaMessen.ts, die einzige Stelle), das wasm des Viewers
 * (2D-Operationen) und geo3d.ttl. Ohne Netze, aber mit messwerte, nimmt der Kern den Messgraphen aus der Datei (Vergleich).
 */

import * as kern from '@pruefung/baurecht';
import type { Kontext, Pruefpaket } from '@pruefung/baurecht';
import { darstellungAusQuads, type KernDarstellung } from '@/lib/baurecht-kern/darstellung';
import * as parser from '@ifc-lite/parser';
import { RelationshipType } from '@ifc-lite/data';
import * as N3 from 'n3';
import { DecimalLiteral, DoubleLiteral } from '@comunica/utils-expression-evaluator';
import { Validator } from 'shacl-engine';
import * as sparql from 'shacl-engine/sparql.js';
import rdf from '@zazuko/env/web.js';
import initOx, * as ox from 'oxigraph/web.js';
import initWasm, * as IfcWasm from '@ifc-lite/wasm';
// REC.1: Gesetzesstellen (Label, Link, Stand) für Urteil.rechtsgrundlage; keine Regel liest sie, sie ändern kein Urteil (EA.2: in ivhb, zuerich, gemeinden)
import { ladeOntologie } from '@/lib/rdf/ontologieOnline';

/** Netze eines Modells, wie LiteNetz/LiteKoordinaten im Kern (src/geometrie/lite.ts): Kopie aus geometryResult. */
export interface NetzDaten {
  netze: Array<{ expressId: number; ifcType?: string; positions: Float32Array; indices: Uint32Array; origin?: number[] }>;
  koordinaten: { wasmRtcOffset?: { x: number; y: number; z: number }; originShift?: { x: number; y: number; z: number } };
}

/** Kontext, wie er über postMessage geht: ohne Bibliotheken und ohne Funktionen; mit Netzen misst der Kern selbst. */
export type KontextDaten = Omit<Kontext, 'ifclite' | 'rdf' | 'werkzeuge' | 'ontologie' | 'terrain' | 'nachbarn' | 'wasm' | 'messen'>
  & { mitTerrain?: boolean; mitNachbarn?: boolean; netze?: NetzDaten };

/** Antwort des Hauptthreads auf die Frage nach den Nachbargebäuden (wie Kontext.nachbarn) */
export type NachbarDaten = Awaited<ReturnType<NonNullable<Kontext['nachbarn']>>>;

export type BaurechtWorkerAnfrage =
  | { type: 'pruefe'; id: number; bytes: ArrayBuffer; kontext: KontextDaten }
  | { type: 'terrain'; id: number; tin?: string; fehler?: string }
  | { type: 'nachbarn'; id: number; antwort?: NachbarDaten; fehler?: string };

export type BaurechtWorkerAntwort =
  | { type: 'ergebnis'; id: number; paket: Pruefpaket; zeiten: { laden_ms: number; pruefe_ms: number }; geo3dSha256?: string; darstellung?: KernDarstellung }
  | { type: 'fehler'; id: number; fehler: string }
  | { type: 'terrain'; id: number; auftrag: number; umrisse: string[] }
  | { type: 'nachbarn'; id: number; auftrag: number; umrisse: string[] };

// Die Ontologie in der Reihenfolge der CLI und des MCP (GEO.2: mit kontext.ttl), aus dem Netz: lib/rdf/ontologieOnline.ts (HOST.2)

let werkzeuge: Promise<Kontext['werkzeuge']> | undefined;
function ladeWerkzeuge(): Promise<Kontext['werkzeuge']> {
  werkzeuge ??= (async () => {
    kern.comunicaZahlenWieOxigraph(DecimalLiteral);
    kern.comunicaDoubleWieOxigraph(DoubleLiteral);
    await initOx();
    return { n3: N3, motor: kern.oxigraphMotor(ox, N3), Validator, sparql, fabrik: rdf };
  })();
  werkzeuge.catch(() => { werkzeuge = undefined; });
  return werkzeuge;
}

/** Werkzeuge nur für das Messen: Comunica (dynamisch, erst wenn gemessen wird) und das wasm des Viewers, einmal je Worker. */
let messWerkzeuge: Promise<{ engine: unknown; wasm: unknown; geo3dSha256: string }> | undefined;
function ladeMessWerkzeuge(geo3dTtl: string): NonNullable<typeof messWerkzeuge> {
  messWerkzeuge ??= (async () => {
    const [{ comunicaFuerMessen }] = await Promise.all([import('@/lib/baurecht-kern/comunicaMessen'), initWasm()]);
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(geo3dTtl));
    return { engine: comunicaFuerMessen(), wasm: IfcWasm, geo3dSha256: [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('') };
  })();
  messWerkzeuge.catch(() => { messWerkzeuge = undefined; });
  return messWerkzeuge;
}

const scope = self as unknown as { postMessage(m: BaurechtWorkerAntwort): void; onmessage: ((e: MessageEvent<BaurechtWorkerAnfrage>) => void) | null };
const wartetTerrain = new Map<number, { ok: (t: string) => void; nein: (e: Error) => void }>();
let terrainNr = 0;
const wartetNachbarn = new Map<number, { ok: (a: NachbarDaten) => void; nein: (e: Error) => void }>();

scope.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'terrain') {
    const w = wartetTerrain.get(m.id);
    wartetTerrain.delete(m.id);
    if (w) { if (m.tin !== undefined) w.ok(m.tin); else w.nein(new Error(m.fehler ?? 'kein Terrain')); }
    return;
  }
  if (m.type === 'nachbarn') {
    const w = wartetNachbarn.get(m.id);
    wartetNachbarn.delete(m.id);
    if (w) { if (m.antwort) w.ok(m.antwort); else w.nein(new Error(m.fehler ?? 'keine Nachbargebäude')); }
    return;
  }
  try {
    const t0 = performance.now();
    const w = await ladeWerkzeuge();
    const { mitTerrain, mitNachbarn, netze, ...daten } = m.kontext;
    const { dateien, erlasse, geo3d: geo3dTtl } = await ladeOntologie();
    const mw = netze ? await ladeMessWerkzeuge(geo3dTtl) : undefined;
    const t1 = performance.now();
    const kontext: Kontext = {
      ...daten,
      ifclite: { ...parser, RelationshipType },
      rdf: { fabrik: N3.DataFactory, Store: N3.Store },
      werkzeuge: w,
      ontologie: dateien,
      erlasse,
      ...(mw && netze ? { wasm: mw.wasm, messen: { engine: mw.engine, ox, geo3dTtl, netze: async () => netze } } : {}),
      ...(mitTerrain ? {
        terrain: (umrisse: string[]) => new Promise<string>((ok, nein) => {
          const id = ++terrainNr;
          wartetTerrain.set(id, { ok, nein });
          scope.postMessage({ type: 'terrain', id, auftrag: m.id, umrisse });
        }),
      } : {}),
      ...(mitNachbarn ? {
        nachbarn: (umrisse: string[]) => new Promise<NachbarDaten>((ok, nein) => {
          const id = ++terrainNr;
          wartetNachbarn.set(id, { ok, nein });
          scope.postMessage({ type: 'nachbarn', id, auftrag: m.id, umrisse });
        }),
      } : {}),
    };
    // TS.V10: with the graphs, only to read the values the feedback shows (lib/baurecht-kern/darstellung.ts); the graphs stay
    // here, the paket goes out without them, as before.
    const { graph, ...paket } = await kern.pruefe(new Uint8Array(m.bytes), kontext, { mitGraph: true });
    const pruefe_ms = performance.now() - t1;
    // Die Breite der Dachaufbauten steht nur im Messgraphen, nicht im Regelgraphen: von dort dazulesen (nur dieses Mass).
    const messQuads = (graph as { messen?: Parameters<typeof darstellungAusQuads>[0] extends Iterable<infer Q> ? Q[] : never } | undefined)?.messen ?? [];
    const breiten = messQuads.filter((q) => q.predicate.value.endsWith('#dachaufbautenBreite'));
    const breitenKnoten = new Set(breiten.map((q) => q.object.value));
    const darstellung = graph?.regeln ? darstellungAusQuads([...graph.regeln.getQuads(null, null, null, null), ...breiten, ...messQuads.filter((q) => breitenKnoten.has(q.subject.value) || /#(ugAusragungMittel|strassenLinie|gewaesserraumMessflaeche|grenzUeberschreitung(Flaeche)?|(waldabstandslinie|gewaesserabstandslinie)(Sperrflaeche|Anzeige))$/.test(q.predicate.value))]) : undefined;
    scope.postMessage({ type: 'ergebnis', id: m.id, paket, zeiten: { laden_ms: t1 - t0, pruefe_ms }, geo3dSha256: mw?.geo3dSha256, darstellung });
  } catch (err) {
    scope.postMessage({ type: 'fehler', id: m.id, fehler: err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err) });
  }
};

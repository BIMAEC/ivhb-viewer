/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V: Hauptthread-Seite von workers/baurecht.worker.ts. Ein Worker für die Sitzung (Comunica und SHACL einmal laden, rund 2 s);
 * je Klick eine Anfrage. Die IFC-Bytes kopiert der Aufrufer (einmal) (der geladene Store behält seine), das Terrain beantwortet der Rückruf
 * `terrain` hier im Hauptthread (Netz: STAC), damit der Worker ohne Netz bleibt.
 */

import type { Pruefpaket } from '@pruefung/baurecht';
import type { BaurechtWorkerAnfrage, BaurechtWorkerAntwort, KontextDaten, NachbarDaten } from '@/workers/baurecht.worker';
import type { KernDarstellung } from './darstellung';

export type { KontextDaten };
export interface WorkerErgebnis { paket: Pruefpaket; zeiten: { laden_ms: number; pruefe_ms: number; gesamt_ms: number }; geo3dSha256?: string; darstellung?: KernDarstellung }

/** Länger als eine Prüfung je dauern sollte (Median 3,8 s, CLI); danach gilt der Worker als weg. */
export const BAURECHT_TIMEOUT_MS = 300_000;

let worker: Worker | undefined;
let nr = 0;
const offen = new Map<number, { ok: (e: WorkerErgebnis) => void; nein: (e: Error) => void; t0: number; terrain?: (u: string[]) => Promise<string>;
  nachbarn?: (u: string[]) => Promise<NachbarDaten> }>();

function holeWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('../../workers/baurecht.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<BaurechtWorkerAntwort>) => {
    const m = e.data;
    if (m.type === 'terrain') {
      const anfrage = offen.get(m.auftrag);
      const antwort = (x: Omit<Extract<BaurechtWorkerAnfrage, { type: 'terrain' }>, 'type' | 'id'>) =>
        w.postMessage({ type: 'terrain', id: m.id, ...x } satisfies BaurechtWorkerAnfrage);
      if (!anfrage?.terrain) { antwort({ fehler: 'kein Terrain-Rückruf' }); return; }
      anfrage.terrain(m.umrisse).then((tin) => antwort({ tin }), (err: unknown) => antwort({ fehler: err instanceof Error ? err.message : String(err) }));
      return;
    }
    if (m.type === 'nachbarn') {   // K1b: die Nachbargebäude zu den Umrissen der Baukörper, hier im Hauptthread (Netz)
      const anfrage = offen.get(m.auftrag);
      const antwort = (x: Omit<Extract<BaurechtWorkerAnfrage, { type: 'nachbarn' }>, 'type' | 'id'>) =>
        w.postMessage({ type: 'nachbarn', id: m.id, ...x } satisfies BaurechtWorkerAnfrage);
      if (!anfrage?.nachbarn) { antwort({ fehler: 'kein Nachbarn-Rückruf' }); return; }
      anfrage.nachbarn(m.umrisse).then((a) => antwort({ antwort: a }), (err: unknown) => antwort({ fehler: err instanceof Error ? err.message : String(err) }));
      return;
    }
    const a = offen.get(m.id);
    if (!a) return;
    offen.delete(m.id);
    if (m.type === 'fehler') {
      // TS.V11c: nach einem Fehler ist der Zustand des Workers (geladene Werkzeuge, WASM) nicht mehr sicher; ein Fehler blieb sonst
      // bis zum Neuladen der Seite bei jeder Prüfung («Offset is outside the bounds of the DataView»). Der nächste Auftrag startet
      // darum einen neuen Worker. Der volle Stack geht in die Konsole (die Anzeige nimmt nur die erste Zeile).
      console.error('[Prüf-Worker]', m.fehler);
      if (worker === w && offen.size === 0) { w.terminate(); worker = undefined; }
      a.nein(new Error(m.fehler));
    }
    else a.ok({ paket: m.paket, zeiten: { ...m.zeiten, gesamt_ms: performance.now() - a.t0 }, geo3dSha256: m.geo3dSha256, darstellung: m.darstellung });
  };
  w.onerror = (e) => beendeWorker(`Prüf-Worker: ${e.message || 'Fehler beim Laden'}`);
  w.onmessageerror = () => beendeWorker('Prüf-Worker: Nachricht nicht lesbar');
  worker = w;
  return w;
}

/** Beendet den Worker und lehnt alle offenen Aufträge ab; der nächste Klick startet einen neuen (Werkzeuge neu laden). */
function beendeWorker(grund: string): void {
  worker?.terminate();
  worker = undefined;
  const alle = [...offen.values()];
  offen.clear();
  for (const a of alle) a.nein(new Error(grund));
}

/** Prüft die Bytes eines geladenen Modells mit dem Kern im Worker. */
export function pruefeImWorker(bytesKopie: Uint8Array, kontext: KontextDaten, terrain?: (umrisse: string[]) => Promise<string>,
  zeitlimitMs = BAURECHT_TIMEOUT_MS, nachbarn?: (umrisse: string[]) => Promise<NachbarDaten>): Promise<WorkerErgebnis> {
  const w = holeWorker();
  const id = ++nr;
  // Der Aufrufer gibt eine eigene Kopie (der Store behält seine Bytes); sie wird übertragen, nicht nochmals kopiert.
  const ganz = bytesKopie.byteOffset === 0 && bytesKopie.byteLength === bytesKopie.buffer.byteLength && bytesKopie.buffer instanceof ArrayBuffer;
  const bytes = ganz ? bytesKopie.buffer as ArrayBuffer : bytesKopie.slice().buffer;
  return new Promise((ok, nein) => {
    // Nach dem Zeitlimit wird der Worker beendet: ein hängender Auftrag (etwa das Terrain) blockiert so keinen späteren.
    // Nur, wenn dieser Auftrag noch offen ist und sein Worker noch läuft; das beendet auch andere offene Aufträge dieses Workers
    // (heute höchstens einer: der Knopf sperrt, solange eine Prüfung läuft).
    const timer = setTimeout(() => { if (offen.has(id) && worker === w) beendeWorker('Prüf-Worker antwortet nicht (Zeitlimit)'); }, zeitlimitMs);
    offen.set(id, {
      ok: (e) => { clearTimeout(timer); ok(e); },
      nein: (e) => { clearTimeout(timer); nein(e); },
      t0: performance.now(),
      terrain,
      nachbarn,
    });
    // Netze (Kopie des Aufrufers) werden übertragen wie die Bytes
    const netzPuffer = (kontext.netze?.netze ?? []).flatMap((n) => [n.positions.buffer, n.indices.buffer]) as ArrayBuffer[];
    w.postMessage({ type: 'pruefe', id, bytes, kontext: { ...kontext, mitTerrain: !!terrain, mitNachbarn: !!nachbarn } } satisfies BaurechtWorkerAnfrage, [bytes, ...new Set(netzPuffer)]);
  });
}

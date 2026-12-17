/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V2: Ablauf von pruefeImWorker mit einem Stub-Worker (kein Kern, kein Netz): Ergebnis, Terrain-Rückruf je Auftrag,
 * Fehler, Zeitlimit beendet den Worker und der nächste Auftrag startet einen neuen, Ladefehler lehnt alle offenen ab.
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pruefeImWorker } from './pruefeImWorker';

type Nachricht = { type: string; id: number; [k: string]: unknown };
type Verhalten = (w: StubWorker, m: Nachricht) => void;

let verhalten: Verhalten = () => {};
const erzeugt: StubWorker[] = [];

class StubWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  beendet = false;
  erhalten: Nachricht[] = [];
  constructor() { erzeugt.push(this); }
  postMessage(m: Nachricht) { this.erhalten.push(m); queueMicrotask(() => verhalten(this, m)); }
  sende(data: unknown) { setTimeout(() => { if (!this.beendet) this.onmessage?.({ data }); }, 0); }
  terminate() { this.beendet = true; }
}

const PAKET = { kopf: {}, urteile: [{ mass: 'x', fokus: 'urn:f' }], r3: [], hinweise: [], zustaende: [], schritte: {}, offen: [] };
const ZEITEN = { laden_ms: 1, pruefe_ms: 2 };
const echterWorker = (globalThis as { Worker?: unknown }).Worker;

beforeEach(() => { (globalThis as { Worker?: unknown }).Worker = StubWorker; verhalten = () => {}; });
afterEach(() => { (globalThis as { Worker?: unknown }).Worker = echterWorker; });

describe('pruefeImWorker', () => {
  it('Ergebnis: Paket und Zeiten; die Kopie der Bytes wird übertragen (nicht nochmals kopiert)', async () => {
    verhalten = (w, m) => { if (m.type === 'pruefe') w.sende({ type: 'ergebnis', id: m.id, paket: PAKET, zeiten: ZEITEN }); };
    const kopie = new Uint8Array([1, 2, 3]);
    const e = await pruefeImWorker(kopie, { modell: 'm' });
    assert.deepEqual(e.paket, PAKET);
    assert.equal(e.zeiten.laden_ms, 1);
    assert.ok(e.zeiten.gesamt_ms >= 0);
    const m = erzeugt.at(-1)!.erhalten.at(-1)!;
    assert.equal((m.kontext as { mitTerrain: boolean }).mitTerrain, false);
    assert.equal((m.bytes as ArrayBuffer).byteLength, 3);
  });

  it('Terrain: die Anfrage des Workers geht an den Rückruf des richtigen Auftrags, die Antwort zurück', async () => {
    verhalten = (w, m) => {
      if (m.type === 'pruefe') w.sende({ type: 'terrain', id: 41, auftrag: m.id, umrisse: ['POLYGON ((0 0, 1 0, 1 1, 0 0))'] });
      if (m.type === 'terrain') w.sende({ type: 'ergebnis', id: w.erhalten[w.erhalten.length - 2].id, paket: { ...PAKET, offen: [String(m.tin)] }, zeiten: ZEITEN });
    };
    const gefragt: string[][] = [];
    const e = await pruefeImWorker(new Uint8Array(1), {}, async (u) => { gefragt.push(u); return 'TIN Z EMPTY'; });
    assert.equal(gefragt.length, 1);
    assert.deepEqual(e.paket.offen, ['TIN Z EMPTY']);
    const antwort = erzeugt.at(-1)!.erhalten.find((x) => x.type === 'terrain')!;
    assert.equal(antwort.id, 41);
  });

  it('K1b Nachbarn: die Anfrage des Workers mit den Umrissen geht an den Rückruf, die Antwort (avGebaeude, leer) zurück', async () => {
    verhalten = (w, m) => {
      if (m.type === 'pruefe') w.sende({ type: 'nachbarn', id: 42, auftrag: m.id, umrisse: ['POLYGON ((0 0, 1 0, 1 1, 0 0))'] });
      if (m.type === 'nachbarn') {
        const a = m.antwort as { avGebaeude: unknown[]; leer?: boolean };
        w.sende({ type: 'ergebnis', id: w.erhalten[w.erhalten.length - 2].id, paket: { ...PAKET, offen: [`${a.avGebaeude.length} ${a.leer}`] }, zeiten: ZEITEN });
      }
    };
    const gefragt: string[][] = [];
    const e = await pruefeImWorker(new Uint8Array(1), {}, undefined, undefined, async (u) => { gefragt.push(u); return { avGebaeude: [], leer: true }; });
    assert.deepEqual(gefragt, [['POLYGON ((0 0, 1 0, 1 1, 0 0))']]);
    assert.deepEqual(e.paket.offen, ['0 true']);
    const w = erzeugt.at(-1)!;
    assert.equal((w.erhalten.filter((x) => x.type === 'pruefe').at(-1)!.kontext as { mitNachbarn: boolean }).mitNachbarn, true);
    assert.equal(w.erhalten.filter((x) => x.type === 'nachbarn').at(-1)!.id, 42);
  });

  it('Terrain-Fehler geht als fehler an den Worker', async () => {
    verhalten = (w, m) => {
      if (m.type === 'pruefe') w.sende({ type: 'terrain', id: 7, auftrag: m.id, umrisse: [] });
      if (m.type === 'terrain') w.sende({ type: 'fehler', id: w.erhalten[w.erhalten.length - 2].id, fehler: `Terrain: ${String(m.fehler)}` });
    };
    await assert.rejects(pruefeImWorker(new Uint8Array(1), {}, async () => { throw new Error('kein STAC'); }), /Terrain: kein STAC/);
  });

  it('fehler des Workers lehnt den Auftrag ab', async () => {
    verhalten = (w, m) => { if (m.type === 'pruefe') w.sende({ type: 'fehler', id: m.id, fehler: 'Kern: kaputt\nstack' }); };
    await assert.rejects(pruefeImWorker(new Uint8Array(1), {}), /Kern: kaputt/);
  });

  it('Zeitlimit: Worker beendet, der nächste Auftrag startet einen neuen Worker', async () => {
    // (der Test davor kann den Worker schon beendet haben: gezählt wird ab dem Zeitlimit)
    verhalten = () => {};   // antwortet nie
    await assert.rejects(pruefeImWorker(new Uint8Array(1), {}, undefined, 20), /Zeitlimit/);
    assert.ok(erzeugt.at(-1)!.beendet);
    const vorher = erzeugt.length;
    verhalten = (w, m) => { if (m.type === 'pruefe') w.sende({ type: 'ergebnis', id: m.id, paket: PAKET, zeiten: ZEITEN }); };
    await pruefeImWorker(new Uint8Array(1), {});
    assert.equal(erzeugt.length, vorher + 1);
    assert.equal(erzeugt.at(-1)!.beendet, false);
  });

  it('Ladefehler (onerror) lehnt alle offenen Aufträge ab und beendet den Worker', async () => {
    verhalten = () => {};
    const a = pruefeImWorker(new Uint8Array(1), {});
    const b = pruefeImWorker(new Uint8Array(1), {});
    const w = erzeugt.at(-1)!;
    w.onerror?.({ message: 'oxigraph nicht ladbar' });
    await assert.rejects(a, /oxigraph nicht ladbar/);
    await assert.rejects(b, /oxigraph nicht ladbar/);
    assert.ok(w.beendet);
  });
  it('TS.V11c: nach einem fehler wird der Worker beendet, der nächste Auftrag bekommt einen neuen', async () => {
    verhalten = (w, m) => { if (m.type === 'pruefe') w.sende({ type: 'fehler', id: m.id, fehler: 'Offset is outside the bounds of the DataView' }); };
    const vorher = erzeugt.length;
    await assert.rejects(pruefeImWorker(new Uint8Array(1), {}), /DataView/);
    const erster = erzeugt.at(-1)!;
    assert.equal(erster.beendet, true);
    verhalten = (w, m) => { if (m.type === 'pruefe') w.sende({ type: 'ergebnis', id: m.id, paket: PAKET, zeiten: ZEITEN }); };
    const e = await pruefeImWorker(new Uint8Array(1), {});
    assert.deepEqual(e.paket, PAKET);
    assert.notEqual(erzeugt.at(-1), erster);
    assert.ok(erzeugt.length >= vorher + 2);
  });
});

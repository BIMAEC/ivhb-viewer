/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UMG.3: Kasten des Anzeige-Geländes, Umwandlung der LTplus-Schichten und die Fehlerfälle (ohne Netz). */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SiteContextLayer } from '@ifc-lite/site-context';
import { anteil, anzeigeKasten, aufErsetztem, gebaeudeAus, gelaendeAus, grundriss, ladeUmgebung, ueberlappung, type Pt } from './umgebungLtplus';

const quadrat = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const schicht = (kind: 'terrain' | 'buildings', features: unknown[]): SiteContextLayer =>
  ({ kind, features, attribution: [], issues: [], complete: true }) as unknown as SiteContextLayer;
/** Quader als LTplus-Gebäude: Grundriss s × s, Höhe h */
const quader = (x: number, y: number, s: number, h: number) => ({
  name: 'Haus', origin: [x, y, 500], attributes: {},
  mesh: {
    positions: new Float32Array([0, 0, 0, s, 0, 0, s, s, 0, 0, s, 0, 0, 0, h, s, 0, h, s, s, h, 0, s, h]), normals: new Float32Array(24),
    indices: new Uint32Array([4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4]), parts: [{ name: 'roof', firstIndex: 0, indexCount: 6 }, { name: 'wall', firstIndex: 6, indexCount: 6 }],
  },
});

describe('Umgebung aus LTplus (UMG.3)', () => {
  it('Ersatzbau (ERS.1): ein 3D-Gebäude auf einem weggelassenen AV-Gebäude wird nicht gezeichnet, ein anderes schon', () => {
    const [auf, daneben] = gebaeudeAus(schicht('buildings', [quader(10, 10, 10, 8), quader(50, 10, 10, 8)])).map(grundriss);
    const ersetzt = [quadrat(9, 9, 12)];   // AV-Umriss um das erste Haus
    assert.equal(aufErsetztem(auf, ersetzt), true);
    assert.equal(aufErsetztem(daneben, ersetzt), false);
    assert.equal(aufErsetztem(auf, undefined), false);
    assert.equal(aufErsetztem(auf, []), false);
  });

  it('David 17.12.: Ausschnitt = eigene Parzelle ± 15 m und normale Nachbarn ganz; Strassen- und Grossparzellen bestimmen ihn nicht', () => {
    assert.deepEqual(anzeigeKasten([quadrat(100, 100, 20)], []), [85, 85, 135, 135]);
    assert.deepEqual(anzeigeKasten([quadrat(100, 100, 20)], [quadrat(130, 90, 20)]), [85, 85, 155, 135]);
    const strasse: Array<[number, number]> = [[0, 122], [500, 122], [500, 130], [0, 130]];
    assert.deepEqual(anzeigeKasten([quadrat(100, 100, 20)], [strasse, quadrat(130, 90, 200)]), [85, 85, 135, 135]);
    assert.equal(anzeigeKasten([], []), undefined);
  });

  it('Gelände: Kacheln zu einem Netz in LV95, ohne die Schürze', () => {
    const teil = (x: number, part: string) => ({ origin: [2708000 + x, 1260000, 480], attributes: { part }, mesh: { positions: new Float32Array([0, 0, 1, 1, 0, 2, 0, 1, 3]), indices: new Uint32Array([0, 1, 2]) } });
    const g = gelaendeAus(schicht('terrain', [teil(0, 'surface'), teil(1, 'surface'), teil(2, 'skirt')]))!;
    assert.deepEqual([...g.indices], [0, 1, 2, 3, 4, 5]);
    assert.deepEqual([...g.punkte.subarray(9, 12)], [2708001, 1260000, 481]);
    assert.equal(gelaendeAus(schicht('terrain', [])), undefined);
  });

  it('Gebäude: Dach und Wand getrennt, Grundriss, Anteil in der Parzelle, Überlappung an der kleineren Fläche', () => {
    const [h] = gebaeudeAus(schicht('buildings', [quader(10, 10, 10, 8)]));
    assert.deepEqual([h.dach.length, h.wand.length], [6, 6]);
    const u = grundriss(h);
    assert.ok(Math.abs(anteil(u, quadrat(0, 0, 15)) - 0.25) < 1e-9);
    assert.equal(anteil(u, quadrat(0, 0, 50)), 1);
    assert.equal(anteil(u, quadrat(50, 50, 5)), 0);
    assert.equal(ueberlappung(u, quadrat(12, 12, 2)), 1);
  });

  it('Netzfehler: kein Wurf, je Schicht ein Hinweis', async () => {
    const aus = await ladeUmgebung([2708000, 1260000, 2708100, 1260100], new AbortController().signal,
      { fetch: async () => { throw new Error('kein Netz im Test'); }, draco: async () => '' });
    assert.deepEqual([aus.gelaende, aus.gebaeude], [undefined, undefined]);
    assert.equal(aus.hinweise.length, 2);
    assert.match(aus.hinweise[0], /^Anzeige: nur kleines Gelände, swissALTI3D nicht geladen/);
    assert.match(aus.hinweise[1], /^Anzeige: Nachbargebäude ohne Dachform, swissBUILDINGS3D nicht geladen/);
  });

  it('Zeit abgelaufen: Hinweis; Abbruch von aussen: wirft', async () => {
    const haengt: typeof fetch = (_u, init) => new Promise((_, nein) => { init?.signal?.addEventListener('abort', () => nein(init.signal!.reason)); });
    const aus = await ladeUmgebung([2708000, 1260000, 2708100, 1260100], new AbortController().signal, { fetch: haengt, draco: async () => '', timeout_ms: 50 });
    assert.ok(aus.hinweise.every((h) => h.endsWith('(Zeit abgelaufen)')), aus.hinweise.join('\n'));
    const ab = new AbortController();
    const p = ladeUmgebung([2708000, 1260000, 2708100, 1260100], ab.signal, { fetch: haengt, draco: async () => '' });
    setTimeout(() => ab.abort(), 20);
    await assert.rejects(p);
  });
});

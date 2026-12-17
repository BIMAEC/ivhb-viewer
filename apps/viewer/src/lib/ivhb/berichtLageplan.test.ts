/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lageDaten, lageplanAlsSvg, type LageDaten } from './berichtLageplan';
import type { IvhbKapitel } from './ivhbGliederung';
import type { KernLauf } from '@/lib/baurecht-kern/paket';

describe('Lageplan im Prüfbericht (PDF.1)', () => {
  it('Lageplan: Etiketten mit weissem Hintergrund überlappen nicht', () => {
    const d: LageDaten = {
      parzelle: [[0, 0], [40, 0], [40, 40], [0, 40]], baulinien: [], streifen: [],
      fassaden: [{ von: [15, 15], nach: [25, 15] }, { von: [25, 15], nach: [25, 25] }, { von: [25, 25], nach: [15, 25] }, { von: [15, 25], nach: [15, 15] }],
      linien: [0, 1, 2, 3].map((i) => ({ von: [15, 15 + i * 0.5] as [number, number], nach: [0, 15 + i * 0.5] as [number, number], text: `${i},00 m (min 4,00 m)`, verletzt: i === 0 })),
    };
    const svg = lageplanAlsSvg(d);
    // K11: Beschriftung mit Wert oder, ohne Platz, eine Nummer (Kreis) und der Wert in der Liste unter dem Plan
    const rects = [...svg.matchAll(/<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="(\d+)" fill="#fff" stroke="(?:#000|none)"/g)].map((m) => m.slice(1).map(Number));
    const kreise = [...svg.matchAll(/<circle cx="([\d.-]+)" cy="([\d.-]+)" r="8.5"/g)].map((m) => [Number(m[1]) - 8.5, Number(m[2]) - 8.5, 17, 17]);
    assert.equal(rects.length + kreise.length, 4);
    for (const k of kreise.keys()) assert.ok(svg.includes(`>${k + 1}: `), `Liste ${k + 1}`);
    rects.push(...kreise);
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const [a, b] = [rects[i]!, rects[j]!];
      const ueber = a[0]! < b[0]! + b[2]! && b[0]! < a[0]! + a[2]! && a[1]! < b[1]! + b[3]! && b[1]! < a[1]! + a[3]!;
      assert.ok(!ueber, `${i} und ${j} überlappen`);
    }
  });

  it('K11: je Grenze eine Linie, höchstens ein Gebäudeabstand, keine grauen Linien', () => {
    const ml = (von: [number, number], nach: [number, number], laenge: number, ok: boolean, fokus = '1:seite:1') => ({ von, nach, laenge, ok, soll: 4, fokus });
    const kapitel = [{ nr: '7', titel: 'Abstände', urteil: 'ok', punkte: [
      { nr: '7.1', titel: 'Grenzabstand', urteil: 'ok', messlinien: [ml([15, 15], [0, 15], 15, true), ml([15, 20], [0, 20], 14, true, '1:seite:2'), ml([25, 20], [40, 20], 15, true)] },
      { nr: '7.2', titel: 'Gebäudeabstand', urteil: 'ok', messlinien: [ml([20, 25], [20, 60], 35, true), ml([20, 15], [20, -10], 25, true)] },
    ] }] as unknown as IvhbKapitel[];
    const lauf = { parzelle: [[0, 0], [40, 0], [40, 40], [0, 40]], baulinien: [], darstellung: { seiten: [{ fokus: '1:seite:1', von: [15, 15], nach: [25, 15] }], grenzLinien: [{ fokus: '1:seite:3', von: [20, 25], nach: [20, 40] }] } } as unknown as KernLauf;
    const d = lageDaten(kapitel, lauf)!;
    assert.deepEqual(d.linien.filter((l) => !l.gebaeude).map((l) => l.text).sort(), ['14,00 m (min 4,00 m)', '15,00 m (min 4,00 m)']);
    assert.deepEqual(d.linien.filter((l) => l.gebaeude).map((l) => l.text), ['Gebäudeabstand 25,00 m (min 4,00 m)']);
    assert.ok(d.linien.every((l) => !l.grau));
  });
});

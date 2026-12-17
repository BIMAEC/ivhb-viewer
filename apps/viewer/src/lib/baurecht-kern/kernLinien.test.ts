/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { indexTerrain } from '@/lib/geo/drape-lines';
import { fokusName, hebeAufBauteile, istDachaufbauFlaeche, lageText, legeKernLinien, teilText, saeulen, type VorbereiteteLinien } from './kernLinien';

/** A slope over 0..10 × 0..10 (plan x, z of the viewer): height = 400 + 0.1·x. drape-lines: x, plan, height. */
const hang = { tin: indexTerrain(Float64Array.from([0, 0, 400, 10, 0, 401, 10, 10, 401, 0, 0, 400, 10, 10, 401, 0, 10, 400])) };
const nah = (a: number, b: number) => Math.abs(a - b) < 1e-9;

const vor = (): VorbereiteteLinien => ({
  // a Grenzabstand without height, one end outside the TIN; a lotrechte line with heights
  linien: [
    { von: { x: 2, z: 5 }, bis: { x: 12, z: 5 }, l: { fokus: 'A', laenge: 10, soll: 4, ok: false } },
    { von: { x: 5, z: 5, y: 401 }, bis: { x: 5, z: 5, y: 407 }, l: { fokus: 'B', laenge: 6, ok: true } },
  ],
  // an area on the slope: corners at x = 1 and x = 9
  flaechen: [{ ringe: [[{ x: 1, z: 1 }, { x: 9, z: 1 }, { x: 9, z: 9 }, { x: 1, z: 9 }]], f: { wert: 80, einheit: 'm²', ok: true } }],
  // two Seiten of one Urteil: the value once
  orte: [
    { von: { x: 1, z: 1 }, bis: { x: 1, z: 2 }, o: { fokus: 'C', seite: 's1', ok: true, text: '0 %' } },
    { von: { x: 2, z: 1 }, bis: { x: 2, z: 2 }, o: { fokus: 'C', seite: 's2', ok: true, text: '0 %' } },
  ],
});

describe('DAR.2b legeKernLinien: where the points of the kern lie', () => {
  it('lays points without a height on the terrain, the rest on ±0.00, and counts both', () => {
    const g = legeKernLinien(vor(), 'grenzabstand', hang, -0.95);
    assert.equal(g.nLinien, 2); assert.equal(g.nFlaechen, 1); assert.equal(g.nOrte, 2);
    const [a] = g.liste;
    assert.ok(nah(a.von.y, 400.25));      // TIN 400.2 + 5 cm
    assert.equal(a.bis.y, -0.95);         // outside the TIN: ±0.00 (y)
    assert.equal(a.soll, 4); assert.equal(a.verletzt, true);
    // 2 line ends, 4 area corners, 4 place ends without height; one outside
    assert.equal(g.aufGelaende, 9); assert.equal(g.aufNull, 1);
  });
  it('keeps the points that have a height (lotrechte lines)', () => {
    const b = legeKernLinien(vor(), 'x', hang, 0).liste[1];
    assert.deepEqual([b.von.y, b.bis.y], [401, 407]);
  });
  it('puts the label of an area at the middle of its outer ring, at the mean height', () => {
    const f = legeKernLinien(vor(), 'x', hang, 0).liste[2];
    assert.equal(f.nurText, true);
    assert.ok(nah(f.von.x, 5) && nah(f.von.z, 5));
    assert.ok(nah(f.von.y, 400.55));      // (400.15 + 400.95) / 2
    assert.equal(f.ringe?.[0].length, 4);
  });
  it('falls back to y without terrain, and skips areas with fewer than 3 points', () => {
    const v = vor();
    v.flaechen[0].ringe[0] = v.flaechen[0].ringe[0].slice(0, 2);
    const g = legeKernLinien(v, 'x', undefined, -0.95);
    assert.equal(g.nFlaechen, 0);
    assert.ok(g.liste.filter((l) => !l.nurText).every((l) => l.key.startsWith('x-1') || (l.von.y === -0.95 && l.bis.y === -0.95)));
    assert.equal(g.aufGelaende, 0); assert.equal(g.aufNull, 6);
  });
  it('writes the value of a place once per Urteil', () => {
    const o = legeKernLinien(vor(), 'x', hang, 0).liste.filter((l) => l.gestrichelt);
    assert.deepEqual(o.map((l) => l.text), ['0 %', '']);
  });
  it('says where the points lie', () => {
    assert.equal(lageText({ aufGelaende: 0, aufNull: 0 }, true), '');
    assert.equal(lageText({ aufGelaende: 3, aufNull: 0 }, true), ' Die Punkte ohne Höhe liegen auf dem Gelände.');
    assert.match(lageText({ aufGelaende: 9, aufNull: 1 }, true), /9 von 10 Punkten/);
    assert.match(lageText({ aufGelaende: 0, aufNull: 4 }, false), /Ohne Gelände/);
  });
});

describe('DAR.4 Beschriftungen der Kernlinien', () => {
  it('two Seiten on one line (Gebäudeabstand from the same corner) carry no side number (UI.1); other lines stay as they were', () => {
    const v = vor();
    v.linien.push(
      { von: { x: 1, z: 1 }, bis: { x: 1, z: 9 }, l: { fokus: '1:seite:1', laenge: 8.68, soll: 13.5, ok: false } },
      { von: { x: 1, z: 9.005 }, bis: { x: 1, z: 1 }, l: { fokus: '1:seite:2', laenge: 8.68, soll: 8.5, ok: true } },
    );
    const l = legeKernLinien(v, 'x', hang, 0).liste.filter((x) => !x.nurText && !x.gestrichelt);
    assert.deepEqual(l.map((x) => x.name), [undefined, undefined, undefined, undefined]);
  });
  it('a line on another of the same Urteil gets no name; a text of its own stays as it is', () => {
    const v = vor();
    v.linien = [
      { von: { x: 1, z: 1 }, bis: { x: 1, z: 9 }, l: { fokus: '1:seite:3', laenge: 8, ok: true, text: 'Überschreitung 0' } },
      { von: { x: 1, z: 1 }, bis: { x: 1, z: 9 }, l: { fokus: '1:seite:4', laenge: 8, ok: true } },
      { von: { x: 5, z: 1 }, bis: { x: 5, z: 9 }, l: { fokus: 'A', laenge: 8, ok: true } },
      { von: { x: 5, z: 1 }, bis: { x: 5, z: 9 }, l: { fokus: 'A', laenge: 8, ok: true } },
    ];
    const l = legeKernLinien(v, 'x', hang, 0).liste.filter((x) => !x.nurText && !x.gestrichelt);
    assert.deepEqual(l.map((x) => [x.name, x.text]), [[undefined, 'Überschreitung 0'], [undefined, undefined], [undefined, undefined], [undefined, undefined]]);
  });
  it('fokusName', () => {
    assert.equal(fokusName('1:seite:12'), 'Seite 12');
    assert.equal(fokusName('urn:za:x:parzelle'), 'urn:za:x:parzelle');
  });
  it('DAR.9: a Teil of the Bauvolumen shows only its Volumen from the Paket, no Grundfläche', () => {
    assert.equal(teilText({ wert: 126.857, einheit: 'm³', flaeche: 16.27 }), 'Volumen 126,9 m³');
    assert.equal(teilText({ wert: 126.857, einheit: 'm³' }), 'Volumen 126,9 m³');
    assert.equal(teilText({ wert: 40.5, einheit: 'm²', flaeche: 40.5 }), undefined);
    const v = vor();
    v.flaechen.push({ ringe: v.flaechen[0].ringe, f: { wert: 126.857, einheit: 'm³', flaeche: 16.27, ok: true } });
    const f = legeKernLinien(v, 'x', hang, 0).liste.filter((x) => x.nurText);
    assert.deepEqual(f.map((x) => [x.text, x.mass, x.einheit]), [[undefined, 80, 'm²'], ['Volumen 126,9 m³', 126.857, 'm³']]);
  });
  it('DAR.9: a body: a column under each ring of the Deckfläche down to the Terrainschnitt; label «Volumen … m³» in its middle', () => {
    const deck = [{ x: 0, z: 0, y: 6 }, { x: 2, z: 0, y: 6 }, { x: 2, z: 1, y: 6 }, { x: 0, z: 1, y: 6 }, { x: 0, z: 0, y: 6 }];
    const boden = [{ x: 0, z: 0, y: 0 }, { x: 2, z: 0, y: 0.5 }, { x: 2, z: 1, y: 0.5 }, { x: 0, z: 1, y: 0 }, { x: 0, z: 0, y: 0 }];
    const v: VorbereiteteLinien = { linien: [], orte: [], flaechen: [{ ringe: [deck, boden], f: { wert: 9.5, einheit: 'm³', koerper: true, deckRinge: 1, ok: false } }] };
    const [k] = legeKernLinien(v, 'x', hang, 0).liste;
    assert.equal(k.text, 'Volumen 9,5 m³');
    assert.equal(k.koerper, true);
    // one column: the 4 corners on top and the same corners down on the Terrainschnitt there
    assert.equal(k.ringe?.length, 1);
    assert.deepEqual(k.ringe?.[0].map((p) => p.y), [6, 6, 6, 6, 0, 0.5, 0.5, 0]);
    assert.ok(k.von.y > 0 && k.von.y < 6);
    assert.deepEqual(saeulen([deck], []).map((r) => r.map((p) => p.y)), [[6, 6, 6, 6, 6, 6, 6, 6]]);
  });
});

describe('hebeAufBauteile (KOR.4: Dachaufbauten-Fläche auf dem Dach, nicht auf dem Gelände)', () => {
  const ring = [[{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 2 }, { x: 0, z: 2 }]];
  // ein Bauteil über der Fläche (oben bei y = 7), eines daneben (höher, zählt nicht), eine Site darüber (zählt nicht)
  const meshes = [
    { ifcType: 'IfcWall', positions: [0.5, 3, 1, 0.5, 7, 1] },
    { ifcType: 'IfcRoof', positions: [5, 9, 5] },
    { ifcType: 'IfcSite', positions: [0.5, 20, 1] },
  ];
  it('legt die Ringe knapp über den höchsten Punkt der Bauteile im Rechteck', () => {
    const r = hebeAufBauteile(ring, meshes, new Set(['IfcSite']));
    assert.ok(r[0].every((q) => Math.abs((q.y ?? 0) - 7.05) < 1e-9));
  });
  it('lässt Ringe mit Höhe und Ringe ohne Bauteil darüber, wie sie sind', () => {
    const mitHoehe = [[{ x: 0, z: 0, y: 1 }, { x: 1, z: 0, y: 1 }, { x: 1, z: 2, y: 1 }]];
    assert.equal(hebeAufBauteile(mitHoehe, meshes), mitHoehe);
    const weit = [[{ x: 50, z: 50 }, { x: 51, z: 50 }, { x: 51, z: 51 }]];
    assert.equal(hebeAufBauteile(weit, meshes), weit);
  });
  it('nur Dachaufbauten', () => {
    assert.equal(istDachaufbauFlaeche('https://w3id.org/ivhb#dachaufbautenAnteil'), true);
    assert.equal(istDachaufbauFlaeche('flachdachAufbautenAnteil'), true);
    assert.equal(istDachaufbauFlaeche('ueberbauungsziffer'), false);
  });
});

describe('Grenzabstand: deckungsgleiche Linien (UI.26)', () => {
  it('zwei Seiten mit derselben Linie: eine Linie', () => {
    const l = (fokus: string) => ({ von: { x: 0, z: 0 }, bis: { x: 4, z: 0.5 }, l: { fokus, laenge: 4.03, soll: 4, op: 'min' as const, ok: true } });
    const g = legeKernLinien({ linien: [l('1:seite:1'), l('1:seite:2'), { von: { x: 9, z: 0 }, bis: { x: 9, z: 5 }, l: { fokus: '1:seite:3', laenge: 5, ok: true } }], flaechen: [], orte: [] }, 'grenzabstand', undefined, 0);
    assert.equal(g.nLinien, 2);
  });
});

describe('Grenzabstand: übersprungene Linie wird der gezeichneten zugeordnet (UI.26)', () => {
  it('die gezeichnete Linie kennt den Fokus der übersprungenen', () => {
    const l = (fokus: string) => ({ von: { x: 0, z: 0 }, bis: { x: 4, z: 0.5 }, l: { fokus, laenge: 4.03, ok: true } });
    const g = legeKernLinien({ linien: [l('1:seite:1'), l('1:seite:2')], flaechen: [], orte: [] }, 'grenzabstand', undefined, 0);
    assert.deepEqual(g.liste[0]?.auch, ['1:seite:2']);
  });
});

describe('Grenzabstand: Ecke mit lotrechten Linien (UI.26)', () => {
  it('eine Ecklinie, dazu je Seite ihre lotrechte Linie mit Wert und Grenzwert', () => {
    const lot = (x: number, z = 0) => ({ von: { x: 0, z: 0 }, bis: { x, z }, laenge: Math.hypot(x, z) });
    const l = (fokus: string, lotrecht: ReturnType<typeof lot>) => ({ von: { x: 0, z: 0 }, bis: { x: 4, z: 0.5 }, l: { fokus, laenge: 4.03, soll: 4, op: 'min' as const, ok: true, lotrecht } });
    const g = legeKernLinien({ linien: [l('1:seite:1', lot(4, 0.4)), l('1:seite:2', lot(0.5, 5.45))], flaechen: [], orte: [] }, 'grenzabstand', undefined, 0);
    assert.equal(g.liste.length, 2);   // Seite 1: lotrechte Linie weicht nicht ab, entfällt
    assert.ok(g.liste[1]!.key.endsWith('1:seite:2'));
    assert.deepEqual(g.liste[0]?.auch, ['1:seite:2']);
    assert.ok(g.liste.every((x) => !x.verletzt));
  });
});

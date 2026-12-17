import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jeTeilstueck, kuerzesteVerbindung, teilstuecke, type Pt } from './grenzLinien';

const parzelle: Pt[] = [[0, 0], [20, 0], [20, 10], [5, 10], [0, 5], [0, 0]];   // Süd, Ost, Nord, schräge NW-Ecke, West

test('Teilstücke: Kanten, gerade Folgen zusammen', () => {
  assert.equal(teilstuecke(parzelle).length, 5);
  assert.equal(teilstuecke([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]]).length, 4);   // Süd (zwei Kanten zusammen), Ost, Nord, West
});

test('kürzeste Verbindung Strecke–Strecke', () => {
  const v = kuerzesteVerbindung({ von: [6, 7], nach: [14, 7] }, { von: [5, 10], nach: [20, 10] });
  assert.equal(Math.round(Math.hypot(v.von[0] - v.nach[0], v.von[1] - v.nach[1]) * 100) / 100, 3);
});

test('jeTeilstueck: Zuordnung über den Endpunkt, je Teilstück die kürzeste, ohne Teilstück bleiben alle', () => {
  const l = jeTeilstueck(parzelle, [
    { fokus: '1:seite:1', von: [6, 3], nach: [6, 0] },
    { fokus: '1:seite:2', von: [14, 5], nach: [14, 0] },
    { fokus: '1:seite:2', von: [14, 3], nach: [20, 3] },
    { fokus: '1:seite:3', von: [10, 7], nach: [10, 9] },
  ]);
  assert.deepEqual(l.map((x) => [x.teilstueck, x.fokus, x.laenge]), [[0, '1:seite:3', 2], [1, '1:seite:1', 3], [2, '1:seite:2', 6]]);
});

import { aufParzelle } from './grenzLinien';
test('aufParzelle: innen, am Rand, ausserhalb', () => {
  const ring: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  assert.equal(aufParzelle(ring, [5, 5]), true);
  assert.equal(aufParzelle(ring, [10.05, 5]), true);
  assert.equal(aufParzelle(ring, [30, 5]), false);
});

import { linieBeruehrtParzelle } from './grenzLinien';
test('linieBeruehrtParzelle: schneidet, liegt weit weg', () => {
  const ring: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  assert.equal(linieBeruehrtParzelle(ring, [[[-5, 5], [15, 5]]]), true);
  assert.equal(linieBeruehrtParzelle(ring, [[[-50, 60], [50, 60]]]), false);
  assert.equal(linieBeruehrtParzelle(ring, []), false);
});

import { teilstueckIndex } from './grenzLinien';
test('teilstueckIndex: Endpunkt auf dem Teilstück', () => {
  const ring: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  assert.equal(teilstueckIndex(ring, [5, 3], [5, 0]), 0);
  assert.equal(teilstueckIndex(ring, [5, 3], [5, 5]), -1);
});

import { grenzZeilen } from './grenzLinien';
test('grenzZeilen: eine Zeile je Grenze, Ecke und Seite zusammen', () => {
  const ring: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  const z = grenzZeilen(ring, [{ fokus: '1:seite:1', von: [3, 3], nach: [3, 0] }], [
    { fokus: '1:seite:1', von: [5, 3], nach: [5, 0], laenge: 3, ok: false, soll: 4, op: 'min' },
    { fokus: '1:seite:1', von: [3, 3], nach: [3, 0], laenge: 3, ok: true, soll: 2, op: 'min' },
  ]);
  assert.equal(z.length, 1);
  assert.equal(z[0]!.name, 'Süd');
  assert.equal(z[0]!.ok, false);
  assert.equal(Math.round(z[0]!.laenge), 3);
});

test('grenzZeilen: kürzeste Linie unter dem min ohne Urteil wird nicht als eingehalten gezeigt', () => {
  const ring: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  const z = grenzZeilen(ring, [{ fokus: '1:seite:1', von: [5, 2], nach: [5, 0] }], [{ fokus: '1:seite:1', von: [3, 5], nach: [3, 0], laenge: 5, ok: true, soll: 4, op: 'min' }]);
  assert.deepEqual([z[0]!.laenge, z[0]!.beurteilt], [2, 5]);
});

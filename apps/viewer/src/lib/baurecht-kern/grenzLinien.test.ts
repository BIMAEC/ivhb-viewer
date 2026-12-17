import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kuerzesteGrenzLinien, kuerzesteVerbindung, teilstuecke, type Pt } from './grenzLinien';

const parzelle: Pt[] = [[0, 0], [20, 0], [20, 10], [5, 10], [0, 5], [0, 0]];   // Süd, Ost, Nord, schräge NW-Ecke, West
const haus = [[6, 3], [14, 3], [14, 7], [6, 7], [6, 3]] as Pt[];
const fassaden = haus.slice(0, -1).map((p, i) => ({ von: p, nach: haus[i + 1]! }));

test('Teilstücke: Kanten, gerade Folgen zusammen', () => {
  assert.equal(teilstuecke(parzelle).length, 5);
  assert.equal(teilstuecke([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]]).length, 4);   // Süd (zwei Kanten zusammen), Ost, Nord, West
});

test('kürzeste Verbindung Strecke–Strecke', () => {
  const v = kuerzesteVerbindung({ von: [6, 7], nach: [14, 7] }, { von: [5, 10], nach: [20, 10] });
  assert.equal(Math.round(Math.hypot(v.von[0] - v.nach[0], v.von[1] - v.nach[1]) * 100) / 100, 3);
});

test('je Teilstück eine Linie, mit dem Wert des kürzesten Abstands', () => {
  const l = kuerzesteGrenzLinien(parzelle, fassaden, []);
  assert.equal(l.length, 5);
  const wert = (i: number) => Math.round(l.find((x) => x.teilstueck === i)!.laenge * 100) / 100;
  assert.equal(wert(1), 3);   // Süd
  assert.equal(wert(2), 6);   // Ost
  assert.equal(wert(3), 3);   // Nord
});

test('wo der Kern schon eine Linie hat, keine zweite', () => {
  const l = kuerzesteGrenzLinien(parzelle, fassaden, [[10, 0]]);
  assert.equal(l.length, 4);
  assert.ok(!l.some((x) => x.teilstueck === 1));
});

test('liegt eine Baulinie vor der Grenze, endet die Linie dort', async () => {
  const { baulinienAusWkt } = await import('./grenzLinien');
  const bl = baulinienAusWkt(['LINESTRING (0 9, 20 9)']);
  const l = kuerzesteGrenzLinien(parzelle, fassaden, [], bl).find((x) => x.teilstueck === 3)!;   // Nord, Baulinie bei y = 9
  assert.equal(l.baulinie, true);
  assert.equal(Math.round(l.laenge * 100) / 100, 2);
});

import { eineJeGrenze } from './grenzLinien';
test('eineJeGrenze: je Teilstück nur die kürzeste Linie', () => {
  const ring: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  const l = [
    { von: [5, 3] as Pt, nach: [5, 0] as Pt, laenge: 3 },
    { von: [6, 5] as Pt, nach: [6, 0] as Pt, laenge: 5 },
    { von: [5, 7] as Pt, nach: [5, 10] as Pt, laenge: 3 },
    { von: [2, 2] as Pt, nach: [20, 20] as Pt, laenge: 25 },
  ];
  assert.deepEqual([...eineJeGrenze(ring, l)].sort(), [0, 2, 3]);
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

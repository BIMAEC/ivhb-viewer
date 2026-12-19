/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fassadenZiele, verlinke, vorsprungZiele, zielMengen, zielVonLink } from './atlasLinks';

describe('ATL.7: Links in the Atlas answer', () => {
  const ziele = new Map([...fassadenZiele(new Map([['1:seite:1', 'Westfassade 1'], ['1:seite:7', 'Westfassade 2']])), ['Küche', { guids: ['a'] }], ['OG', { guids: ['b'] }]]);

  it('links whole names, the longest first, and no parts of words', () => {
    assert.equal(verlinke('Die Westfassade 2 und die Küche im OG; OGD und Küchenfenster.', ziele),
      'Die [Westfassade 2](#fokus:Westfassade%202) und die [Küche](#fokus:K%C3%BCche) im [OG](#fokus:OG); OGD und Küchenfenster.');
    assert.equal(ziele.get('Westfassade')?.seite, '1:seite:1');
  });

  it('replaces links Atlas made up and leaves other links', () => {
    assert.equal(verlinke('[Küche](#fokus:xyz) und [OG](https://a.ch/OG)', ziele), '[Küche](#fokus:K%C3%BCche) und [OG](https://a.ch/OG)');
    assert.equal(verlinke('nichts', new Map()), 'nichts');
  });
});

describe('ATL.10: Wörter der Vorsprünge und Fassade', () => {
  const NAMEN: Record<string, string> = { g1: 'Bodenplatte', g2: 'Bodenplatte Balkon 2.OG', g3: 'Geländer' };
  const vz = vorsprungZiele({ '1:seite:4': ['g1', 'g2', 'g3'] }, (g) => NAMEN[g]);
  const modell = new Map<string, { guids: string[] }>([['Balkon', { guids: ['m'] }]]);
  const ziele = zielMengen(modell, fassadenZiele(new Map([['1:seite:4', 'Südwestfassade']])), vz);
  const antwort = [
    'Der Grenzabstand wird vom **Balkonrand** gemessen, weil der **vorspringenden Gebäudeteil** 2,5 m tief ist (§ 6c ABV).',
    '', '| Merkmal | Prüfresultat |', '|---|---|', '| Bauteil | **Bodenplatte** |', '| Lage | Fassade, Südwestfassade |', '', 'Siehe Parzellenübersicht und Balkon.',
  ].join('\n');

  it('verlinkt Wörter der Vorsprünge, fett und in der Tabelle; Fassade → die eine Seite', () => {
    const t = verlinke(antwort, ziele);
    assert.match(t, /\*\*\[vorspringenden Gebäudeteil\]\(#fokus:/);
    assert.match(t, /\*\*\[Bodenplatte\]\(#fokus:Bodenplatte\)\*\*/);
    assert.match(t, /\| \[Fassade\]\(#fokus:Fassade\), \[Südwestfassade\]\(#fokus:S/);
    assert.equal(ziele.get('Fassade')?.seite, '1:seite:4');
    assert.deepEqual(vz.get('Vorsprung')?.guids, ['g1', 'g2', 'g3']);
    // das erste Wort des Namens führt zu allen Bauteilen, die so beginnen
    assert.deepEqual(vz.get('Bodenplatte')?.guids, ['g1', 'g2']);
  });

  it('das Modell geht vor: «Balkon» bleibt beim Bauteil des Modells; «Balkonrand» ist kein Wort der Liste', () => {
    assert.deepEqual(ziele.get('Balkon')?.guids, ['m']);
    assert.doesNotMatch(verlinke('Balkonrand', ziele), /#fokus/);
  });

  it('mehrere Seiten mit Vorsprung: «Fassade» bleibt ohne Link; ohne Vorsprünge keine Ziele', () => {
    assert.equal(vorsprungZiele({ a: ['x'], b: ['y'] }).has('Fassade'), false);
    assert.equal(vorsprungZiele(undefined).size, 0);
  });
});

describe('ATL.11: ein Link zeigt auf den gemeinten Vorsprung', () => {
  const NAMEN: Record<string, string> = { w1: 'Bodenplatte', o1: 'Bodenplatte', o2: 'Geländer', s1: 'Pfosten' };
  const fassaden = new Map([['1:seite:1', 'Westfassade'], ['1:seite:2', 'Ostfassade'], ['1:seite:3', 'Südfassade 1'], ['1:seite:4', 'Südfassade 2']]);
  const ziele = zielMengen(fassadenZiele(fassaden), vorsprungZiele({ '1:seite:1': ['w1'], '1:seite:2': ['o1', 'o2'], '1:seite:3': ['s1'] }, (g) => NAMEN[g]));

  it('mit genau einer Seite im Satz: die Bauteile dieser Seite; der Link trägt die Seite', () => {
    const t = verlinke('Ostfassade: Vorsprung 2,51 m tief, Bodenplatte.', ziele);
    assert.match(t, /\[Vorsprung\]\(#fokus:Vorsprung%40/);
    assert.deepEqual(zielVonLink(ziele, 'Vorsprung%401%3Aseite%3A2')?.guids, ['o1', 'o2']);
    assert.deepEqual(zielVonLink(ziele, encodeURIComponent('Bodenplatte@1:seite:2'))?.guids, ['o1']);
    assert.deepEqual(zielVonLink(ziele, encodeURIComponent('Bodenplatte@1:seite:1'))?.guids, ['w1']);
  });

  it('ohne Seite oder mit zwei Seiten im Satz und mehreren Vorsprüngen: kein Link', () => {
    assert.equal(verlinke('Es gibt Vorsprünge und eine Bodenplatte.', ziele), 'Es gibt Vorsprünge und eine Bodenplatte.');
    assert.equal(verlinke('Westfassade und Ostfassade haben je einen Vorsprung.', ziele).includes('#fokus:Vorsprung'), false);
    // «Südfassade» ohne Nummer ist nicht eindeutig (1 und 2): kein Link; mit Nummer wohl
    assert.equal(verlinke('Südfassade: Vorsprung', ziele).includes('#fokus:Vorsprung'), false);
    assert.match(verlinke('Südfassade 1: Vorsprung', ziele), /\[Vorsprung\]\(#fokus:Vorsprung%40/);
    // eine Seite ohne das Bauteil: auch kein Link
    assert.equal(verlinke('Westfassade: Geländer', ziele).includes('Gel'), true);
    assert.equal(verlinke('Westfassade: Geländer', ziele).includes('#fokus:Gel'), false);
  });

  it('«Westfassade 1,5 m» ist keine Seite «Westfassade 1»; Zeilen einer Tabelle zählen einzeln', () => {
    const z2 = zielMengen(fassadenZiele(new Map([['1:seite:1', 'Westfassade 1'], ['1:seite:7', 'Westfassade 2']])));
    assert.equal(verlinke('Westfassade 1,5 m tief', z2).includes('#fokus:Westfassade%201'), false);
    assert.match(verlinke('Westfassade 1 hat 1,5 m', z2), /\[Westfassade 1\]\(#fokus:Westfassade%201\)/);
    const t = verlinke('| Seite | Teil |\n|---|---|\n| Ostfassade | Vorsprung |\n| Westfassade | Vorsprung |', ziele).split('\n');
    assert.match(t[2]!, /Vorsprung%40/);
    assert.notEqual(decodeURIComponent(t[2]!.match(/#fokus:([^)]*)\)/g)!.at(-1)!), decodeURIComponent(t[3]!.match(/#fokus:([^)]*)\)/g)!.at(-1)!));
  });
});

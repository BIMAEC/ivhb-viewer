/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bereinigeAntwort, tabellenZeilen } from './atlasBereinigen';

const TABELLE = '| Thema | Festlegung / Mass |\n|---|---|\n| Zone | W2A |\n| Grundstücksfläche | 810 m² |\n| ÖREB | ja |';
const LINKS = ':::links\n- [Meldeverfahren Solaranlagen](https://a.ch)\n- [Swissolar](https://b.ch)\n:::';

describe('ATL.11: Standardtabelle und Linkblock aus der Antwort', () => {
  it('entfernt die Parzellentabelle und den Block :::links, lässt Antwort und andere Tabellen stehen', () => {
    const eigene = '| Merkmal | Prüfresultat |\n|---|---|\n| Tiefe | 2,51 m |';
    const t = bereinigeAntwort(`Ja, es gibt Vorsprünge.\n\n${eigene}\n\n${TABELLE}\n\n${LINKS}\n`);
    assert.equal(t, `Ja, es gibt Vorsprünge.\n\n${eigene}`);
  });

  it('ein noch nicht abgeschlossener Linkblock (Antwort im Aufbau) und eine Antwort ohne beides bleiben heil', () => {
    assert.equal(bereinigeAntwort('Text\n\n:::links\n- [A](https://a.ch)'), 'Text');
    assert.equal(bereinigeAntwort('Nur Text.'), 'Nur Text.');
  });
});

describe('ATL.14: Abschnitte und Tabellen aus dem Kontext, andere Zonen', () => {
  const ANTWORT = [
    'Die Wohnzone W3 erlaubt 11 m Gesamthöhe (Art. 10 BZO).', '',
    '### Weitere Grundmasstabellen aus dem Kontext', '',
    'Die folgende Tabelle betrifft die Kernzone K2, nicht die vorliegende Wohnzone W3.', '',
    '| Zone | Gesamthöhe |', '|---|---|', '| K2 | 12 m |', '', 'Grundmasstabelle der BZO Embrach:', '', '| Zone | AZ | Gesamthöhe |', '|---|---|---|', '| W2A1 | 0.4 | 9 m |', '| W4 | 0.7 | 14 m |', '', '¹ Fussnote', '',
    '### Fazit', '', 'Das Gebäude hält die Höhe ein.',
  ].join('\n');

  it('entfernt den Abschnitt «Weitere …» samt Tabellen bis zur nächsten Überschrift, lässt Antwort und Fazit', () => {
    assert.equal(bereinigeAntwort(ANTWORT), 'Die Wohnzone W3 erlaubt 11 m Gesamthöhe (Art. 10 BZO).\n\n### Fazit\n\nDas Gebäude hält die Höhe ein.');
  });

  it('«aus dem Kontext» in einer Fettzeile als Titel; ein Satz mit «Weitere» bleibt', () => {
    assert.equal(bereinigeAntwort('Antwort.\n\n**Tabellen aus dem Kontext**\n\n| a | b |\n|---|---|'), 'Antwort.');
    assert.equal(bereinigeAntwort('Weitere Vorschriften gelten nicht. Ende.'), 'Weitere Vorschriften gelten nicht. Ende.');
  });

  it('Tabelle mit «Zone» als erster Kopfzelle entfällt, ausser die Frage nennt eine Tabelle; andere Tabellen bleiben', () => {
    const t = 'Text\n\n| Zone | AZ |\n|---|---|\n| W3 | 0.5 |\n\n| Merkmal | Wert |\n|---|---|\n| Höhe | 11 m |';
    assert.equal(bereinigeAntwort(t), 'Text\n\n| Merkmal | Wert |\n|---|---|\n| Höhe | 11 m |');
    assert.ok(bereinigeAntwort(t, 'Zeig mir die Grundmasstabelle').includes('| Zone | AZ |'));
  });
});

describe('ZV.7: Tabellen in einer Zeile', () => {
  it('stellt die Zeilen wieder her; Text davor bleibt, die Standardtabelle fällt weg', () => {
    const flach = 'Teil 3: | Thema | Festlegung / Mass | | --- | --- | | Zone | Wohnzone 2/30 | | Parzelle | 1016 |';
    assert.equal(tabellenZeilen(flach), 'Teil 3:\n| Thema | Festlegung / Mass |\n| --- | --- |\n| Zone | Wohnzone 2/30 |\n| Parzelle | 1016 |');
    assert.equal(bereinigeAntwort(flach, 'Tabelle'), 'Teil 3:');
    const gm = '| Zone | AZ | VG | | --- | --- | --- | | W2/30 | 30 % | 2 | | W3 | 40 % | 3 |';
    assert.equal(tabellenZeilen(gm).split('\n').length, 4);
    assert.ok(bereinigeAntwort(gm, 'Tabelle').includes('| W3 | 40 % | 3 |'));
  });
});

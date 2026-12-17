/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V2: sollFuer und kontextAusVorlauf ohne Netz (fetch zählt und bricht ab). Die Geodienste: umgebung.test.ts.
 * ALT.1: beide nehmen Zone und Parzellenfläche aus dem Vorlauf, nicht mehr aus dem Ergebnis der alten Prüfung.
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { kontextAusVorlauf, sollFuer, type VorlaufKontext } from './kontext';
import { ontologieAusDateien } from '@/lib/rdf/ontologieAusDateien.testhilfe';

await ontologieAusDateien();

let netz = 0;
const echtesFetch = globalThis.fetch;
beforeEach(() => { netz = 0; globalThis.fetch = (async () => { netz++; throw new Error('kein Netz im Test'); }) as typeof fetch; });
afterEach(() => { globalThis.fetch = echtesFetch; });

describe('sollFuer', () => {
  it('A: die Zonendatei der Gemeinde', () => {
    const s = sollFuer({ gemeinde: 'Bassersdorf', code: 'W2L 1.5' }, 'A');
    assert.ok(s.text?.includes('ivhb:'));
    assert.match(s.quelle, /^Zonendatei Bassersdorf W2L 1\.5$/);
    assert.equal(s.grund, undefined);
  });

  it('A ohne Zonendatei: kein Text, mit Grund', () => {
    const s = sollFuer({ gemeinde: 'Nirgendwo', code: 'X9' }, 'A');
    assert.equal(s.text, undefined);
    assert.match(s.grund ?? '', /keine Zonendatei/);
    assert.equal(sollFuer(undefined, 'A').text, undefined);
  });

  it('B: das Soll aus dem Vorlauf (drei Atlas-Teile); ohne Vorlauf-Soll kein Text', () => {
    const s = sollFuer({ gemeinde: 'Bassersdorf', code: 'W2L 1.5' }, 'B', { text: 'ZONEN-B', quelle: 'Atlas P2-v051' });
    assert.deepEqual(s, { text: 'ZONEN-B', quelle: 'Atlas P2-v051' });
    const ohne = sollFuer({ gemeinde: 'Bassersdorf', code: 'W2L 1.5' }, 'B');
    assert.equal(ohne.text, undefined);
    assert.match(ohne.grund ?? '', /Prüfen B/);
    assert.equal(netz, 0);
  });
});

describe('kontextAusVorlauf', () => {
  it('Soll, Modell, katasterFlaeche aus dem Vorlauf, Messgraph nur wenn gegeben', () => {
    const v: VorlaufKontext = { zone: { gemeinde: 'Bassersdorf', code: 'W2L 1.5' }, katasterFlaeche: '651.53', ring: [[0, 0], [1, 0], [1, 1]] };
    const k = kontextAusVorlauf(v, 'ZONEN', 'M0', 'MESS');
    assert.deepEqual(k, { modell: 'M0', zonen: 'ZONEN', katasterFlaeche: '651.53', messwerte: 'MESS' });
    const ohne = kontextAusVorlauf(v, 'Z', 'M');
    assert.deepEqual(ohne, { modell: 'M', zonen: 'Z', katasterFlaeche: '651.53' });
    assert.ok(!('messwerte' in ohne));
  });
});

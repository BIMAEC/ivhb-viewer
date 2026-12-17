/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pdfText, rueckmeldungAlsHtml, sichereUrl } from './rueckmeldungExport';
import type { IvhbKapitel } from './ivhbGliederung';

const kapitel: IvhbKapitel[] = [
  {
    nr: '5',
    titel: 'Höhenbegriffe',
    urteil: 'verletzt',
    punkte: [
      {
        nr: '5.1',
        titel: 'Gesamthöhe <hoch>',
        urteil: 'verletzt',
        ist: '12,00 m',
        soll: '10,00 m',
        herkunft: { text: 'Gemeinde (Art. 10 BZO)', links: [{ titel: 'ÖREB-Auszug', url: 'https://maps.zh.ch/oereb/v2/extract/pdf?EGRID=CH1' }] },
      },
    ],
  },
];

describe('Export der Rückmeldung', () => {
  it('schreibt Grenzwert, Herkunft und Link ins HTML und maskiert Namen', () => {
    const html = rueckmeldungAlsHtml(kapitel, { adresse: 'Parzelle 1', erstellt: '25.11.2026' });
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /Gesamthöhe &lt;hoch&gt;/);
    assert.match(html, /10,00 m/);
    assert.match(html, /Gemeinde \(Art\. 10 BZO\)/);
    assert.match(html, /href="https:\/\/maps\.zh\.ch\/oereb\/v2\/extract\/pdf\?EGRID=CH1"/);
  });

  it('schreibt Zeichen aus, die die PDF-Schrift nicht kennt', () => {
    assert.equal(pdfText('✓ eingehalten'), 'eingehalten');
    assert.equal(pdfText('2 von 3 Räumen ≥ 2,40 m²'), '2 von 3 Räumen >= 2,40 m²');
  });
});

describe('Links im Export (TS.V10)', () => {
  it('lässt nur http(s) als Ziel zu', () => {
    assert.equal(sichereUrl('https://maps.zh.ch/oereb?x=1'), 'https://maps.zh.ch/oereb?x=1');
    assert.equal(sichereUrl('http://example.org/a'), 'http://example.org/a');
    for (const u of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x', 'file:///C:/x', '/relativ', '', undefined]) {
      assert.equal(sichereUrl(u), undefined, String(u));
    }
  });
  it('ein javascript:-Link wird im HTML nur Text, kein href', () => {
    const k: IvhbKapitel[] = [{ nr: '5', titel: 'Höhen', urteil: 'ok', punkte: [{ nr: '5.1', titel: 'Gesamthöhe', urteil: 'ok', soll: '9 m', herkunft: { text: 'x', links: [{ titel: 'Böse', url: 'javascript:alert(1)' }] } }] }] as unknown as IvhbKapitel[];
    const html = rueckmeldungAlsHtml(k, { adresse: 'A', erstellt: 'heute' } as never);
    assert.doesNotMatch(html, /javascript:/i);
    assert.match(html, /Böse/);
  });
});

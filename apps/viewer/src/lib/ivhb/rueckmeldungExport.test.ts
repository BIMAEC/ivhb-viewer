/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FUSSZEILE, nichtAnwendbarJeKapitel, nichtRelevantText, ohneVariante, pdfText, rueckmeldungAlsPdf, sichereUrl } from './rueckmeldungExport';
import { zeichenVon } from './zeichen';
import type { IvhbKapitel } from './ivhbGliederung';

describe('Export der Rückmeldung', () => {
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
});

describe('Prüfbericht nach Vorlage (PDF.1)', () => {
  const k: IvhbKapitel[] = [
    {
      nr: '4', titel: 'Längen', urteil: 'verletzt',
      punkte: [
        { nr: '4.1', titel: 'Gebäudelänge', urteil: 'verletzt', ist: '32,00 m', soll: 'max 30,00 m', rechtsgrundlagen: [{ art: 'stelle', label: 'BZO Elgg Art. 47', link: 'https://oerebdocs.zh.ch/documents?docid=1' }] },
        { nr: '4.2', titel: 'Gebäudebreite', urteil: 'offen', zustand: 'nicht geregelt', ist: 'nicht geregelt', herkunft: { text: 'x', links: [{ titel: 'Böse', url: 'javascript:alert(1)' }] } },
      ],
    },
    { nr: '5', titel: 'Höhen', urteil: 'ok', punkte: [{ nr: '5.1', titel: 'Gesamthöhe', urteil: 'ok', ist: '9 m' }] },
  ] as unknown as IvhbKapitel[];
  const na = [{ abschnitt: '4', text: 'Gebäudelänge: gilt nur in «W3»' }, { abschnitt: '9', text: 'Wohnanteil: ersetzt durch «AZ»' }];

  it('«nicht anwendbar» je Abschnitt; ein fehlender Abschnitt gibt an den letzten ab', () => {
    const m = nichtAnwendbarJeKapitel(k, na);
    assert.deepEqual(m.get('4'), ['Gebäudelänge: gilt nur in «W3»']);
    assert.deepEqual(m.get('5'), ['Wohnanteil: ersetzt durch «AZ»']);
  });

  it('PDF: Fusszeile zweizeilig mit Seitenzahl, Tabellenbeschriftung, Link nur http(s), kein HTML-Satz, kein «Variante A»', async () => {
    const pdf = new TextDecoder('latin1').decode(await (await rueckmeldungAlsPdf(k, { adresse: 'Parzelle 1', zone: 'Variante A · Zonendatei Elgg W2A', erstellt: '16.12.2026, 11:33', nichtAnwendbar: na })).arrayBuffer());
    const text = pdf.replace(/\\\)/g, ')');
    for (const t of [FUSSZEILE[0], FUSSZEILE[1], 'Tabelle 1:', 'Tabelle 2:', '16.12.2026, 11:33', 'Zonendatei Elgg W2A']) assert.ok(text.includes(`(${pdfText(t)}`) || text.includes(pdfText(t)), t);
    assert.ok(!text.includes('Seite 1 von'), 'nur die Zahl');
    assert.ok(!text.includes('Variante A'));
    assert.ok(!text.includes('Gegliedert wie die IVHB'));
    assert.match(text, /\/URI \(https:\/\/oerebdocs\.zh\.ch\/documents\?docid=1\)/);
    assert.ok(!/javascript:/i.test(text));
    assert.ok(text.includes('nicht anwendbar: Geb'));
  });

  it('lichte Höhe: Raumtabelle nach Geschoss unter der Zeile, danach geht die Tabelle ohne Kopf weiter', async () => {
    const k2 = [{ nr: '5', titel: 'Höhen', urteil: 'verletzt', punkte: [
      { nr: '5.4', titel: 'Lichte Höhe', urteil: 'verletzt', ist: '1 von 2' },
      { nr: '5.5', titel: 'Danach', urteil: 'ok', ist: '1 m' },
    ] }] as unknown as IvhbKapitel[];
    const raumhoehen = { '5.4 Lichte Höhe': [
      { geschoss: 'EG', raum: 'Wohnen', lichteHoehe: '2,70 m', urteil: 'erfüllt (min 2,40 m)', ok: true },
      { geschoss: 'OG', raum: 'Bad', lichteHoehe: '2,20 m', urteil: 'zu niedrig (min 2,40 m)', ok: false },
    ] };
    const t = new TextDecoder('latin1').decode(await (await rueckmeldungAlsPdf(k2, { adresse: 'P', erstellt: 'd', raumhoehen })).arrayBuffer());
    const pos = (x: string) => t.indexOf(`(${x.replace(/[()]/g, (c) => `\\${c}`)})`);
    for (const x of ['Lichte Höhe', 'EG', 'Wohnen', 'OG', 'Bad', 'zu niedrig (min 2,40 m)', 'Danach']) assert.ok(pos(x) > 0, x);
    assert.ok(pos('Wohnen') < pos('Danach') && pos('Bad') < pos('Danach'));
    assert.equal(t.split('(Rechtsgrundlage)').length - 1, 1, 'Kopfzeile nur einmal');
    assert.ok(t.includes('(Tabelle 2: Lichte H'));
  });

  it('HZU.1: Hinweise je Prüfgrösse als eigene Zeile direkt unter ihr', async () => {
    const t = new TextDecoder('latin1').decode(await (await rueckmeldungAlsPdf(k, { adresse: 'P', erstellt: 'd', hinweise: { '4.1 Gebäudelänge': ['Balkon zählt nicht mit.'] } })).arrayBuffer());
    const a = t.indexOf('(Gebäudelänge)'), h = t.indexOf('(Hinweis: Balkon zählt nicht mit.)'), b = t.indexOf('(Gebäudebreite)');
    assert.ok(a > 0 && h > a && b > h, `${a} ${h} ${b}`);
  });

  it('IVHB-Links: «IVHB» im Titel und die Ziffer je Kapitel verlinkt (UI.2)', async () => {
    const t = new TextDecoder('latin1').decode(await (await rueckmeldungAlsPdf(k, { adresse: 'P', erstellt: 'd' })).arrayBuffer());
    assert.ok(t.includes('(IVHB)'), 'IVHB im Titel');
    assert.ok(t.includes('(IVHB Ziff. 4)') && t.includes('(IVHB Ziff. 5)'), 'Ziffer je Kapitel');
    assert.ok(t.includes('Harmonisierung_der_Baubegriffe.pdf)') && t.includes('Harmonisierung_der_Baubegriffe.pdf#page=5)'), 'Links');
  });

  it('Ergebniskopf: vier Kacheln (auch nicht prüfbar bei 0), graue Zeile ohne Teile mit 0', async () => {
    assert.equal(nichtRelevantText({ verletzt: 1, erfuellt: 2, nichtPruefbar: 0, hinweise: 3, nichtGeregelt: 11, nichtAnwendbar: 17, keineLinie: 3 }), '31 nicht relevant (11 nicht geregelt · 17 nicht anwendbar · 3 keine Linie)');
    assert.equal(nichtRelevantText({ verletzt: 0, erfuellt: 0, nichtPruefbar: 0, hinweise: 0, nichtGeregelt: 2, nichtAnwendbar: 0, keineLinie: 0 }), '2 nicht relevant (2 nicht geregelt)');
    assert.equal(nichtRelevantText({ verletzt: 0, erfuellt: 0, nichtPruefbar: 0, hinweise: 0, nichtGeregelt: 0, nichtAnwendbar: 0, keineLinie: 0 }), '');
    const t = new TextDecoder('latin1').decode(await (await rueckmeldungAlsPdf(k, { adresse: 'P', erstellt: 'd', zahlen: { verletzt: 4, erfuellt: 9, nichtPruefbar: 0, hinweise: 2, nichtGeregelt: 1, nichtAnwendbar: 0, keineLinie: 0 } })).arrayBuffer());
    for (const x of ['(4)', '(verletzt)', '(9)', '(erfüllt)', '(0)', '(nicht prüfbar)', '(Hinweise)']) assert.ok(t.includes(x), x);
    assert.ok(t.includes('(1 nicht relevant \\(1 nicht geregelt\\))'), 'graue Zeile');
  });

  it('Zeichen aus dem Punkt (Regel von UI.2)', () => {
    assert.equal(zeichenVon({ urteil: 'offen', zustand: 'nicht prüfbar' }), 'nichtPruefbar');
    assert.equal(zeichenVon({ urteil: 'offen', zustand: 'nicht geregelt' }), 'offen');
  });
  it('ohneVariante', () => {
    assert.equal(ohneVariante('Variante B · Zonendatei Elgg W2A'), 'Zonendatei Elgg W2A');
  });
});

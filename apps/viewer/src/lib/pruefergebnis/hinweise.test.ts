/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gegliederteHinweise, gegliederteR3, HINWEIS_WEG, kopfUndRest, ohneKennungen, pruefungZuHinweis, saetze } from './hinweise';
import type { Pruefergebnis } from './pruefergebnis';

// Texts as the kern writes them for IT3 EFH_M4 (UI.1, 03.12.2026), shortened where the length does not matter.
const GEB = '1Js$qJGX97SQgSo52du$nv', KB = '1lLPVb2d12hg4P5VdmPn9V';
const GRENZ = (ist: string) => `Grenzabstand unterschritten (${ist} m statt 8 m): zulässig nur mit Näherbaurecht durch nachbarliche Vereinbarung (§ 270 Abs. 3 PBG), Zustimmung des Nachbarn nötig.`;
const GESTALT = 'Bauten, Anlagen und Umschwung sind so zu gestalten, dass eine befriedigende Gesamtwirkung erreicht wird (§ 238 Abs. 1 PBG). Nicht messbar, nicht geprüft; bitte am Plan prüfen.';
const FENSTER = 'Wohn- und Schlafräume brauchen Fenster; die Fensterfläche muss wenigstens einen Zehntel der Bodenfläche betragen (§ 302 Abs. 2 PBG). Das wird nicht geprüft.';
const P: Pruefergebnis = {
  format: 'pruefergebnis-v1',
  kopf: { modell: 'EFH_M4', commit: '-', sauber: true, ontologieHash: '-', zaUrteileHash: '-', messwerte: '-', messwerteHash: '-', zeit: '-' },
  urteile: [],
  r3: [
    { fokus: GEB, grund: 'Hauptwohnseite: aus dem Modell nicht bestimmbar (Merkmal der BZO), grosser Grundabstand nicht prüfbar, geprüft wird der kleine' },
    { fokus: KB, grund: 'Hauptwohnseite: aus dem Modell nicht bestimmbar (Merkmal der BZO), grosser Grundabstand nicht prüfbar, geprüft wird der kleine' },
  ],
  hinweise: [
    { fokus: '1:seite:3', text: GRENZ('5.131') },
    { fokus: '1:seite:1', text: GRENZ('4.09') },
    { fokus: GEB, text: GESTALT },
    { fokus: KB, text: GESTALT },
    { fokus: GEB, text: FENSTER },
    { fokus: GEB, text: 'Höhenbezug angenommen LN02 (IFC nennt keinen)' },
  ],
  fokus: {
    '1:seite:3': { art: 'seite', baukoerper: '1', nr: 3, crs: 'EPSG:2056' },
    '1:seite:1': { art: 'seite', baukoerper: '1', nr: 1, crs: 'EPSG:2056' },
    [GEB]: { art: 'element', guid: GEB },
    [KB]: { art: 'element', guid: KB },
  },
};

describe('Hinweise gegliedert (UI.1)', () => {
  it('splits sentences, but not inside «Abs. 3» or «§ 302»', () => {
    assert.deepEqual(saetze(FENSTER), [
      'Wohn- und Schlafräume brauchen Fenster; die Fensterfläche muss wenigstens einen Zehntel der Bodenfläche betragen (§ 302 Abs. 2 PBG).',
      'Das wird nicht geprüft.',
    ]);
    assert.deepEqual(saetze('Erster Satz (§ 270 Abs. 3 PBG). Zweiter Satz.'), ['Erster Satz (§ 270 Abs. 3 PBG).', 'Zweiter Satz.']);
    assert.deepEqual(saetze('z. B. eine Gaube. Dann mehr.'), ['z. B. eine Gaube.', 'Dann mehr.']);
    // a «;» does not end the sentence
    assert.deepEqual(saetze('Geprüft wird der Anteil, wo die Räume eine Angabe tragen; Büro- und Verkaufsflächen nicht.'), ['Geprüft wird der Anteil, wo die Räume eine Angabe tragen; Büro- und Verkaufsflächen nicht.']);
  });

  it('takes the head before an early colon, else the first sentence', () => {
    assert.deepEqual(kopfUndRest(GRENZ('5.131')).kopf, 'Grenzabstand unterschritten (5.131 m statt 8 m)');
    assert.deepEqual(kopfUndRest(FENSTER), { kopf: saetze(FENSTER)[0], rest: 'Das wird nicht geprüft.' });
  });

  it('groups one topic over several sides and keeps the numbers per side', () => {
    const g = gegliederteHinweise(P, (guid) => (guid === GEB ? 'Einfamilienhaus' : guid === KB ? 'Garage' : undefined));
    const grenz = g.zumModell.find((x) => x.thema === 'Grenzabstand unterschritten')!;
    assert.equal(grenz.zeilen.length, 2);
    assert.deepEqual(grenz.zeilen.map((z) => [z.orte, z.detail]), [[['Fassade'], '5.13 m statt 8 m'], [['Fassade'], '4.09 m statt 8 m']]);
    assert.equal(grenz.saetze[0], 'zulässig nur mit Näherbaurecht durch nachbarliche Vereinbarung (§ 270 Abs. 3 PBG), Zustimmung des Nachbarn nötig.');
    assert.ok(g.zumModell.some((x) => x.thema === 'Höhenbezug angenommen LN02'));
  });

  it('puts rules the check does not cover apart, the same text once with all its places', () => {
    const g = gegliederteHinweise(P, (guid) => (guid === GEB ? 'Einfamilienhaus' : guid === KB ? 'Garage' : undefined));
    assert.equal(g.nichtGeprueft.length, 2);
    const gestalt = g.nichtGeprueft.find((x) => x.thema.startsWith('Bauten, Anlagen'))!;
    assert.deepEqual(gestalt.zeilen.map((z) => z.orte), [['Einfamilienhaus', 'Garage']]);
    // every Hinweis is in exactly one list
    const n = (gs: typeof g.zumModell) => gs.reduce((s, x) => s + x.zeilen.reduce((t, z) => t + z.orte.length, 0), 0);
    assert.equal(n(g.zumModell) + n(g.nichtGeprueft), P.hinweise.length);
  });

  it('groups the R3 reasons the same way', () => {
    const r = gegliederteR3(P);
    assert.equal(r.length, 1);
    assert.equal(r[0].thema, 'Hauptwohnseite');
    assert.deepEqual(r[0].zeilen[0].orte, [GEB, KB]);
  });
});

describe('KOR.4: Hinweise bei ihrer Prüfung, ohne Kennungen', () => {
  const titel = ['Grenzabstand', 'Gebäudeabstand', 'Dachaufbauten Schrägdach (Anteil Fassadenlänge)', 'Gewerbeanteil Geschossfläche (Anteil)'];
  it('ordnet zu, was zu einer Prüfung gehört', () => {
    assert.equal(pruefungZuHinweis('Vorspringender Gebäudeteil zählt ganz zum Gebäude (§ 6c Abs. 1 ABV): 2.501 m tief', titel), 'Grenzabstand');
    assert.equal(pruefungZuHinweis('Dachaufbauten (§ 292 PBG): gezählt …', titel), 'Dachaufbauten Schrägdach (Anteil Fassadenlänge)');
    assert.equal(pruefungZuHinweis('Die BZO beschränkt die zulässigen Nutzungen dieser Zone.', titel), 'Gewerbeanteil Geschossfläche (Anteil)');
    assert.equal(pruefungZuHinweis('Grenzabstand unterschritten (3.2 m statt 4 m): zulässig nur mit Näherbaurecht durch nachbarliche Vereinbarung (§ 270 Abs. 3 PBG)', titel), 'Grenzabstand');
    assert.equal(pruefungZuHinweis('Gebäudeabstand unterschritten: nur mit Näherbaurecht', titel), 'Gebäudeabstand');
    assert.equal(pruefungZuHinweis('Für den Lärmschutz gilt Bundesrecht.', titel), undefined);
    assert.equal(pruefungZuHinweis('Kniestock ab Oberkante Platte gemessen', titel), undefined);
    assert.equal(pruefungZuHinweis('Name «DG» deutet auf Dachgeschoss, die Geometrie erfüllt die Einstufung nicht', ['Dach- und Attikageschosse']), 'Dach- und Attikageschosse');
  });
  it('entfernt Kennungen', () => {
    assert.equal(ohneKennungen('gezählt Wand A (urn:ifc:13YBh6LIT2JgnFi2JY5cOU), Wand B'), 'gezählt Wand A, Wand B');
    assert.equal(ohneKennungen('Raum urn:ifc:0Ux0KKrN13Tx1PZyMmHDTa zu tief'), 'Raum Raum ohne Namen zu tief');
    assert.equal(ohneKennungen('urn:ifc:0Ux0KKrN13Tx1PZyMmHDTa', () => 'Raum «Büro»'), 'Raum «Büro»');
  });
  it('ohne Höhenbezug und ohne die zugeordneten unten', () => {
    assert.ok(HINWEIS_WEG.test('Höhenbezug angenommen LN02 (IFC nennt keinen)'));
  });
});

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** ALT.1/D42: «Ergebnis nach IVHB» allein aus dem Prüfpaket; kein Urteil fällt weg (Kapitel 9 für den Rest). */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { baueIvhbAusPaket, paketWerteAus } from './ivhbGliederung';

// Massen wie im Prüfpaket von M0 Bassersdorf, Variante A (CLI), gekürzt
const urteile = [
  { mass: 'baulinienUeberschreitung', fokus: 'G1', ist: '1.958', grenze: '0', verletzt: true },
  { mass: 'dachaufbautenAnteil', fokus: 'G1', ist: '0.2', grenze: '0.33', verletzt: false },
  { mass: 'dachaufbautenAnteil', fokus: 'G2', ist: '0.1', grenze: '0.33', verletzt: false },
  { mass: 'grenzAbstand', fokus: 'x/seite:1', ist: '3.2', grenze: '3.5', verletzt: true },
  { mass: 'grenzAbstand', fokus: 'x/seite:2', ist: '6.0', grenze: '3.5', verletzt: false },
  { mass: 'lichteHoehe', fokus: 'R1', ist: '2.5', grenze: '2.4', verletzt: false },
  { mass: 'vollgeschossZahl', fokus: 'G1', ist: '2', grenze: '2', verletzt: false },
  { mass: 'baumassenziffer', fokus: 'P', ist: '1.8', grenze: '2.0', verletzt: false },
];

describe('baueIvhbAusPaket', () => {
  const kapitel = baueIvhbAusPaket(paketWerteAus(urteile), 'Zonendatei Bassersdorf W2L 1.5');

  it('Kapitel 7, 5, 6, 8 aus den IVHB-Massen, Kapitel 9 für den Rest; Urteil je Kapitel', () => {
    assert.deepEqual(kapitel.map((c) => [c.nr, c.urteil]), [['5', 'ok'], ['6', 'ok'], ['7', 'verletzt'], ['8', 'ok'], ['9', 'ok']]);
    // DAR.1: 7.3 is the Überschreitung (baulinienAbstand has no Urteil)
    assert.deepEqual(kapitel.find((c) => c.nr === '7')!.punkte.map((p) => [p.nr, p.titel, p.urteil, p.ist, p.soll]).at(-1), ['7.3', 'Baulinien (Überschreitung)', 'verletzt', 'überschreitet die Baulinie um 1,96 m (nicht zulässig)', undefined]);
    const neun = kapitel.find((c) => c.nr === '9')!;
    assert.deepEqual(neun.punkte.map((p) => [p.nr, p.titel, p.urteil, p.ist]), [
      ['9.1', 'Dachaufbauten Schrägdach (Anteil Fassadenlänge)', 'ok', '20 %'],
    ]);
    assert.match(neun.punkte[0].text ?? '', /2 Urteile, 0 verletzt/);
  });

  it('ohne Werte der alten Prüfung: Grenzabstand je Seite, Herkunft = Soll des Laufs', () => {
    const ga = kapitel.find((c) => c.nr === '7')!.punkte[0];
    assert.equal(ga.nr, '7.1');
    assert.equal(ga.ist, '3,20 m');
    assert.match(ga.text ?? '', /^An einer Fassade verletzt: 3,20 m, min 3,50 m; an einer Fassade eingehalten: 6,00 m/);
    assert.equal(ga.kontrolle, undefined);
    assert.deepEqual(ga.herkunft, { text: 'Zonendatei Bassersdorf W2L 1.5', links: [] });
  });

  it('kein Prüfpaket-Urteil: nur 6.1 «nicht im Prüfpaket», offen', () => {
    const leer = baueIvhbAusPaket(paketWerteAus([]));
    assert.deepEqual(leer.map((c) => [c.nr, c.urteil, c.punkte.map((p) => [p.nr, p.ist])]), [['6', 'offen', [['6.1', 'nicht im Prüfpaket']]]]);
  });
});

describe('UI.2: Fundstelle je Punkt aus dem Prüfpaket', () => {
  const mit = [
    { mass: 'grenzAbstand', fokus: 'x/seite:1', ist: '3.2', grenze: '3.5', verletzt: true, fundstelle: 'BZO Elgg, Art. 47' },
    { mass: 'grenzAbstand', fokus: 'x/seite:2', ist: '6.0', grenze: '3.5', verletzt: false, fundstelle: 'BZO Elgg, Art. 63 Abs. 1' },
    { mass: 'grenzAbstand', fokus: 'x/seite:3', ist: '6.1', grenze: '3.5', verletzt: false, fundstelle: 'BZO Elgg, Art. 47' },
    { mass: 'lichteHoehe', fokus: 'R1', ist: '2.5', grenze: '2.4', verletzt: false, fundstelle: '§ 304 Abs. 2 PBG' },
    { mass: 'vollgeschossZahl', fokus: 'G1', ist: '2', grenze: '2', verletzt: false },
  ];
  const punkte = baueIvhbAusPaket(paketWerteAus(mit)).flatMap((c) => c.punkte);
  const von = (nr: string) => punkte.find((p) => p.nr === nr)!;

  it('jede Fundstelle einmal, in der Reihenfolge der Urteile, wörtlich', () => {
    assert.deepEqual(von('7.1').fundstellen, ['BZO Elgg, Art. 47', 'BZO Elgg, Art. 63 Abs. 1']);
    assert.deepEqual(von('5.4').fundstellen, ['§ 304 Abs. 2 PBG']);
  });

  it('ohne Fundstelle im Paket: kein Feld, nichts erfunden', () => {
    assert.equal(von('6.1').fundstellen, undefined);
    assert.equal(baueIvhbAusPaket(paketWerteAus(urteile)).flatMap((c) => c.punkte).some((p) => p.fundstellen), false);
  });

  it('paketWerteAus nimmt nur Text, leer zählt nicht', () => {
    const w = paketWerteAus([{ mass: 'm', fokus: 'f', ist: '1', verletzt: false, fundstelle: '  ' }, { mass: 'm', fokus: 'g', ist: '1', verletzt: false, fundstelle: 7 }]);
    assert.deepEqual(w.urteile.map((u) => u.fundstelle), [undefined, undefined]);
  });
});

describe('REC.1: Rechtsgrundlage je Punkt aus dem Prüfpaket', () => {
  const ERL = 'https://w3id.org/ivhb/erlasse#';
  const s47 = { art: 'stelle', stelle: ERL + 'BZO_Elgg_Art47', label: 'BZO Elgg Art. 47', link: 'https://oerebdocs.zh.ch/documents?docid=1', stand: '2022-05-19' };
  const s63 = { art: 'stelle', stelle: ERL + 'BZO_Elgg_Art63_Abs1', label: 'BZO Elgg Art. 63 Abs. 1' };
  const mit = [
    { mass: 'grenzAbstand', fokus: 'x/seite:1', ist: '3.2', grenze: '3.5', verletzt: true, rechtsgrundlage: [s47, { art: 'begruendung', text: 'Entscheid David (D45)' }] },
    { mass: 'grenzAbstand', fokus: 'x/seite:2', ist: '6.0', grenze: '3.5', verletzt: false, rechtsgrundlage: [s63, s47] },
    { mass: 'grenzAbstand', fokus: 'x/seite:3', ist: '6.1', grenze: '3.5', verletzt: false, rechtsgrundlage: [{ art: 'stelle', stelle: 'x', label: ' ' }, { art: 'begruendung' }, 'kaputt'] },
    { mass: 'vollgeschossZahl', fokus: 'G1', ist: '2', grenze: '2', verletzt: false },
  ];
  const punkte = baueIvhbAusPaket(paketWerteAus(mit)).flatMap((c) => c.punkte);
  const von = (nr: string) => punkte.find((p) => p.nr === nr)!;

  it('jede Stelle und jede Begründung einmal, in der Reihenfolge der Urteile; Label, Link und Stand wie im Paket', () => {
    assert.deepEqual(von('7.1').rechtsgrundlagen, [s47, { art: 'begruendung', text: 'Entscheid David (D45)' }, s63]);
  });

  it('ohne Feld oder nur kaputte Einträge: kein Feld', () => {
    assert.equal(von('6.1').rechtsgrundlagen, undefined);
    const w = paketWerteAus([mit[2]]);
    assert.equal(w.urteile[0].rechtsgrundlage, undefined);
  });

  it('Variante B: eine Begründung gleich der Fundstelle steht nicht doppelt (Leerraum egal), eine andere bleibt', () => {
    const fs = 'Baurechtsbot (Atlas), BZO Elgg Art. 47';
    const b = [
      { mass: 'grenzAbstand', fokus: 'x/seite:1', ist: '3.2', grenze: '3.5', verletzt: true, fundstelle: fs, rechtsgrundlage: [{ art: 'begruendung', text: ' Baurechtsbot (Atlas),  BZO Elgg Art. 47' }] },
      { mass: 'grenzAbstand', fokus: 'x/seite:2', ist: '6.0', grenze: '3.5', verletzt: false, fundstelle: fs, rechtsgrundlage: [{ art: 'begruendung', text: 'Entscheid David (D45)' }] },
    ];
    const p = baueIvhbAusPaket(paketWerteAus(b)).flatMap((c) => c.punkte).find((x) => x.nr === '7.1')!;
    assert.deepEqual(p.fundstellen, [fs]);
    assert.deepEqual(p.rechtsgrundlagen, [{ art: 'begruendung', text: 'Entscheid David (D45)' }]);
    const nurGleich = baueIvhbAusPaket(paketWerteAus([b[0]])).flatMap((c) => c.punkte).find((x) => x.nr === '7.1')!;
    assert.equal(nurGleich.rechtsgrundlagen, undefined);
  });
});

describe('UI.5: Grenzabstand 0 über der Grenze', () => {
  const ga = [
    { mass: 'grenzAbstand', fokus: '4:seite:2', ist: '0', grenze: '3.5', verletzt: true },
    { mass: 'grenzAbstand', fokus: '4:seite:3', ist: '0', grenze: '3.5', verletzt: true },
    { mass: 'grenzAbstand', fokus: '1:seite:2', ist: '7.305', grenze: '4', verletzt: false },
  ];
  const p71 = (d?: object) => baueIvhbAusPaket(paketWerteAus(ga, d as never)).flatMap((c) => c.punkte).find((x) => x.nr === '7.1')!;
  it('mit abl:grenzUeberschreitung des Kerns: «überschreitet die Grenze um y m» (grösste der Seiten mit 0), ohne «min»', () => {
    const p = p71({ grenzUeberschreitung: { 'baukoerper:4:seite:2': 4.406, 'baukoerper:4:seite:3': 5.018, 'baukoerper:2:seite:1': 5.123 } });
    assert.deepEqual([p.ist, p.soll], ['überschreitet die Grenze um 5,02 m', undefined]);
  });
  it('ohne Überschreitung im Kern: Wert und Grenze wie bisher', () => {
    const p = p71();
    assert.deepEqual([p.ist, p.soll], ['0,00 m', '3,50 m / 4,00 m']);
  });
});

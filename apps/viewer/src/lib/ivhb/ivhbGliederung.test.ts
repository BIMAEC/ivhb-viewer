/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { LinienPunkt } from '../baurecht-kern/darstellung';

/** Lines of the kern for the Seiten 1 to 4 (LIN.1). */
const LINIEN = [1, 2, 3, 4].map((nr) => ({ mass: 'fassadenHoehe', fokus: `1:seite:${nr}`, von: [2700000, 1260000, 480] as LinienPunkt, nach: [2700000, 1260000, 488] as LinienPunkt }));
import { azAusPruefpaket, baueIvhbAusPaket, nullGrenzeText, NICHT_IM_PAKET, paketWerteAus, schlechtestes, urteilVon } from './ivhbGliederung';

// ALT.1/D42: the feedback comes only from the Prüfpaket (baueIvhbAusPaket); the tests of the reading of the viewer's own check
// (baueIvhbGliederung, Themenauswahl, Messlinien from its result, 8.2 without Prüfpaket, Lageplan) are gone with that check.

describe('Grenzwert «höchstens 0» als Satz (UI.32 C)', () => {
  const bl = (ist: number, verletzt: boolean, fundstelle?: string) => ({ mass: 'baulinienUeberschreitung', fokus: 'HAUS', ist, grenze: 0, verletzt, ...(fundstelle ? { fundstelle } : {}) });
  it('verletzt: Wert im Satz mit Fundstelle; eingehalten: «nicht»', () => {
    assert.equal(nullGrenzeText([bl(1.2, true, '§ 265 PBG')], 'm')?.ist, 'überschreitet die Baulinie um 1,20 m (nicht zulässig, § 265 PBG)');
    assert.equal(nullGrenzeText([bl(1.2, true)], 'm')?.ist, 'überschreitet die Baulinie um 1,20 m (nicht zulässig)');
    assert.equal(nullGrenzeText([bl(0, false)], 'm')?.ist, 'überschreitet die Baulinie nicht');
  });
  it('Gewässerraum in m²; mehrere Urteile: der grösste Wert', () => {
    const gr = (ist: number, verletzt: boolean) => ({ mass: 'gewaesserraumUeberschneidung', fokus: 'HAUS', ist, grenze: 0, verletzt, fundstelle: 'Art. 41c GSchV' });
    assert.equal(nullGrenzeText([gr(8.5, true)], 'm²')?.ist, 'ragt 8,50 m² in den Gewässerraum (nicht zulässig, Art. 41c GSchV)');
    assert.equal(nullGrenzeText([gr(0, false)], 'm²')?.ist, 'ragt nicht in den Gewässerraum');
    assert.equal(nullGrenzeText([gr(2, true), gr(8.5, true)], 'm²')?.ist, 'ragt 8,50 m² in den Gewässerraum (nicht zulässig, Art. 41c GSchV)');
  });
  it('Grenze ungleich 0 oder keine Urteile: kein Satz', () => {
    assert.equal(nullGrenzeText([{ mass: 'grenzAbstand', fokus: 'S', ist: 5, grenze: 4, verletzt: false }], 'm'), undefined);
    assert.equal(nullGrenzeText([], 'm'), undefined);
  });
});

describe('7.4 Gewässerraum (UI.32, ERS.2)', () => {
  const stelle = { art: 'stelle' as const, stelle: 'https://w3id.org/ivhb/erlasse#GSchV_41c_Abs1', label: 'Art. 41c Abs. 1 GSchV', link: 'https://www.fedlex.admin.ch/eli/cc/1998/2863_2863_2863' };
  const gw = (ist: number, verletzt: boolean) => ({ mass: 'gewaesserraumUeberschneidung', fokus: 'HAUS', ist, grenze: 0, verletzt, fundstelle: 'Art. 41c Abs. 1 GSchV', rechtsgrundlage: [stelle] });
  const punkt = (urteile: ReturnType<typeof gw>[]) => baueIvhbAusPaket(paketWerteAus(urteile, { grundstueckM2: 500, geschosse: [], raeume: [], seiten: [], messlinien: [] } as never)).flatMap((c) => c.punkte).find((p) => p.nr === '7.4');
  it('verletzt: Satz mit Fläche und Fundstelle, Link in den Rechtsgrundlagen', () => {
    const p = punkt([gw(8.54, true)]);
    assert.equal(p?.urteil, 'verletzt');
    assert.equal(p?.ist, 'ragt 8,54 m² in den Gewässerraum (nicht zulässig, Art. 41c Abs. 1 GSchV)');
    assert.equal(p?.soll, undefined);
    assert.equal(p?.rechtsgrundlagen?.[0].art === 'stelle' && p.rechtsgrundlagen[0].link, stelle.link);
  });
  it('eingehalten: «ragt nicht in den Gewässerraum»; ohne Urteil kein Punkt', () => {
    assert.equal(punkt([gw(0, false)])?.ist, 'ragt nicht in den Gewässerraum');
    assert.equal(punkt([]), undefined);
  });
});

describe('Urteil', () => {
  it('urteilVon und schlechtestes', () => {
    assert.equal(urteilVon(undefined), 'offen');
    assert.equal(urteilVon(true, true), 'knapp');
    assert.equal(urteilVon(false), 'verletzt');
    assert.equal(schlechtestes(['ok', 'knapp', 'offen']), 'knapp');
    assert.equal(schlechtestes([]), 'offen');
  });
});

describe('8.2 aus dem Prüfpaket (TS.V10: der Kern führt)', () => {
  const urteile = [
    { mass: 'baumassenziffer', ist: 1.1, grenze: 1.5, verletzt: false },
    { mass: 'ausnuetzungsziffer', ist: 0.3101, grenze: 0.3, verletzt: true, fokus: 'urn:za:x:parzelle' },
  ];
  it('liest die Ausnützungsziffer aus den Urteilen', () => {
    assert.deepEqual(azAusPruefpaket(urteile), { ist: 0.3101, grenze: 0.3, verletzt: true });
    assert.equal(azAusPruefpaket([urteile[0]]), undefined);
    assert.equal(azAusPruefpaket(undefined), undefined);
  });
  const darstellung = {
    grundstueckM2: 699.95,
    azFlaecheM2: 93.643, // DAR.9: the sum as the kern gives it (ivhb:anrechenbareGeschossflaeche)
    baumasseM3: 769.945, // DAR.9b: ivhb:bauvolumenUeberTerrainGrundstueck
    geschosse: [
      { guid: 'G1', name: 'EG', art: 'Vollgeschoss', flaecheM2: 73.643, angerechnetM2: 73.643 },
      { guid: 'G2', name: 'OG', art: 'Vollgeschoss', flaecheM2: 120, angerechnetM2: 20 },
      { guid: 'G3', name: 'DG', art: 'Dachgeschoss', flaecheM2: 5 }, // ohne angerechneten Teil: zählt nicht in die Summe
    ],
    raeume: [],
    seiten: [],
    messlinien: [],
  };
  it('liest Flächen und Grundstücksfläche aus dem Regelgraphen dazu; DAR.9: die Summe des Kerns, nicht über die Geschosse summiert', () => {
    assert.deepEqual(azAusPruefpaket(urteile, darstellung), { ist: 0.3101, grenze: 0.3, verletzt: true, flaecheM2: 93.643, grundstueckM2: 699.95 });
    assert.deepEqual(azAusPruefpaket(urteile, { ...darstellung, azFlaecheM2: undefined }), { ist: 0.3101, grenze: 0.3, verletzt: true, grundstueckM2: 699.95 });
  });
  it('DAR.9: 8.3 Baumasse und Grundstücksfläche aus dem Regelgraphen, ohne Summe «nicht im Prüfpaket»', () => {
    const p = baueIvhbAusPaket(paketWerteAus(urteile, darstellung)).flatMap((c) => c.punkte).find((x) => x.nr === '8.3');
    assert.match(p?.text ?? '', /^Baumasse über dem Terrain 769,9 m³ geteilt durch die Grundstücksfläche 699,95 m²\./);
    assert.equal(p?.kontrolle?.art === 'ziffer' ? p.kontrolle.erklaerung : undefined, '769,9 m³ ÷ 699,95 m²');
    const ohne = baueIvhbAusPaket(paketWerteAus(urteile, { ...darstellung, baumasseM3: undefined })).flatMap((c) => c.punkte).find((x) => x.nr === '8.3');
    assert.match(ohne?.text ?? '', /Baumasse über dem Terrain \(nicht im Prüfpaket\)/);
    assert.equal(ohne?.kontrolle?.art === 'ziffer' ? ohne.kontrolle.erklaerung : undefined, 'nicht im Prüfpaket');
  });
  it('zeigt Wert, Urteil und Flächen des Prüfpakets, nicht die der Anzeige', () => {
    const punkte = baueIvhbAusPaket(paketWerteAus(urteile, darstellung)).flatMap((c) => c.punkte);
    const p = punkte.find((x) => x.nr === '8.2');
    assert.equal(p?.ist, '0,31');
    assert.equal(p?.soll, '0,30');
    assert.equal(p?.urteil, 'verletzt');
    assert.match(p?.text ?? '', /^AZ = 93,6 m² ÷ 699,95 m² = 0,31 \(0,30\)$/);
    assert.doesNotMatch(p?.text ?? '', /zählen nicht/); // DAR.9: the Normalgeschossfläche is not shown (no value of the kern)
    assert.doesNotMatch(p?.text ?? '', /150/);
    assert.equal(p?.kontrolle?.art === 'ziffer' ? p.kontrolle.erklaerung : undefined, '93,6 m² ÷ 699,95 m²');
    assert.equal(p?.kontrolle?.art === 'ziffer' ? p.kontrolle.ist : undefined, 0.3101);
    assert.equal(punkte.find((x) => x.nr === '8.1'), undefined); // UI.16: the Grundstücksfläche stands in the calculation of 8.2
  });
  it('mit Urteil, aber ohne Flächen im Prüfpaket: «nicht im Prüfpaket», keine eigene Fläche', () => {
    const p = baueIvhbAusPaket(paketWerteAus(urteile)).flatMap((c) => c.punkte).find((x) => x.nr === '8.2');
    assert.match(p?.text ?? '', /nicht im Prüfpaket/);
    assert.doesNotMatch(p?.text ?? '', /150/);
    assert.equal(p?.kontrolle?.art === 'ziffer' ? p.kontrolle.erklaerung : undefined, 'nicht im Prüfpaket');
  });
});

describe('Kapitel 4 bis 8 aus dem Prüfpaket (TS.V10b, Richterswil M0)', () => {
  const urteile = [
    { mass: 'gebaeudeLaenge', fokus: 'HAUS', ist: 10, grenze: 30, verletzt: false },
    { mass: 'fassadenHoehe', fokus: '1:seite:1', ist: 6.421, grenze: 7.5, verletzt: false },
    { mass: 'fassadenHoehe', fokus: '1:seite:2', ist: 10.111, grenze: 12, verletzt: false },
    { mass: 'fassadenHoehe', fokus: '1:seite:3', ist: 8.627, grenze: 7.5, verletzt: true },
    { mass: 'fassadenHoehe', fokus: '1:seite:4', ist: 9.615, grenze: 12, verletzt: false },
    { mass: 'lichteHoehe', fokus: 'R1', ist: 2.65, grenze: 2.4, verletzt: false },
    { mass: 'lichteHoehe', fokus: 'R2', ist: 2.7, grenze: 2.4, verletzt: false },
    { mass: 'lichteHoeheHalbeFlaeche', fokus: 'R3', ist: 2.769, grenze: 2.4, verletzt: false },
    { mass: 'vollgeschossZahl', fokus: 'HAUS', ist: 2, grenze: 2, verletzt: false },
    { mass: 'grenzAbstand', fokus: '1:seite:1', ist: 5.752, grenze: 4, verletzt: false },
    { mass: 'grenzAbstand', fokus: '1:seite:3', ist: 9.752, grenze: 8, verletzt: false },
    { mass: 'ausnuetzungsziffer', fokus: 'urn:za:x:parzelle', ist: 0.256185, grenze: 0.3, verletzt: false },
  ];
  const darstellung = {
    grundstueckM2: 569.9,
    geschosse: [
      { guid: 'G1', name: 'EG', art: 'Vollgeschoss', flaecheM2: 73.643, angerechnetM2: 73.643 },
      { guid: 'G0', name: 'UG', art: 'Untergeschoss', flaecheM2: 0, angerechnetM2: 0 },
    ],
    raeume: [{ guid: 'R3', name: 'Estrich' }],
    seiten: [
      { fokus: '1:seite:1', giebelseite: false },
      { fokus: '1:seite:2', giebelseite: true },
      { fokus: '1:seite:3', giebelseite: false, hauptwohnseite: true },
      { fokus: '1:seite:4', giebelseite: true },
    ],
    messlinien: LINIEN,
  };
  const punkte = baueIvhbAusPaket(paketWerteAus(urteile, darstellung)).flatMap((c) => c.punkte);
  const punkt = (nr: string, titel?: string) => punkte.find((p) => p.nr === nr && (titel === undefined || p.titel === titel));

  it('Länge aus dem Prüfpaket, die Breite «nicht im Prüfpaket»', () => {
    const l = punkt('4.1');
    assert.deepEqual([l?.ist, l?.soll, l?.urteil, l?.masslinieWert], ['10,00 m', '30,00 m', 'ok', 10]);
    const b = punkt('4.2');
    assert.deepEqual([b?.ist, b?.urteil, b?.masslinie], [NICHT_IM_PAKET, 'offen', undefined]);
  });
  it('Fassadenhöhe trauf- und giebelseitig nach ivhb:giebelseite des Kerns, Seite 3 mit 8,63 m', () => {
    const trauf = punkt('5.2', 'Fassadenhöhe');
    assert.deepEqual([trauf?.ist, trauf?.soll, trauf?.urteil, trauf?.masslinie, trauf?.masslinieWert], ['8,63 m', '7,50 m', 'verletzt', 'fassadenhoehe', 8.627]);
    assert.match(trauf?.text ?? '', /^An einer Fassade verletzt: 8,63 m, zulässig 7,50 m; an einer Fassade eingehalten: 6,42 m, zulässig 7,50 m/);
    const giebel = punkt('5.2', 'Fassadenhöhe giebelseitig');
    assert.deepEqual([giebel?.ist, giebel?.soll, giebel?.urteil, giebel?.masslinie], ['10,11 m', '12,00 m', 'ok', 'giebelhoehe']);
  });
  it('lichte Höhe: alle Räume des Prüfpakets, auch über der halben Fläche', () => {
    const lh = punkt('5.4');
    assert.equal(lh?.ist, '3 von 3 Räumen ≥ Mindestmass');
    assert.deepEqual(lh?.ziele?.map((z) => z.label), ['Raum ohne Namen 1', 'Raum ohne Namen 2', 'Estrich (über der halben Fläche)']); // D42: names only where the Prüfpaket has them
    assert.deepEqual([lh?.masslinieRaum, lh?.masslinieWert], ['R1', 2.65]);
  });
  it('Vollgeschosse: Zahl und Geschossarten aus dem Prüfpaket', () => {
    const vg = punkt('6.1');
    assert.deepEqual([vg?.ist, vg?.soll, vg?.urteil], ['2', '2', 'ok']);
    assert.deepEqual(vg?.vgGeschosse?.map((g) => [g.guid, g.zaehlt, g.grund]), [['G1', true, 'Vollgeschoss'], ['G0', false, 'Untergeschoss']]);
  });
  it('kein Wert der Viewer-Prüfung in den Kapiteln 4 bis 8', () => {
    for (const p of punkte) {
      assert.doesNotMatch(`${p.ist ?? ''} | ${p.soll ?? ''}`, /14,00|8,01|8,10|0,21|12,00 m \|/, `${p.nr} ${p.titel}`);
      assert.doesNotMatch(p.text ?? '', /Anzeige der Viewer-Prüfung/);
    }
    assert.equal(punkt('8.2')?.ist, '0,26');
  });
});

describe('Prüferpunkte TS.V10b: nur Werte des Prüfpakets, keine eigene Zuordnung', () => {
  const urteile = [
    { mass: 'gebaeudeLaenge', fokus: 'HAUS', ist: 10, grenze: 30, verletzt: false },
    { mass: 'gebaeudeBreite', fokus: 'HAUS', ist: 8.444, grenze: 20, verletzt: false },
    { mass: 'gesamtHoehe', fokus: 'HAUS', ist: 9.876, grenze: 9, verletzt: true },
    { mass: 'fassadenHoehe', fokus: '1:seite:1', ist: 6.421, grenze: 7.5, verletzt: false },
    { mass: 'fassadenHoehe', fokus: '1:seite:2', ist: 10.111, grenze: 12, verletzt: false },
    { mass: 'fassadenHoehe', fokus: '1:seite:5', ist: 7.9, grenze: 7.5, verletzt: true },
    { mass: 'grenzAbstand', fokus: '1:seite:1', ist: 5.752, grenze: 4, verletzt: false },
  ];
  const darstellung = {
    geschosse: [],
    raeume: [],
    seiten: [{ fokus: '1:seite:1', giebelseite: false }, { fokus: '1:seite:2', giebelseite: true }, { fokus: '1:seite:5' }],
    messlinien: [],
  };
  const punkte = baueIvhbAusPaket(paketWerteAus(urteile, darstellung)).flatMap((c) => c.punkte);
  const punkt = (nr: string, titel?: string) => punkte.find((p) => p.nr === nr && (titel === undefined || p.titel === titel));

  it('4.2 Breite und 5.1 Gesamthöhe aus dem Prüfpaket, wenn es sie hat', () => {
    const b = punkt('4.2');
    assert.deepEqual([b?.ist, b?.soll, b?.urteil, b?.masslinie, b?.masslinieWert], ['8,44 m', '20,00 m', 'ok', undefined, 8.444]);
    const h = punkt('5.1');
    assert.deepEqual([h?.ist, h?.soll, h?.urteil, h?.masslinie, h?.masslinieWert], ['9,88 m', '9,00 m', 'verletzt', undefined, 9.876]);
  });
  it('eine Seite ohne giebelseite zählt nicht als traufseitig, sondern sagt «nicht im Prüfpaket»', () => {
    assert.match(punkt('5.2', 'Fassadenhöhe')?.text ?? '', /^An einer Fassade eingehalten: 6,42 m, zulässig 7,50 m\./);
    assert.match(punkt('5.2', 'Fassadenhöhe giebelseitig')?.text ?? '', /10,11 m/);
    const offen = punkte.find((p) => p.nr === '5.2' && p.titel.includes(NICHT_IM_PAKET));
    assert.deepEqual([offen?.ist, offen?.urteil, offen?.masslinie], ['7,90 m', 'verletzt', undefined]);
    assert.match(offen?.text ?? '', /7,90 m.*Ob trauf- oder giebelseitig: nicht im Prüfpaket\./);
  });
  it('7.1: ohne Messlinie des Kerns kein Lageplan und keine Linie, die Seiten sagen «nicht im Prüfpaket»', () => {
    const g = punkt('7.1');
    assert.deepEqual([g?.kontrolle, g?.masslinie, g?.messlinien], [undefined, undefined, undefined]);
    assert.match(g?.masslinieFehlt ?? '', /^Messlinie im 3D: nicht im Prüfpaket\./);
    assert.match(g?.text ?? '', /^An einer Fassade eingehalten: 5,75 m, min 4,00 m\. Messlinien im Plan: nicht im Prüfpaket\./);
  });
  // LIN.1: fehlt einem Punkt mit Linie im Regelgraphen die Linie, wird dieser Test rot (Regression ALT.1: grundrissRing)
  it('jeder Punkt, für den der Kern eine Linie liefert, zeichnet genau diese, mit Wert, Grenze und Urteil des Kerns', () => {
    const von = [2700010, 1260020, 480] as [number, number, number], nach = [2700010, 1260020, 489.876] as [number, number, number];
    const v2 = [2700010, 1260020] as [number, number], n2 = [2700010, 1260014.248] as [number, number];
    const linie = (mass: string, fokus: string, a: LinienPunkt, b: LinienPunkt) => ({ mass, fokus, von: a, nach: b });
    const mitLinien = {
      ...darstellung,
      seiten: [{ fokus: '1:seite:1', giebelseite: false, hauptwohnseite: true }, { fokus: '1:seite:2', giebelseite: true }, { fokus: '1:seite:5' }],
      messlinien: [
        linie('gebaeudeLaenge', 'HAUS', v2, n2), linie('gebaeudeBreite', 'HAUS', v2, n2), linie('gesamtHoehe', 'HAUS', von, nach),
        linie('fassadenHoehe', '1:seite:1', von, nach), linie('fassadenHoehe', '1:seite:2', von, nach), linie('grenzAbstand', '1:seite:1', v2, n2),
      ],
    };
    const alle = baueIvhbAusPaket(paketWerteAus(urteile, mitLinien)).flatMap((c) => c.punkte);
    const p = (nr: string, titel?: string) => alle.find((x) => x.nr === nr && (titel === undefined || x.titel === titel));
    for (const [nr, titel, art] of [['4.1', undefined, 'laenge'], ['4.2', undefined, 'breite'], ['5.1', undefined, 'gesamthoehe'], ['5.2', 'Fassadenhöhe', 'fassadenhoehe'], ['5.2', 'Fassadenhöhe giebelseitig', 'giebelhoehe'], ['7.1', undefined, 'grenzabstand']] as const) {
      const x = p(nr, titel);
      assert.deepEqual([x?.masslinie, x?.messlinien?.length, x?.masslinieFehlt], [art, 1, undefined], `${nr} ${titel ?? ''}`);
    }
    assert.deepEqual(p('5.1')?.messlinien, [{ fokus: 'HAUS', von, nach, laenge: 9.876, soll: 9, ok: false }]);
    assert.deepEqual(p('7.1')?.messlinien, [{ fokus: '1:seite:1', von: v2, nach: n2, laenge: 5.752, soll: 4, ok: true }]);
    assert.doesNotMatch(p('7.1')?.text ?? '', /Messlinien im Plan/);
  });
  it('verwirft die Anzeige eine Linie (Länge nicht der Istwert), sagt der Knopf genau das', () => {
    const verworfen = { mass: 'grenzAbstand', fokus: '1:seite:1', laenge: 5.761, ist: 5.752 };
    const GRUND = 'Nicht gezeichnet, weil die Länge der Linie nicht der Istwert ist: Linie 5,76 m, Istwert 5,75 m';
    const punkt71 = (us: typeof urteile, linien: typeof LINIEN) =>
      baueIvhbAusPaket(paketWerteAus(us, { ...darstellung, messlinien: linien, linienVerworfen: [verworfen] })).flatMap((c) => c.punkte).find((x) => x.nr === '7.1');
    const keine = punkt71(urteile, []);
    assert.deepEqual([keine?.masslinie, keine?.masslinieFehlt], [undefined, `Messlinie im 3D: ${GRUND}.`]);
    assert.doesNotMatch(keine?.text ?? '', /Messlinien im Plan: nicht im Prüfpaket/);
    // eine zweite Seite mit Linie: der Knopf zeichnet sie und nennt den Grund für die andere
    const zweite = { mass: 'grenzAbstand', fokus: '1:seite:2', ist: 6, grenze: 4, verletzt: false };
    const teils = punkt71([...urteile, zweite], [{ mass: 'grenzAbstand', fokus: '1:seite:2', von: [0, 0], nach: [0, 6] }]);
    assert.deepEqual([teils?.masslinie, teils?.messlinien?.length, teils?.masslinieVerworfen, teils?.masslinieFehlt], ['grenzabstand', 1, GRUND, undefined]);
  });
  it('DAR.1: Linie, Fläche, Bauteil, Seite, Räume und Geschosse je Mass, mit dem Urteil', () => {
    const u = (mass: string, fokus: string, ist: number, verletzt = false) => ({ mass, fokus, ist, grenze: 1, verletzt });
    const von = [0, 0] as [number, number], nach = [0, 5] as [number, number];
    const ringe = [[[0, 0], [1, 0], [1, 1]] as LinienPunkt[]];
    const us = [
      u('baulinienUeberschreitung', 'HAUS', 0), u('gebaeudeAbstandGebaeude', '1:seite:1', 5, true), u('ueberbauungsziffer', 'P', 0.2, true), u('dachNeigung', 'HAUS', 30, true),
      u('dachaufbautenAnteil', '1:seite:1', 0.2), u('wohnanteil', 'P', 1), u('dachgeschossZahl', 'HAUS', 1), u('untergeschossZahl', 'HAUS', 1), u('strassenAbstand', '1:seite:1', 3),
      u('fassadenHoehe', '1:seite:1', 8), u('baumassenziffer', 'P', 1.2, true),
    ];
    const alle = baueIvhbAusPaket(paketWerteAus(us, {
      geschosse: [{ guid: 'UG', art: 'Untergeschoss' }, { guid: 'DG', art: 'Dachgeschoss' }], raeume: [], seiten: [{ fokus: '1:seite:1', giebelseite: false, bruestung: true }],
      messlinien: [{ mass: 'baulinienUeberschreitung', fokus: 'HAUS', von, nach, abstand: 5 }, { mass: 'gebaeudeAbstandGebaeude', fokus: '1:seite:1', von, nach }],
      flaechen: [{ mass: 'ueberbauungsziffer', fokus: 'P', ringe, wert: 0.5, einheit: 'm²' }, { mass: 'baumassenziffer', fokus: 'P', ringe, wert: 9, einheit: 'm³' }],
      bauteile: [{ mass: 'dachNeigung', fokus: 'HAUS', guids: ['D1', 'D2'] }],
      orte: [{ mass: 'dachaufbautenAnteil', fokus: '1:seite:1', seite: '1:seite:1', von, nach }, { mass: 'fassadenHoehe', fokus: '1:seite:1', seite: '1:seite:1', von, nach }],
      zaehlt: { dachgeschossZahl: ['Dachgeschoss'], untergeschossZahl: ['Untergeschoss'] }, zaehltNurMit: { untergeschossZahl: ['UG'] },
    })).flatMap((c) => c.punkte);
    const p = (titel: string) => alle.find((x) => x.titel === titel)!;
    const linie = p('Baulinien (Überschreitung)');
    assert.deepEqual([linie.nr, linie.masslinie, linie.messlinien], ['7.3', 'messlinie', [{ fokus: 'HAUS', von, nach, laenge: 5, ok: true, text: 'Überschreitung 0, Abstand 5,00 m' }]]);
    const ga = alle.find((x) => x.nr === '7.2')!;
    assert.deepEqual([ga.masslinie, ga.messlinien?.[0].ok], ['messlinie', false]);
    assert.deepEqual([p('Überbauungsziffer').masslinie, p('Überbauungsziffer').flaechen], ['flaeche', [{ mass: 'ueberbauungsziffer', fokus: 'P', ringe, wert: 0.5, einheit: 'm²', ok: false }]]);
    const bm = alle.find((x) => x.nr === '8.3')!;
    assert.deepEqual([bm.masslinie, bm.flaechen?.[0].einheit, bm.flaechen?.[0].ok], ['flaeche', 'm³', false]);
    assert.deepEqual([p('Dachneigung (Grad)').masslinie, p('Dachneigung (Grad)').bauteile], ['bauteil', [{ guid: 'D1', ok: false }, { guid: 'D2', ok: false }]]);
    assert.deepEqual([p('Dachaufbauten Schrägdach (Anteil Fassadenlänge)').masslinie, p('Dachaufbauten Schrägdach (Anteil Fassadenlänge)').orte?.[0].text], ['seite', '0,20 (max 1,00)']);
    assert.equal(p('Wohnanteil (Anteil)').masslinie, 'raeume');
    assert.deepEqual(p('Dachgeschosse (Anzahl)').vgGeschosse?.map((g) => [g.guid, g.zaehlt]), [['UG', false], ['DG', true]]);
    assert.deepEqual(alle.find((x) => x.nr === '6.2')!.vgGeschosse?.map((g) => [g.guid, g.zaehlt]), [['UG', true], ['DG', false]]);
    const ohneRaum = baueIvhbAusPaket(paketWerteAus([u('untergeschossZahl', 'HAUS', 0)], { geschosse: [{ guid: 'UG', art: 'Untergeschoss' }], raeume: [], seiten: [], messlinien: [], zaehlt: { untergeschossZahl: ['Untergeschoss'] }, zaehltNurMit: { untergeschossZahl: [] } }));
    assert.deepEqual(ohneRaum.flatMap((c) => c.punkte).find((x) => x.nr === '6.2')!.vgGeschosse?.map((g) => [g.zaehlt, g.grund]), [[false, 'Untergeschoss ohne anrechenbaren Raum']]);
    const fh = p('Fassadenhöhe');
    assert.deepEqual([fh.masslinie, fh.masslinieVerworfen], ['seite', 'Massgebend ist eine Absturzsicherung, dafür liefert der Kern keine Linie']);
    assert.match(p('Strassenabstand (m)').masslinieFehlt ?? '', /nicht im Prüfpaket/);
  });
  it('ist eine Absturzsicherung massgebend, sagt der Knopf das; ohne Linie sonst «nicht im Prüfpaket»', () => {
    const b = { ...darstellung, seiten: [{ fokus: '1:seite:1', giebelseite: false, bruestung: true }, { fokus: '1:seite:2', giebelseite: true }, { fokus: '1:seite:5' }] };
    const alle = baueIvhbAusPaket(paketWerteAus(urteile, b)).flatMap((c) => c.punkte);
    assert.match(alle.find((x) => x.nr === '5.2' && x.titel === 'Fassadenhöhe')?.masslinieFehlt ?? '', /Absturzsicherung/);
    assert.match(alle.find((x) => x.nr === '5.2' && x.titel === 'Fassadenhöhe giebelseitig')?.masslinieFehlt ?? '', /nicht im Prüfpaket/);
  });
});

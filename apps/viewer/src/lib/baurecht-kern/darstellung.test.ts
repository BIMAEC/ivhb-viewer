/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { darstellungAusQuads, fassadenName, linieAusWkt, ringeAusFlaeche } from './darstellung';

const I = 'https://w3id.org/ivhb#';
const A = 'https://w3id.org/ivhb/ableitung#';
const q = (s: string, p: string, o: string) => ({ subject: { value: s }, predicate: { value: p }, object: { value: o } });

describe('darstellungAusQuads (Werte aus dem Regelgraphen des Kerns, Elgg M0)', () => {
  const quads = [
    q('urn:za:EFH_M0_elgg:parzelle', I + 'anrechenbareGrundstuecksflaeche', '699.95'),
    q('urn:za:EFH_M0_elgg:parzelle', I + 'ausnuetzungsziffer', '0.208586327594828202'),
    q('urn:ifc:EG', I + 'azGeschossflaeche', '73.643'),
    q('urn:ifc:EG', I + 'azGeschossflaecheAngerechnet', '73.643'),
    q('urn:ifc:EG', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', 'https://w3id.org/bot#Storey'),
    q('urn:ifc:EG', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', I + 'Vollgeschoss'),
    q('urn:ifc:EG', 'http://www.w3.org/2000/01/rdf-schema#label', 'EG'),
    q('urn:ifc:EG', 'https://w3id.org/bot#hasSpace', 'urn:ifc:R1'),
    q('urn:ifc:DG', I + 'azGeschossflaeche', '0'),
    q('urn:ifc:DG', I + 'azGeschossflaecheAngerechnet', '0'),
    q('urn:ifc:DG', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', I + 'Dachgeschoss'),
    q('urn:ifc:R1', A + 'raumflaeche', '13.229'),
    q('urn:ifc:R1', A + 'azAnrechenbar', 'false'),
    q('urn:ifc:Haus', 'http://www.w3.org/2000/01/rdf-schema#label', 'Einfamilienhaus'),
  ];
  const d = darstellungAusQuads(quads);

  it('DAR.9: liest die Summen des Kerns an der Parzelle (nur Darstellung)', () => {
    const e = darstellungAusQuads([q('urn:za:x:parzelle', I + 'bauvolumenUeberTerrainGrundstueck', '836.403'), q('urn:za:x:parzelle', I + 'anrechenbareGeschossflaeche', '200.037')]);
    assert.deepEqual([e.baumasseM3, e.azFlaecheM2], [836.403, 200.037]);
    assert.deepEqual([d.baumasseM3, d.azFlaecheM2], [undefined, undefined]);
  });
  it('liest Grundstücksfläche, Geschosse und Räume', () => {
    assert.equal(d.grundstueckM2, 699.95);
    assert.deepEqual(d.geschosse, [
      { guid: 'EG', flaecheM2: 73.643, angerechnetM2: 73.643, art: 'Vollgeschoss', name: 'EG' },
      { guid: 'DG', flaecheM2: 0, angerechnetM2: 0, art: 'Dachgeschoss' },
    ]);
    assert.deepEqual(d.raeume, [{ guid: 'R1', flaecheM2: 13.229, anrechenbar: false, geschoss: 'EG' }]);
  });

  it('ein Geschoss nur mit Geschossart (ohne Fläche) steht da, der Raumname kommt ohne rdfs:label aus ivhb:raumName (D60)', () => {
    const x = darstellungAusQuads([
      q('urn:ifc:OG', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', I + 'Vollgeschoss'),
      q('urn:ifc:R2', A + 'raumflaeche', '12'),
      q('urn:ifc:R2', I + 'raumName', 'Zimmer'),
    ]);
    assert.deepEqual(x.geschosse, [{ guid: 'OG', art: 'Vollgeschoss' }]);
    assert.deepEqual(x.raeume, [{ guid: 'R2', flaecheM2: 12, name: 'Zimmer' }]);
  });

  it('ein Element nur mit Namen wird weder Geschoss noch Raum', () => {
    assert.ok(!d.geschosse.some((g) => g.guid === 'Haus') && !d.raeume.some((r) => r.guid === 'Haus'));
  });
});

describe('darstellungAusQuads: Seiten (TS.V10b)', () => {
  const S = 'urn:baukoerper:1:seite:';
  const regeln = [
    q(S + '1', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', I + 'Fassadenabschnitt'),
    q(S + '1', I + 'giebelseite', 'true'),
    q(S + '3', I + 'giebelseite', 'false'),
    q(S + '3', I + 'istHauptwohnseite', 'true'),
    q('urn:ifc:R1', 'http://www.w3.org/2000/01/rdf-schema#label', 'Wohnen'),
    q('urn:ifc:R1', A + 'raumflaeche', '20'),
  ];
  const d = darstellungAusQuads(regeln);
  it('liest Giebelseite und Hauptwohnseite je Seite', () => {
    assert.deepEqual(d.seiten, [
      { fokus: '1:seite:1', giebelseite: true },
      { fokus: '1:seite:3', giebelseite: false, hauptwohnseite: true },
    ]);
  });
  it('gibt Räumen ihren Namen', () => {
    assert.deepEqual(d.raeume, [{ guid: 'R1', name: 'Wohnen', flaecheM2: 20 }]);
  });
});

describe('Messlinien des Kerns (LIN.1)', () => {
  it('liest Anfang und Ende eines LINESTRING, auch mit CRS vorne', () => {
    assert.deepEqual(linieAusWkt('LINESTRING(2700010 1260020, 2700010 1260014.248)'), { von: [2700010, 1260020], nach: [2700010, 1260014.248] });
    assert.deepEqual(
      linieAusWkt('<http://www.opengis.net/def/crs/EPSG/0/2056> LINESTRING (1 2, 3 4, 5 6)'),
      { von: [1, 2], nach: [5, 6] },
    );
  });
  it('lehnt anderes ab', () => {
    assert.equal(linieAusWkt('POINT(1 2)'), undefined);
    assert.equal(linieAusWkt('LINESTRING(1 2)'), undefined);
    assert.equal(linieAusWkt('LINESTRING(1 x, 3 4)'), undefined);
  });
  it('liest die Höhe mit', () => {
    assert.deepEqual(linieAusWkt('LINESTRING Z (1 2 3, 1 2 9)'), { von: [1, 2, 3], nach: [1, 2, 9] });
  });
  it('gibt je Urteil die Linie seines Masses, an der Hauptwohnseite die lotrechte (ivhb:istAus), und keine, deren Länge nicht der Istwert ist', () => {
    const S = 'urn:baukoerper:1:seite:', T = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
    const pruefung = (id: string, mass: string, fokus: string, ist: string, gw: string) => [
      q(id, T, I + 'Pruefung'), q(id, I + 'fuerMass', I + mass), q(id, I + 'fokus', fokus), q(id, I + 'ist', ist), q(id, I + 'grundwert', gw),
    ];
    const d = darstellungAusQuads([
      q(A + 'grenzAbstandMesslinie', A + 'linieVon', I + 'grenzAbstand'),
      q(A + 'grenzAbstandLotrechtMesslinie', A + 'linieVon', A + 'grenzAbstandLotrecht'),
      q(A + 'gesamtHoeheMesslinie', A + 'linieVon', I + 'gesamtHoehe'),
      q('urn:gross', I + 'istAus', A + 'grenzAbstandLotrecht'),
      q(S + '1', A + 'grenzAbstandMesslinie', 'LINESTRING(10 20, 10 14)'), q(S + '1', A + 'grenzAbstandLotrecht', '6.5'), q(S + '1', A + 'grenzAbstandLotrechtMesslinie', 'LINESTRING(10 20, 10 13.5)'),
      q(S + '2', A + 'grenzAbstandMesslinie', 'LINESTRING(10 20, 10 14)'),
      q(S + '3', A + 'grenzAbstandMesslinie', 'LINESTRING(10 20, 10 14)'),
      q('urn:ifc:HAUS', A + 'gesamtHoeheMesslinie', 'LINESTRING Z (1 2 480, 1 2 489)'),
      ...pruefung('m1', 'grenzAbstand', S + '1', '6.5', 'urn:gross'),
      ...pruefung('m2', 'grenzAbstand', S + '2', '6', 'urn:klein'),
      ...pruefung('m3', 'grenzAbstand', S + '3', '5', 'urn:klein'),
      ...pruefung('m4', 'gesamtHoehe', 'urn:ifc:HAUS', '9', 'urn:gh'),
    ]);
    assert.deepEqual(d.messlinien, [
      { mass: 'grenzAbstand', fokus: '1:seite:1', von: [10, 20], nach: [10, 13.5], lotrecht: { von: [10, 20], nach: [10, 13.5], laenge: 6.5 } },
      { mass: 'grenzAbstand', fokus: '1:seite:2', von: [10, 20], nach: [10, 14] },
      { mass: 'gesamtHoehe', fokus: 'HAUS', von: [1, 2, 480], nach: [1, 2, 489] },
    ]);
    assert.deepEqual(d.linienVerworfen, [{ mass: 'grenzAbstand', fokus: '1:seite:3', laenge: 6, ist: 5 }]);
  });
});

describe('DAR.1: Linien an Seite und Aussage, Flächen, Bauteile, Seiten, Geschossklassen, Gewerbeanteil', () => {
  const S = 'urn:baukoerper:1:seite:', T = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#', H = 'urn:ifc:HAUS', P = 'urn:parzelle', WKT = 'http://www.opengis.net/ont/geosparql#asWKT';
  const pruefung = (mass: string, fokus: string, ist: string) => {
    const id = `urn:p:${mass}:${fokus}`;
    return [q(id, T + 'type', I + 'Pruefung'), q(id, I + 'fuerMass', I + mass), q(id, I + 'fokus', fokus), q(id, I + 'ist', ist)];
  };
  const basis = [
    q(A + 'baulinienAbstandMesslinie', A + 'linieVon', I + 'baulinienAbstand'), q(A + 'baulinienAbstandMesslinie', A + 'linieVon', I + 'baulinienUeberschreitung'),
    q(A + 'gebaeudeAbstandMesslinie', A + 'linieVon', I + 'gebaeudeAbstandGebaeude'), q(A + 'gebaeudeAbstandMesslinie', A + 'linieVon', I + 'gebaeudeAbstandKleinbaute'),
    q(S + '1', I + 'seiteVon', H), q(S + '2', I + 'seiteVon', H), q(H, I + 'stehtAuf', P),
    q(S + '1', WKT, 'LINESTRING(0 0, 9 0)'), q(S + '2', WKT, 'LINESTRING(9 0, 9 9)'),
    q(I + 'baulinienUeberschreitung', I + 'ueberschreitungVon', I + 'baulinienAbstand'), q(S + '2', A + 'baulinienAbstandMesslinie', 'LINESTRING(0 0, 0 7)'),
  ];

  it('Überschreitung: die Linie des Kerns am Gebäude; bei 0 als Abstand', () => {
    const amHaus = q(H, A + 'baulinienAbstandMesslinie', 'LINESTRING(0 0, 0 2)'), wert = q(H, I + 'baulinienAbstand', '2');
    const d = darstellungAusQuads([...basis, amHaus, ...pruefung('baulinienUeberschreitung', H, '2')]);
    assert.deepEqual(d.messlinien, [{ mass: 'baulinienUeberschreitung', fokus: 'HAUS', von: [0, 0], nach: [0, 2] }]);
    const null0 = darstellungAusQuads([...basis, amHaus, wert, ...pruefung('baulinienUeberschreitung', H, '0')]);
    assert.deepEqual(null0.messlinien, [{ mass: 'baulinienUeberschreitung', fokus: 'HAUS', von: [0, 0], nach: [0, 2], abstand: 2 }]);
  });
  it('Vorsprünge: die Elemente je Seite (abl:vorsprungElement)', () => {
    const d = darstellungAusQuads([...basis, q(S + '1', A + 'vorsprungElement', 'urn:ifc:0abcdefghijklmnopqrstu'), q(S + '1', A + 'vorsprungElement', 'urn:ifc:1abcdefghijklmnopqrstu')]);
    assert.deepEqual(Object.values(d.vorsprung ?? {}), [['0abcdefghijklmnopqrstu', '1abcdefghijklmnopqrstu']]);
  });

  it('Dachaufbauten: die Messfläche an der Seite, ohne sie die Seite als Ort', () => {
    const d = darstellungAusQuads([...basis, q(A + 'dachaufbautenMessflaeche', A + 'flaecheVon', I + 'dachaufbautenAnteil'), q(S + '1', A + 'dachaufbautenMessflaeche', 'POLYGON((1 0, 3 0, 3 1, 1 0))'),
      ...pruefung('dachaufbautenAnteil', S + '1', '0.2'), ...pruefung('dachaufbautenAnteil', S + '2', '0')]);
    assert.deepEqual(d.flaechen?.map((f) => [f.fokus, f.ringe.length, f.wert]), [['1:seite:1', 1, undefined]]);
    assert.deepEqual(d.orte?.map((o) => o.seite), ['1:seite:2']);
  });
  it('Gebäudeabstand: die Aussage der Seite zum Ziel der eigenen Art', () => {
    const aussage = (id: string, ziel: string, linie: string) => [q(id, T + 'subject', S + '1'), q(id, T + 'object', ziel), q(id, A + 'gebaeudeAbstandMesslinie', linie)];
    const d = darstellungAusQuads([...basis, ...aussage('_:a', 'urn:n1', 'LINESTRING(0 0, 0 5)'), ...aussage('_:b', 'urn:n2', 'LINESTRING(1 0, 1 5)'), q('urn:n2', I + 'istKleinbaute', 'true'),
      ...pruefung('gebaeudeAbstandGebaeude', S + '1', '5'), ...pruefung('gebaeudeAbstandKleinbaute', S + '1', '5')]);
    assert.deepEqual(d.messlinien.map((m) => [m.mass, m.von[0]]), [['gebaeudeAbstandGebaeude', 0], ['gebaeudeAbstandKleinbaute', 1]]);
  });
  it('Fläche der Ziffer am Gebäude der Parzelle, Teile der Baumasse, Dachelemente; sonst die Seiten', () => {
    const d = darstellungAusQuads([...basis,
      q(I + 'ueberbauungsziffer', I + 'zaehler', I + 'anrechenbareGebaeudeflaeche'), q(I + 'gemessen', A + 'flaecheVon', I + 'anrechenbareGebaeudeflaeche'),
      q(H, I + 'gemessen', 'POLYGON((0 0, 9 0, 9 9, 0 0))'), q(H, I + 'anrechenbareGebaeudeflaeche', '40.5'),
      q(I + 'baumassenziffer', I + 'zaehler', I + 'bauvolumenUeberTerrain'), q('urn:teil', A + 'teilVon', H), q('urn:teil', WKT, 'POLYGON((0 0, 1 0, 1 1, 0 0))'), q('urn:teil', A + 'teilVolumen', '3'), q('urn:teil', A + 'teilFlaeche', '0.5'),
      q(A + 'gemessenesDach', A + 'elementVon', I + 'dachNeigung'), q(H, A + 'gemessenesDach', 'urn:ifc:D1'),
      ...pruefung('ueberbauungsziffer', P, '0.1'), ...pruefung('baumassenziffer', P, '1'), ...pruefung('dachNeigung', H, '30'), ...pruefung('dachaufbautenAnteil', S + '2', '0.2'), ...pruefung('gruenflaechenziffer', P, '0.5')]);
    assert.deepEqual(d.flaechen?.map((f) => [f.mass, f.fokus, f.ringe.length, f.wert, f.einheit]), [['ueberbauungsziffer', P, 1, 40.5, 'm²'], ['baumassenziffer', P, 1, 3, 'm³']]);
    // DAR.4: the Grundfläche of a Teil comes with it (abl:teilFlaeche), only there
    assert.deepEqual(d.flaechen?.map((f) => f.flaeche), [undefined, 0.5]);
    assert.deepEqual(d.bauteile, [{ mass: 'dachNeigung', fokus: 'HAUS', guids: ['D1'] }]);
    assert.deepEqual(d.orte?.map((o) => [o.mass, o.seite]), [['dachaufbautenAnteil', '1:seite:2'], ['gruenflaechenziffer', '1:seite:1'], ['gruenflaechenziffer', '1:seite:2']]);
  });
  it('DAR.9: der Körper des Bauvolumens statt der Teile, wo der Kern ihn gibt; Schildwert = bauvolumenUeberTerrain', () => {
    const koerper = '<http://www.opengis.net/def/crs/EPSG/0/2056> GEOMETRYCOLLECTION Z (MULTIPOLYGON Z (((0 0 506, 2 0 506, 2 1 506, 0 1 506, 0 0 506)), ((2 0 507, 3 0 507, 3 1 507, 2 1 507, 2 0 507))), MULTIPOLYGON Z (((0 0 500, 3 0 500, 3 1 500, 0 1 500, 0 0 500))))';
    const mit = [...basis, q(I + 'baumassenziffer', I + 'zaehler', I + 'bauvolumenUeberTerrain'), q('urn:teil', A + 'teilVon', H), q('urn:teil', WKT, 'POLYGON((0 0, 1 0, 1 1, 0 0))'), q('urn:teil', A + 'teilVolumen', '3'),
      q(H, I + 'bauvolumenUeberTerrain', '19.0'), ...pruefung('baumassenziffer', P, '1')];
    const d = darstellungAusQuads([...mit, q(H, A + 'volumenUmrissKoerper', koerper)]);
    assert.deepEqual(d.flaechen?.map((f) => [f.mass, f.fokus, f.ringe.length, f.deckRinge, f.koerper, f.wert, f.einheit]), [['baumassenziffer', P, 3, 2, true, 19, 'm³']]);
    assert.deepEqual(d.flaechen?.[0].ringe[1][0], [2, 0, 507]);
    assert.deepEqual(d.flaechen?.[0].ringe[2][0], [0, 0, 500]);
    // without the body (older Regelgraph): the Teile as before
    assert.deepEqual(darstellungAusQuads(mit).flaechen?.map((f) => [f.ringe.length, f.wert, f.koerper]), [[1, 3, undefined]]);
    // UI.5: ein angerechneter Teil (Erker) als Körper: Boden auf dem Terrainschnitt des Hauses, Höhe teilVolumen ÷ teilFlaeche = 3 ÷ 0,5
    const erker = darstellungAusQuads([...mit, q(H, A + 'volumenUmrissKoerper', koerper), q('urn:teil', A + 'teilAngerechnet', 'true'), q('urn:teil', A + 'teilFlaeche', '0.5')]);
    assert.deepEqual(erker.flaechen?.map((f) => [f.ringe.length, f.deckRinge, f.koerper, f.wert]), [[3, 2, true, 19], [2, 1, true, undefined]]);
    assert.deepEqual(erker.flaechen?.[1].ringe.map((r) => r[0]), [[0, 0, 506], [0, 0, 500]]);
  });
  it('Ringe mit Loch und mehreren Teilen; Geschossklassen; Gewerbeanteil nur an Räumen', () => {
    assert.equal(ringeAusFlaeche('<http://x/2056> MULTIPOLYGON(((0 0, 1 0, 1 1, 0 0), (0 0, 1 0, 1 1, 0 0)), ((5 5, 6 5, 6 6, 5 5)))').length, 3);
    assert.deepEqual(ringeAusFlaeche('LINESTRING(0 0, 1 1, 2 2)'), []);
    const d = darstellungAusQuads([q(I + 'dachUndAttikageschossZahl', I + 'zaehlt', I + 'Dachgeschoss'), q(I + 'dachUndAttikageschossZahl', I + 'zaehlt', I + 'Attikageschoss'),
      q('urn:ifc:R1', A + 'raumflaeche', '12'), q('urn:ifc:R1', A + 'teilGewerbeanteil', '0'), q('urn:ifc:WAND', A + 'teilGewerbeanteil', '1')]);
    const ug = darstellungAusQuads([q(I + 'untergeschossZahl', I + 'zaehltNurMit', A + 'azAnrechenbar'), q('urn:ifc:UG1', 'https://w3id.org/bot#hasSpace', 'urn:ifc:R1'), q('urn:ifc:UG2', 'https://w3id.org/bot#hasSpace', 'urn:ifc:R2'),
      q('urn:ifc:R1', A + 'azAnrechenbar', 'true'), q('urn:ifc:R2', A + 'azAnrechenbar', 'false')]);
    assert.deepEqual(ug.zaehltNurMit, { untergeschossZahl: ['UG1'] });
    assert.deepEqual(d.zaehlt, { dachUndAttikageschossZahl: ['Dachgeschoss', 'Attikageschoss'] });
    assert.deepEqual(d.raeume, [{ guid: 'R1', flaecheM2: 12, gewerbeanteil: 0 }]);
  });
});

it('darstellungAusQuads: Werte der Attika-Einstufung je Geschoss', () => {
  const t = (s: string, p: string, o: string) => ({ subject: { value: s }, predicate: { value: p }, object: { value: o } });
  const I2 = 'https://w3id.org/ivhb#';
  const d = darstellungAusQuads([t('urn:ifc:abc', I2 + 'ruecksprungTraufseiten', '0.85'), t('urn:ifc:abc', I2 + 'geschossHoeheBisDach', '2.8'), t('urn:ifc:abc', I2 + 'flachdachDarunter', 'true'), t(I2 + 'ZH_Attikageschoss_Rueckversetzung', I2 + 'massWert', '0.5')]);
  assert.deepEqual(d.attika, { abc: { ruecksprung: 0.85, hoeheBisDach: 2.8, flachdach: true } });
  assert.equal(d.attikaAnteil, 0.5);
});

describe('UI.5: Fassade nach Himmelsrichtung', () => {
  it('ivhb:azimut je Seite aus dem Regelgraphen; Name in 8 Richtungen', () => {
    const d = darstellungAusQuads([{ subject: { value: 'urn:baukoerper:1:seite:7' }, predicate: { value: 'https://w3id.org/ivhb#azimut' }, object: { value: '270' } }] as never);
    assert.deepEqual(d.azimut, { '1:seite:7': 270 });
    assert.deepEqual([0, 44, 135, 180, 225, 270, 337.6, 359].map(fassadenName), ['Nordfassade', 'Nordostfassade', 'Südostfassade', 'Südfassade', 'Südwestfassade', 'Westfassade', 'Nordfassade', 'Nordfassade']);
  });
});

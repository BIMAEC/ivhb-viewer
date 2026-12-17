/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DAR.8 (David 04.12.): «nicht geregelt» mit Messgeometrie im 3D, grau, mit dem Istwert des Kerns und ohne Grenzwert; dazu die
 * R3 «Hauptwohnseite» und «Kleinbaute» an den Seiten ihres Gebäudes. Quads wie im Regelgraphen von IT3 M4 (CLI), gekürzt.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { baueIvhbAusPaket, paketWerteAus, R3_TEXT, type IvhbPunkt } from './ivhbGliederung';
import { darstellungAusQuads } from '@/lib/baurecht-kern/darstellung';
import { legeKernLinien, ZUSTAND_FARBE } from '@/lib/baurecht-kern/kernLinien';

const I = 'https://w3id.org/ivhb#';
const A = 'https://w3id.org/ivhb/ableitung#';
const WKT = 'http://www.opengis.net/ont/geosparql#asWKT';
const q = (s: string, p: string, o: string) => ({ subject: { value: s }, predicate: { value: p }, object: { value: o } });
const G = 'urn:ifc:G1', K = 'urn:ifc:K1', P = 'urn:za:M:parzelle';
const quads = [
  // what the ontology says: the property of the line, the area of the Ziffer, the elements
  q(A + 'gesamtHoeheMesslinie', A + 'linieVon', I + 'gesamtHoehe'),
  q(A + 'gebaeudeBreiteMesslinie', A + 'linieVon', I + 'gebaeudeBreite'),
  q(I + 'ueberbauungsziffer', I + 'zaehler', I + 'anrechenbareGebaeudeflaeche'),
  q(A + 'anrechenbareGebaeudeflaecheMessflaeche', A + 'flaecheVon', I + 'anrechenbareGebaeudeflaeche'),
  q(I + 'gemessenesDach', A + 'elementVon', I + 'dachNeigung'),
  // building G1: Gesamthöhe and Breite «nicht geregelt», with value and line
  q(G, I + 'gesamtHoehe', '11.136'),
  q(G, I + 'nichtGeregelt', I + 'gesamtHoehe'),
  q(G, A + 'gesamtHoeheMesslinie', '<http://www.opengis.net/def/crs/EPSG/0/2056> LINESTRING Z (2708103.9 1260591.1 548.282, 2708103.9 1260591.1 559.418)'),
  q(G, I + 'gebaeudeBreite', '9'),
  q(G, I + 'nichtGeregelt', I + 'gebaeudeBreite'),
  q(G, A + 'gebaeudeBreiteMesslinie', 'LINESTRING (2708101.343276475 1260587.3566546736, 2708107.2143609785 1260594.1779722492)'),
  q(G, I + 'dachNeigung', '35'),
  q(G, I + 'nichtGeregelt', I + 'dachNeigung'),
  q(G, I + 'gemessenesDach', 'urn:ifc:Dach1'),
  // a Zustand without value: no picture
  q(G, I + 'nichtGeregelt', I + 'kniestockHoehe'),
  // the parcel: Überbauungsziffer «nicht geregelt», the area at the building
  q(P, I + 'ueberbauungsziffer', '0.18'),
  q(P, I + 'nichtGeregelt', I + 'ueberbauungsziffer'),
  q(G, I + 'stehtAuf', P),
  q(G, I + 'anrechenbareGebaeudeflaeche', '96.5'),
  q(G, A + 'anrechenbareGebaeudeflaecheMessflaeche', 'POLYGON ((2708100 1260580, 2708110 1260580, 2708110 1260590, 2708100 1260580))'),
  // the Seiten of G1 and of the Kleinbaute K1
  q('urn:baukoerper:1:seite:1', I + 'seiteVon', G),
  q('urn:baukoerper:1:seite:1', WKT, 'LINESTRING (2708100 1260580, 2708110 1260580)'),
  q('urn:baukoerper:1:seite:2', I + 'seiteVon', G),
  q('urn:baukoerper:1:seite:2', WKT, 'LINESTRING (2708110 1260580, 2708110 1260590)'),
  q('urn:baukoerper:2:seite:1', I + 'seiteVon', K),
  q('urn:baukoerper:2:seite:1', WKT, 'LINESTRING (2708120 1260580, 2708123 1260580)'),
];
const d = darstellungAusQuads(quads);
const zustaende = [
  { zustand: 'nichtGeregelt', fokus: 'G1', mass: 'gesamtHoehe' },
  { zustand: 'nichtGeregelt', fokus: 'G1', mass: 'gebaeudeBreite' },
  { zustand: 'nichtGeregelt', fokus: 'G1', mass: 'dachNeigung' },
  { zustand: 'nichtGeregelt', fokus: 'G1', mass: 'kniestockHoehe' },
  { zustand: 'nichtGeregelt', fokus: 'urn:za:M:parzelle', mass: 'ueberbauungsziffer' },
];
const r3 = [
  { fokus: 'G1', grund: 'Hauptwohnseite: aus dem Modell nicht bestimmbar (Merkmal der BZO)' },
  { fokus: 'K1', grund: 'Kleinbaute: Nutzung nicht prüfbar (keine Räume mit Angabe)' },
];
const urteile = [{ mass: 'gebaeudeLaenge', fokus: 'G1', ist: '12', grenze: '20', verletzt: false }];
const werte = paketWerteAus(urteile, d, { zustaende, r3 });
const punkte = baueIvhbAusPaket(werte).flatMap((c) => c.punkte);
const punkt = (nr: string, titel?: string) => punkte.find((p) => p.nr === nr && (titel === undefined || p.titel === titel)) as IvhbPunkt;

describe('DAR.8 darstellung.ts: «nicht geregelt» mit Istwert aus dem Regelgraphen', () => {
  it('liest Zustand und Istwert; ohne Istwert kein Eintrag', () => {
    assert.deepEqual(d.nichtGeregelt?.map((x) => [x.mass, x.fokus, x.ist]), [
      ['gesamtHoehe', 'G1', 11.136], ['gebaeudeBreite', 'G1', 9], ['dachNeigung', 'G1', 35], ['ueberbauungsziffer', 'urn:za:M:parzelle', 0.18],
    ]);
  });
  it('sucht die Geometrie wie bei einem Urteil und markiert sie mit dem Zustand', () => {
    assert.deepEqual(d.messlinien.map((l) => [l.mass, l.zustand]), [['gesamtHoehe', 'nichtGeregelt'], ['gebaeudeBreite', 'nichtGeregelt']]);
    assert.deepEqual(d.bauteile, [{ mass: 'dachNeigung', fokus: 'G1', zustand: 'nichtGeregelt', guids: ['Dach1'] }]);
    assert.deepEqual(d.flaechen?.map((f) => [f.mass, f.fokus, f.wert, f.zustand]), [['ueberbauungsziffer', 'urn:za:M:parzelle', 96.5, 'nichtGeregelt']]);
  });
  it('die Seite kennt ihr Gebäude (ivhb:seiteVon)', () => {
    assert.deepEqual(d.seiten.map((s) => [s.fokus, s.gebaeude]), [['1:seite:1', 'G1'], ['1:seite:2', 'G1'], ['2:seite:1', 'K1']]);
  });
});

describe('DAR.8 Panel: grau mit Istwert, kein Grenzwert, kein Urteil', () => {
  it('die Urteile bleiben, wie sie sind', () => {
    assert.deepEqual(werte.urteile.map((u) => u.mass), ['gebaeudeLaenge']);
  });
  it('5.1 Gesamthöhe: Linie grau, Schild «nicht geregelt, Ist 11,14 m», ohne Soll', () => {
    const p = punkt('5.1');
    assert.deepEqual([p.urteil, p.zustand, p.ist, p.soll, p.masslinie], ['offen', 'nicht geregelt', 'nicht geregelt, Ist 11,14 m', undefined, 'gesamthoehe']);
    assert.deepEqual(p.messlinien?.map((l) => [l.zustand, l.text, l.soll, l.ok]), [['nicht geregelt', 'nicht geregelt, Ist 11,14 m', undefined, true]]);
  });
  it('4.2 Gebäudebreite neben dem Urteil zur Länge', () => {
    assert.equal(punkt('4.1').urteil, 'ok');
    assert.deepEqual([punkt('4.2').zustand, punkt('4.2').ist, punkt('4.2').masslinie], ['nicht geregelt', 'nicht geregelt, Ist 9,00 m', 'breite']);
  });
  it('9.x Überbauungsziffer (Fläche) und Dachneigung (Bauteile) grau; Kniestock ohne Istwert kein Punkt', () => {
    const uez = punkte.find((p) => p.titel === 'Überbauungsziffer')!;
    assert.deepEqual([uez.zustand, uez.ist, uez.masslinie, uez.flaechen?.length], ['nicht geregelt', 'nicht geregelt, Ist 0,18', 'flaeche', 1]);
    const dn = punkte.find((p) => p.titel === 'Dachneigung (Grad)')!;
    assert.deepEqual([dn.masslinie, dn.bauteile], ['bauteil', [{ guid: 'Dach1', ok: true, zustand: 'nicht geregelt' }]]);
    assert.equal(punkte.some((p) => p.titel === 'Kniestockhöhe (m)'), false);
  });
  it('ein Mass mit Urteil bekommt keinen grauen Punkt dazu', () => {
    const mit = baueIvhbAusPaket(paketWerteAus([...urteile, { mass: 'gesamtHoehe', fokus: 'G2', ist: '8', grenze: '10', verletzt: false }], d, { zustaende, r3 }))
      .flatMap((c) => c.punkte).filter((p) => p.nr === '5.1');
    assert.equal(mit.length, 1);
    assert.equal(mit[0].zustand, undefined);
  });
});

describe('DAR.8 R3 am Gebäude: die Seiten grau', () => {
  it('7.1: Hauptwohnseite nicht bestimmbar an den Seiten des Gebäudes, mit Grund', () => {
    const p = punkt('7.1');
    assert.deepEqual(p.orte?.map((o) => [o.fokus, o.zustand, o.text]), [['1:seite:1', R3_TEXT, R3_TEXT], ['1:seite:2', R3_TEXT, R3_TEXT]]);
    assert.match(p.text ?? '', /^Einzelne Fassaden: nicht prüfbar \(R3\)\. Hauptwohnseite: aus dem Modell nicht bestimmbar/);
  });
  it('Kleinbaute: eigener Punkt mit ihren Seiten', () => {
    const p = punkte.find((x) => x.titel === 'Gebäudeabstand zu Kleinbauten (m)')!;
    assert.deepEqual([p.urteil, p.zustand, p.orte?.map((o) => o.fokus)], ['offen', R3_TEXT, ['2:seite:1']]);
  });
});

describe('DAR.8 legeKernLinien: grau', () => {
  it('Linie und Fläche mit Zustand in ZUSTAND_FARBE, die Fläche mit «nicht geregelt» im Schild', () => {
    const g = legeKernLinien({
      linien: [{ von: { x: 0, z: 0, y: 0 }, bis: { x: 0, z: 0, y: 11 }, l: { fokus: 'G1', laenge: 11.136, ok: true, zustand: 'nicht geregelt', text: 'nicht geregelt, Ist 11,14 m' } }],
      flaechen: [{ ringe: [[{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }]], f: { wert: 96.5, einheit: 'm²', ok: true, zustand: 'nichtGeregelt' } }],
      orte: [],
    }, 'messlinie', undefined, 0);
    assert.deepEqual(g.liste.map((l) => [l.farbe, l.text]), [[ZUSTAND_FARBE, 'nicht geregelt, Ist 11,14 m'], [ZUSTAND_FARBE, 'nicht geregelt: 96,5 m²']]);
  });
});

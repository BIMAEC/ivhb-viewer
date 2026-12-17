/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DAR.7: Zustände und R3 des Prüfpakets im Panel (grau im 3D, Zustand im Schild, kein Istwert ohne Grenzwert). Fokus und
 * Massen wie in den Paketen von IT3 M4 und M0 Neftenbach (CLI, DAR.6), gekürzt.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { baueIvhbAusPaket, ohneUrteilAus, paketWerteAus, R3_TEXT, type IvhbPunkt } from './ivhbGliederung';
import type { KernDarstellung } from '@/lib/baurecht-kern/darstellung';
import { darstellungAusQuads } from '@/lib/baurecht-kern/darstellung';
import { legeKernLinien, ZUSTAND_FARBE } from '@/lib/baurecht-kern/kernLinien';

const darstellung: KernDarstellung = {
  geschosse: [
    { guid: 'UG', name: 'UG', art: 'Untergeschoss' }, { guid: 'EG', name: 'EG', art: 'Vollgeschoss' },
    { guid: 'OG', name: 'OG', art: 'Vollgeschoss' }, { guid: 'DG', name: 'Estrich', art: 'Dachgeschoss' },
  ],
  raeume: [{ guid: 'R1', name: 'Wohnen', geschoss: 'EG' }, { guid: 'R2', name: 'Keller', geschoss: 'UG' }, { guid: 'R3', name: 'Bad', geschoss: 'OG' }],
  seiten: [
    { fokus: '1:seite:1', von: [2700000, 1260000], nach: [2700010, 1260000] },
    { fokus: '1:seite:2', von: [2700010, 1260000], nach: [2700010, 1260008] },
    { fokus: '1:seite:3' },
  ],
  messlinien: [{ mass: 'grenzAbstand', fokus: '1:seite:3', von: [2700000, 1260008], nach: [2700000, 1260015] }],
  orte: [{ mass: 'dachaufbautenAnteil', fokus: '1:seite:4', seite: '1:seite:4', von: [2700000, 1260000], nach: [2700000, 1260008] }],
  zaehlt: { vollgeschossZahl: ['Vollgeschoss'], untergeschossZahl: ['Untergeschoss'], dachgeschossZahl: ['Dachgeschoss'], attikageschossZahl: ['Attikageschoss'], dachUndAttikageschossZahl: ['Dachgeschoss', 'Attikageschoss'] },
};
const zustaende = [
  { zustand: 'nichtAnwendbar', fokus: 'R2', mass: 'lichteHoehe' },
  { zustand: 'nichtAnwendbar', fokus: 'R2', mass: 'lichteHoeheHalbeFlaeche' },
  { zustand: 'nichtAnwendbar', fokus: 'R3', mass: 'lichteHoeheHalbeFlaeche' },
  { zustand: 'nichtAnwendbar', fokus: '1:seite:1', mass: 'grenzAbstand' },
  { zustand: 'nichtAnwendbar', fokus: '1:seite:2', mass: 'gebaeudeAbstandGebaeude' },
  { zustand: 'nichtGeregelt', fokus: 'G', mass: 'dachgeschossZahl' },
  { zustand: 'nichtGeregelt', fokus: 'G', mass: 'dachUndAttikageschossZahl' },
  { zustand: 'nichtGeregelt', fokus: 'G', mass: 'gesamtHoehe' },
  { zustand: 'nichtGeregelt', fokus: 'G', mass: 'wohnanteil' },
  { zustand: 'nichtGeregelt', fokus: 'P', mass: 'ausnuetzungsziffer' },
  { zustand: 'keineLinie', fokus: 'G', mass: 'waldabstandslinienUeberschreitung' },
];
const r3 = [
  { fokus: 'G', grund: 'Zahl der anrechenbaren Untergeschosse: Höhe über dem Terrain fehlt an Seite 2' },
  { fokus: 'G', grund: 'Hauptwohnseite: aus dem Modell nicht bestimmbar (Merkmal der BZO)' },
  { fokus: 'G', grund: 'Gewerbeanteil an der anrechenbaren Geschossfläche: Nutzung je Raum fehlt' },
];
const urteile = [
  { mass: 'grenzAbstand', fokus: '1:seite:3', ist: '7', grenze: '5', verletzt: false },
  { mass: 'dachaufbautenAnteil', fokus: '1:seite:4', ist: '0', grenze: '0.5', verletzt: false },
  { mass: 'vollgeschossZahl', fokus: 'G', ist: '2', grenze: '2', verletzt: false },
];
const punkte = baueIvhbAusPaket(paketWerteAus(urteile, darstellung, { zustaende, r3 })).flatMap((c) => c.punkte);
const punkt = (nr: string, titel?: string) => punkte.find((p) => p.nr === nr && (titel === undefined || p.titel === titel)) as IvhbPunkt;

describe('DAR.7 ohneUrteilAus: Zustände und R3 des Prüfpakets', () => {
  it('Zustand als Text; R3 nur mit bekanntem Mass (Untergeschosse, DAR.8 Hauptwohnseite), die übrigen fallen weg', () => {
    const o = ohneUrteilAus(zustaende, r3);
    assert.equal(o.length, zustaende.length + 2);
    assert.deepEqual(o.at(-2), { mass: 'untergeschossZahl', fokus: 'G', zustand: R3_TEXT, grund: r3[0].grund });
    assert.deepEqual(o.find((z) => z.mass === 'gesamtHoehe'), { mass: 'gesamtHoehe', fokus: 'G', zustand: 'nicht geregelt' });
    assert.deepEqual(o.at(-1), { mass: 'grenzAbstand', fokus: 'G', zustand: R3_TEXT, grund: r3[1].grund });
  });
  it('ohne Zustände und R3 bleibt das Paket wie vorher (kein Feld ohneUrteil)', () => {
    assert.equal('ohneUrteil' in paketWerteAus(urteile, darstellung), false);
  });
});

describe('DAR.7 Panel: graue Bilder ohne Urteil', () => {
  it('5.4 ohne Urteil: die Räume «nicht anwendbar» je einmal, grau, ohne Höhe', () => {
    const p = punkt('5.4');
    assert.equal(p.urteil, 'offen');
    assert.equal(p.zustand, 'nicht anwendbar');
    assert.equal(p.masslinie, 'lichteHoehe');
    assert.deepEqual(p.masslinieRaeume?.map((r) => [r.guid, r.name, r.zustand]), [['R2', 'Keller', 'nicht anwendbar'], ['R3', 'Bad', 'nicht anwendbar']]);
    assert.equal(p.ist, '2 Räume: nicht anwendbar');
    assert.equal(p.kontrolle, undefined);
  });
  it('5.4 mit Urteil: die grauen Räume nach den Räumen mit Urteil, ein Raum mit Urteil nicht noch einmal grau', () => {
    const mit = baueIvhbAusPaket(paketWerteAus([...urteile, { mass: 'lichteHoehe', fokus: 'R3', ist: '2.5', grenze: '2.4', verletzt: false }], darstellung, { zustaende }))
      .flatMap((c) => c.punkte).find((p) => p.nr === '5.4')!;
    assert.equal(mit.urteil, 'ok');
    assert.equal(mit.zustand, undefined);
    assert.deepEqual(mit.masslinieRaeume?.map((r) => [r.guid, r.zustand ?? 'Urteil']), [['R3', 'Urteil'], ['R2', 'nicht anwendbar']]);
    assert.match(mit.text ?? '', /In 1 Raum nicht anwendbar/);
  });
  it('5.4 mit Urteil: «halbe Fläche: nicht anwendbar» desselben Raums im Schild der Linie, nur dort', () => {
    const mit = baueIvhbAusPaket(paketWerteAus([...urteile, { mass: 'lichteHoehe', fokus: 'R3', ist: '2.5', grenze: '2.4', verletzt: false }], darstellung, { zustaende }))
      .flatMap((c) => c.punkte).find((p) => p.nr === '5.4')!;
    assert.deepEqual(mit.masslinieRaeume?.map((r) => [r.guid, r.zusatz]), [['R3', 'halbe Fläche: nicht anwendbar'], ['R2', undefined]]);
  });
  it('6.2 aus einem R3, 6.3 und 9.x (dachgeschossZahl) aus «nicht geregelt»: Geschossansicht, Zustand statt Zahl', () => {
    const ug = punkt('6.2');
    assert.deepEqual([ug.urteil, ug.zustand, ug.ist, ug.masslinie], ['offen', R3_TEXT, R3_TEXT, 'vollgeschosse']);
    assert.match(ug.text ?? '', /Höhe über dem Terrain fehlt an einer Fassade\./);
    assert.deepEqual(ug.vgGeschosse?.filter((g) => g.zaehlt).map((g) => g.guid), ['UG']);
    const da = punkt('6.3');
    assert.deepEqual([da.zustand, da.masslinie], ['nicht geregelt', 'vollgeschosse']);
    const dg = punkte.find((p) => p.titel === 'Dachgeschosse (Anzahl)')!;
    assert.deepEqual([dg.nr.startsWith('9.'), dg.zustand, dg.masslinie], [true, 'nicht geregelt', 'vollgeschosse']);
    // 6.1 has its Urteil: unchanged, no zustand
    assert.equal(punkt('6.1').zustand, undefined);
  });
  it('kein Bild (wartet auf David): «nicht geregelt» mit Istwert (Gesamthöhe) und «keine Linie»', () => {
    assert.equal(punkte.some((p) => p.titel === 'Gesamthöhe (m)' || p.nr === '5.1'), false);
    assert.equal(punkte.some((p) => p.titel === 'Überschreitung Waldabstandslinie (m)'), false);
  });
  it('Räume ohne Urteil: 8.2 (AZ) und 9.x (wohnanteil) mit der Räume-Ansicht, Zustand statt Wert', () => {
    const az = punkt('8.2');
    assert.deepEqual([az.urteil, az.zustand, az.ist, az.masslinie, az.kontrolle], ['offen', 'nicht geregelt', 'nicht geregelt', 'ausnuetzung', undefined]);
    const wa = punkte.find((p) => p.titel === 'Wohnanteil (Anteil)')!;
    assert.deepEqual([wa.zustand, wa.masslinie], ['nicht geregelt', 'raeume']);
  });
  it('7.1 mit Urteil: die Seite «nicht anwendbar» grau dazu; 7.2 ohne Urteil: ein Punkt nur mit der grauen Seite', () => {
    const ga = punkt('7.1');
    assert.equal(ga.urteil, 'ok');
    assert.equal(ga.messlinien?.length, 1);
    assert.deepEqual(ga.orte?.map((o) => [o.fokus, o.text, o.zustand]), [['1:seite:1', 'nicht anwendbar', 'nicht anwendbar']]);
    assert.match(ga.text ?? '', /^Einzelne Fassaden: nicht anwendbar\. /);
    const gab = punkt('7.2');
    assert.deepEqual([gab.urteil, gab.zustand, gab.masslinie, gab.orte?.map((o) => o.fokus)], ['offen', 'nicht anwendbar', 'seite', ['1:seite:2']]);
    // a Seite without a line in the Prüfpaket is not drawn
    const ohneLinie = baueIvhbAusPaket(paketWerteAus([], darstellung, { zustaende: [{ zustand: 'nichtAnwendbar', fokus: '1:seite:3', mass: 'grenzAbstand' }] }));
    assert.equal(ohneLinie.flatMap((c) => c.punkte).some((p) => p.nr === '7.1'), false);
  });
  it('Dachaufbauten mit Ist 0: nichts im 3D, im Panel «Keine Dachaufbauten erkannt»', () => {
    const d = punkte.find((p) => p.titel === 'Dachaufbauten Schrägdach (Anteil Fassadenlänge)')!;
    assert.deepEqual([d.masslinie, d.orte], [undefined, undefined]);
    assert.match(d.text ?? '', /Keine Dachaufbauten erkannt\./);
  });
});

describe('DAR.7 Zeichnung: Seite und Linie der Seite', () => {
  it('darstellungAusQuads gibt die Linie der Seite (geo:asWKT)', () => {
    const d = darstellungAusQuads([
      { subject: { value: 'urn:baukoerper:1:seite:2' }, predicate: { value: 'http://www.opengis.net/ont/geosparql#asWKT' }, object: { value: '<http://www.opengis.net/def/crs/EPSG/0/2056> LINESTRING(2700010 1260000, 2700010 1260008)' } },
    ]);
    assert.deepEqual(d.seiten, [{ fokus: '1:seite:2', von: [2700010, 1260000], nach: [2700010, 1260008] }]);
  });
  it('legeKernLinien: eine Seite mit Zustand grau (ZUSTAND_FARBE), eine Seite mit Urteil ohne eigene Farbe', () => {
    const g = legeKernLinien({ linien: [], flaechen: [], orte: [
      { von: { x: 0, z: 0, y: 0 }, bis: { x: 1, z: 0, y: 0 }, o: { fokus: '1:seite:1', seite: '1:seite:1', ok: true, text: 'nicht anwendbar', zustand: 'nicht anwendbar' } },
      { von: { x: 0, z: 1, y: 0 }, bis: { x: 1, z: 1, y: 0 }, o: { fokus: '1:seite:4', seite: '1:seite:4', ok: true, text: 'keine Dachaufbauten (max 0,50)' } },
    ] }, 'seite', undefined, 0);
    assert.deepEqual(g.liste.map((l) => [l.text, l.farbe, l.gestrichelt]), [['nicht anwendbar', ZUSTAND_FARBE, true], ['keine Dachaufbauten (max 0,50)', undefined, true]]);
  });
});

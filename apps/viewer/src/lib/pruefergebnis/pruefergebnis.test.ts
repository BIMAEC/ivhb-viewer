/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { elementUrteile, lesePaket, ortText, seitenLinien, zaehle, zeilen, ZUSTAND_GRUND } from './pruefergebnis';
import { nurAnzeige } from './nurAnzeige';

describe('Schalter nur Anzeige (VA.1c)', () => {
  it('is on by default and off with ?pruefen=1 or VITE_NUR_ANZEIGE=false', () => {
    assert.equal(nurAnzeige('', undefined), true);
    assert.equal(nurAnzeige('?model=/x.ifc', 'true'), true);
    assert.equal(nurAnzeige('?pruefen=1', undefined), false);
    assert.equal(nurAnzeige('', 'false'), false);
  });
});

// Excerpt of experiments/runs/pruefergebnis/EFH_M0_bassersdorf.json (VA.1a, 25.11.2026): two sides, the building, the parcel.
const GEB = '1Js$qJGX97SQgSo52du$nv';
const paket = JSON.stringify({
  format: 'pruefergebnis-v1',
  kopf: { modell: 'EFH_M0_bassersdorf', commit: '0b4b9a8', sauber: true, ontologieHash: 'x', zaUrteileHash: 'y', messwerte: 'm.ttl', messwerteHash: 'z', zeit: '2026-11-25T00:00:00Z' },
  urteile: [
    { mass: 'baulinienAbstand', fokus: '1:seite:1', ist: '1.167', grenze: '0.0', verletzt: false },
    { mass: 'baulinienAbstand', fokus: '1:seite:3', ist: '-1.958', grenze: '0.0', verletzt: true },
    { mass: 'dachUndAttikageschossZahl', fokus: GEB, ist: '1', grenze: '1.0', verletzt: false },
  ],
  r3: [{ fokus: 'urn:za:EFH_M0_bassersdorf:parzelle', grund: 'Ausnützungsziffer: kein Istwert' }],
  hinweise: [{ fokus: '1:seite:1', text: 'Vorsprung' }],
  fokus: {
    '1:seite:1': { art: 'seite', baukoerper: '1', nr: 1, gebaeude: GEB, crs: 'EPSG:2056', wkt: 'LINESTRING (2690591.40 1254917.61, 2690600.12 1254919.84)' },
    '1:seite:3': { art: 'seite', baukoerper: '1', nr: 3, gebaeude: GEB, crs: 'EPSG:2056', wkt: 'LINESTRING (2690602.60 1254910.15, 2690593.88 1254907.92)' },
    [GEB]: { art: 'element', guid: GEB },
    'urn:za:EFH_M0_bassersdorf:parzelle': { art: 'parzelle' },
  },
});

describe('Prüfergebnis (VA.1)', () => {
  it('reads a package and refuses other JSON', () => {
    assert.equal(lesePaket(paket).kopf.modell, 'EFH_M0_bassersdorf');
    assert.throws(() => lesePaket('{"urteile":[]}'), /Kein Prüfergebnis/);
    assert.throws(() => lesePaket('kein json'), /Keine JSON-Datei/);
  });

  it('counts and lists the verdicts as the package has them (no own measuring)', () => {
    const p = lesePaket(paket);
    assert.deepEqual(zaehle(p), { pruefknoten: 3, verletzt: 1, erfuellt: 2, nichtGeregelt: 0, nichtAnwendbar: 0, keineLinie: 0, nichtPruefbar: 1, hinweise: 1 });
    const z = zeilen(p);
    assert.equal(z.length, 4);
    assert.deepEqual(z[1], { mass: 'baulinienAbstand', fokus: '1:seite:3', ort: 'Fassade', ist: -1.958, grenze: 0, urteil: 'verletzt' });
    assert.equal(z[3].urteil, 'nicht prüfbar');
    assert.equal(ortText(p, 'urn:za:EFH_M0_bassersdorf:parzelle'), 'Parzelle');
  });

  it('Gewässerabstand: says that it is not measured (no recipe), not that the model lacks a value; other reasons stay', () => {
    const p = JSON.parse(paket);
    const gruende = (grund: string) => zeilen(lesePaket(JSON.stringify({ ...p, r3: [{ fokus: GEB, grund }] }))).at(-1)!.grund;
    assert.equal(gruende('Gewässerabstand: Istwert fehlt'), 'Gewässerabstand: nicht gemessen, kein Rezept');
    assert.equal(gruende('Waldabstand: Istwert fehlt'), 'Waldabstand: Istwert fehlt');
  });

  it('gives each element its worst verdict; a side counts for its building', () => {
    const m = elementUrteile(lesePaket(paket));
    assert.equal(m.size, 1);
    assert.equal(m.get(GEB), 'verletzt');
  });

  it('turns the sides into LV95 lines with their verdict', () => {
    const l = seitenLinien(lesePaket(paket));
    assert.deepEqual(l.map((s) => [s.nr, s.urteil, s.punkte.length]), [[1, 'erfüllt', 2], [3, 'verletzt', 2]]);
    assert.deepEqual(l[0].punkte[0], [2690591.4, 1254917.61]);
  });
});

// ZB.2: zustaende as in experiments/runs/pruefergebnis/EFH_M0_bassersdorf.json (integration-remote e9d88b1, NZ.1).
describe('vier Zustände (ZB.2)', () => {
  const mit = (zustaende: unknown) => JSON.stringify({ ...JSON.parse(paket), zustaende });
  const zs = [
    { zustand: 'nichtAnwendbar', fokus: '0Ux0KKrN13Tx1PZyMmHDTa', mass: 'lichteHoeheHalbeFlaeche' },
    { zustand: 'nichtGeregelt', fokus: GEB, mass: 'gesamtHoehe' },
    { zustand: 'nichtAnwendbar', fokus: GEB, mass: 'kniestockHoehe', grund: 'Flachdach' },
  ];

  it('counts nicht geregelt and nicht anwendbar next to the verdicts', () => {
    const z = zaehle(lesePaket(mit(zs)));
    assert.deepEqual([z.pruefknoten, z.nichtGeregelt, z.nichtAnwendbar, z.nichtPruefbar, z.hinweise], [3, 1, 2, 1, 1]);
  });

  it('lists one row per state with a reason: from the package, else the definition', () => {
    const r = zeilen(lesePaket(mit(zs))).slice(4);
    assert.deepEqual(r.map((x) => [x.mass, x.urteil]), [['lichteHoeheHalbeFlaeche', 'nicht anwendbar'], ['gesamtHoehe', 'nicht geregelt'], ['kniestockHoehe', 'nicht anwendbar']]);
    assert.equal(r[0].grund, ZUSTAND_GRUND['nicht anwendbar']);
    assert.equal(r[1].grund, ZUSTAND_GRUND['nicht geregelt']);
    assert.equal(r[2].grund, 'Flachdach');
  });

  // AL.2 (D38, David 01.12.2026): «keine Linie vorhanden» wie die anderen Zustände ohne Urteil
  it('counts and lists keine Linie vorhanden, with the definition as reason', () => {
    const p = lesePaket(mit([...zs, { zustand: 'keineLinie', fokus: GEB, mass: 'waldabstandslinienUeberschreitung' }]));
    assert.equal(zaehle(p).keineLinie, 1);
    const r = zeilen(p).at(-1)!;
    assert.deepEqual([r.mass, r.urteil, r.grund], ['waldabstandslinienUeberschreitung', 'keine Linie vorhanden', ZUSTAND_GRUND['keine Linie vorhanden']]);
    assert.deepEqual([...elementUrteile(p)], [...elementUrteile(lesePaket(paket))]);
  });

  it('colours nothing for the two states without verdict', () => {
    assert.deepEqual([...elementUrteile(lesePaket(mit(zs)))], [...elementUrteile(lesePaket(paket))]);
  });

  it('refuses zustaende that is not a list', () => {
    assert.throws(() => lesePaket(mit({})), /unvollständig/);
  });
});

describe('REC.1: Rechtsgrundlage in «Alle Zeilen»', () => {
  it('Begründung gleich der Fundstelle (Variante B) nicht doppelt, Stelle und andere Begründung bleiben', () => {
    const roh = JSON.parse(paket);
    const fs = 'Baurechtsbot (Atlas), PBG § 260';
    roh.urteile = roh.urteile.map((u: Record<string, unknown>, i: number) => (i === 0
      ? { ...u, fundstelle: fs, rechtsgrundlage: [{ art: 'stelle', stelle: 'urn:s', label: 'PBG § 260' }, { art: 'begruendung', text: fs }, { art: 'begruendung', text: 'Entscheid D45' }] }
      : i === 1 ? { ...u, fundstelle: fs, rechtsgrundlage: [{ art: 'begruendung', text: fs }] } : u));
    const z = zeilen(lesePaket(JSON.stringify(roh)));
    assert.deepEqual(z[0].rechtsgrundlage, [{ art: 'stelle', stelle: 'urn:s', label: 'PBG § 260' }, { art: 'begruendung', text: 'Entscheid D45' }]);
    assert.equal(z[1].rechtsgrundlage, undefined);
    assert.equal(z[1].fundstelle, fs);
  });
});

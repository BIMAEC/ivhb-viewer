/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** ALT.1/D42: BCF aus dem Prüfpaket (Titel, Beschreibung, Farben; die Datei lässt sich wieder lesen). */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readBCF } from '@ifc-lite/bcf';
import { bcfAusPaket, bcfAusPaketJeFall, bcfProjekt, bcfProjektJeFall, bcfText, bcfThemen, kameraAufBox, rechtsgrundlageZeilen } from './bcf';
import { boxenAusMeshes, boxVonGuidAus } from './bcfBoxen';
import type { Pruefergebnis } from '@/lib/pruefergebnis/pruefergebnis';

const paket = {
  format: 'pruefergebnis-v1',
  kopf: { modell: 'M0' },
  urteile: [
    { mass: 'grenzAbstand', fokus: 's1', ist: '3.2', grenze: '3.5', verletzt: true },
    { mass: 'lichteHoehe', fokus: 'RAUM1', ist: '2.5', grenze: '2.4', verletzt: false },
  ],
  r3: [], hinweise: [], zustaende: [],
  fokus: { s1: { art: 'seite', nr: 1, baukoerper: '1', gebaeude: 'GEB1' }, RAUM1: { art: 'element', guid: 'RAUM1' } },
} as unknown as Pruefergebnis;
const kamera = { position: { x: 0, y: 0, z: 10 }, target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, fov: 60, isOrthographic: false };

describe('BCF aus dem Prüfpaket', () => {
  it('Titel nennt die verletzten Grössen, die Beschreibung jedes Urteil', () => {
    const t = bcfText(paket, { parzelle: 'Parzelle 1', variante: 'A', quelle: 'Zonendatei X' });
    assert.equal(t.titel, 'Baurecht-Prüfung: Grenzabstand (m) verletzt');
    assert.match(t.beschreibung, /2 Urteile, 1 verletzt/);
    assert.match(t.beschreibung, /Grenzabstand \(m\) · Fassade: 3\.2 \(Grenze 3\.5\) — verletzt/);
    assert.match(t.beschreibung, /Lichte Raumhöhe \(m\) · RAUM1: 2\.5 \(Grenze 2\.4\)$/m);
    assert.equal(bcfText({ ...paket, urteile: [paket.urteile[1]] } as Pruefergebnis, { variante: 'B', quelle: 'Atlas' }).titel, 'Baurecht-Prüfung: keine Verletzung');
  });
  it('rot das Gebäude der verletzten Seite, grün der Raum; Datei lesbar', async () => {
    const pr = bcfProjekt(paket, { variante: 'A', quelle: 'Z' }, kamera as never);
    const topic = [...pr.topics.values()][0];
    const farben = topic.viewpoints[0].components?.coloring ?? [];
    assert.deepEqual(farben.map((c) => [c.color, c.components.map((x) => x.ifcGuid)]), [['FFFF0000', ['GEB1']], ['FF00FF00', ['RAUM1']]]);
    const blob = await bcfAusPaket(paket, { variante: 'A', quelle: 'Z' }, kamera as never);
    const zurueck = await readBCF(blob);
    assert.equal(zurueck.topics.size, 1);
  });
});

/** BCF.1: one topic per case */
const paket2 = {
  format: 'pruefergebnis-v1',
  kopf: { modell: 'M0' },
  urteile: [
    { mass: 'grenzAbstand', fokus: 's1', ist: '3.2', grenze: '3.5', verletzt: true, fundstelle: 'BZO X Art. 5', rechtsgrundlage: [{ art: 'stelle', stelle: 'erl:X_Art5', label: 'BZO X Art. 5', link: 'https://example.org/bzo#5', stand: '2023-01-01' }, { art: 'begruendung', text: 'Eigene Festlegung' }] },
    { mass: 'grenzAbstand', fokus: 's2', ist: '4', grenze: '3.5', verletzt: false },
    { mass: 'gebaeudeLaenge', fokus: 'GEB2', ist: '31', grenze: '30', verletzt: true },
  ],
  r3: [{ fokus: 'RAUM9', grund: 'keine Raumhöhe' }],
  hinweise: [{ fokus: 'p', text: 'Näherbaurecht: Zustimmung des Nachbarn ist nicht geprüft.' }],
  fokus: { s1: { art: 'seite', nr: 2, baukoerper: '1', gebaeude: 'GEB1' }, s2: { art: 'seite', nr: 3, baukoerper: '1', gebaeude: 'GEB1' }, GEB2: { art: 'element', guid: 'GEB2' }, RAUM9: { art: 'element', guid: 'RAUM9' }, p: { art: 'parzelle' } },
} as unknown as Pruefergebnis;
const kopf = { parzelle: 'Parzelle 7', variante: 'A', quelle: 'Zonendatei X' };

describe('BCF je Fall (BCF.1)', () => {
  it('ein Thema je Verletzung, je nicht prüfbarem Fall, je Hinweis, dazu die Übersicht', () => {
    const t = bcfThemen(paket2, kopf);
    assert.deepEqual(t.map((x) => [x.art, x.typ, x.status]), [['uebersicht', 'Remark', 'Open'], ['verletzung', 'Issue', 'Open'], ['verletzung', 'Issue', 'Open'], ['nichtPruefbar', 'Request', 'Open'], ['hinweis', 'Remark', 'Open']]);
    assert.equal(bcfThemen(paket2, kopf, false).length, 4);
  });
  it('Titel «Prüfgrösse Ort: Ist x, Grenze y – verletzt», Fundstelle und Rechtsgrundlage als Link, betroffenes Bauteil', () => {
    const v = bcfThemen(paket2, kopf).filter((x) => x.art === 'verletzung');
    assert.equal(v[0].titel, 'Grenzabstand (m) Fassade 2, Baukörper 1: Ist 3.20, Grenze 3.50 – verletzt');
    assert.match(v[0].beschreibung, /Fundstelle: BZO X Art\. 5/);
    assert.match(v[0].beschreibung, /- BZO X Art\. 5: https:\/\/example\.org\/bzo#5 \(Stand 2023-01-01\)/);
    assert.match(v[0].beschreibung, /- Begründung: Eigene Festlegung/);
    assert.deepEqual(v[0].guids, ['GEB1']);
    assert.deepEqual(v[1].guids, ['GEB2']);
  });
  it('nicht prüfbar mit Grund am Raum, Hinweis an der Parzelle ohne Bauteil', () => {
    const t = bcfThemen(paket2, kopf);
    const r3 = t.find((x) => x.art === 'nichtPruefbar')!;
    assert.match(r3.titel, /Nicht prüfbar Bauteil RAUM9/);
    assert.deepEqual(r3.guids, ['RAUM9']);
    const h = t.find((x) => x.art === 'hinweis')!;
    assert.deepEqual(h.guids, []);
    assert.match(h.beschreibung, /Näherbaurecht/);
  });
  it('Hinweise gleicher Art zu einem Thema mit Ortsliste; Bauteilname statt GlobalId', () => {
    const p3 = { ...paket2, hinweise: [
      { fokus: 's1', text: 'Grenzabstand 0,00 m (min 3,50 m). Eventuell möglich mit Näherbaurecht' },
      { fokus: 's2', text: 'Grenzabstand 1,71 m (min 3,50 m). Eventuell möglich mit Näherbaurecht' },
      { fokus: 'GEB2', text: 'Anderer Hinweis' },
    ] } as never;
    const h = bcfThemen(p3, kopf, false, (g) => (g === 'GEB2' ? 'Garage (GEB2)' : undefined)).filter((x) => x.art === 'hinweis');
    assert.equal(h.length, 2);
    assert.match(h[0].titel, /^Hinweis \(2 Orte\)/);
    assert.match(h[0].beschreibung, /- Fassade 2, Baukörper 1: /);
    assert.match(h[0].beschreibung, /- Fassade 3, Baukörper 1: /);
    assert.match(h[1].titel, /^Hinweis Garage \(GEB2\): Anderer Hinweis/);
  });
  it('Rechtsgrundlage ohne die Kopie der Fundstelle', () => {
    assert.deepEqual(rechtsgrundlageZeilen([{ art: 'begruendung', text: 'BZO X Art. 5' }, { art: 'begruendung', text: 'Anderes' }], 'BZO X Art. 5'), ['Begründung: Anderes']);
  });
  it('Kamera auf eine Box: Ziel in der Mitte, Abstand wächst mit der Grösse', () => {
    const k1 = kameraAufBox({ x0: 0, x1: 10, lo: 0, hi: 6, z0: 0, z1: 10 }, 1);
    const k2 = kameraAufBox({ x0: 0, x1: 20, lo: 0, hi: 12, z0: 0, z1: 20 }, 1);
    assert.deepEqual(k1.target, { x: 5, y: 3, z: 5 });
    const d = (k: typeof k1) => Math.hypot(k.position.x - k.target.x, k.position.y - k.target.y, k.position.z - k.target.z);
    assert.ok(d(k2) > d(k1) * 1.9 && d(k2) < d(k1) * 2.1);
  });
  it('Boxen aus Meshes mit Ursprung', () => {
    const b = boxenAusMeshes([{ expressId: 7, positions: [0, 0, 0, 2, 3, 4], origin: [10, 0, 20] }, { expressId: 7, positions: [-1, 1, 0] }]).get(7)!;
    assert.deepEqual(b, { x0: -1, x1: 12, lo: 0, hi: 3, z0: 0, z1: 24 });
  });
  it('Gebäude ohne eigenes Mesh bekommt die Box seiner Bauteile', () => {
    const m = [{ expressId: 1, positions: [0, 0, 0, 2, 2, 2] }, { expressId: 2, positions: [5, 0, 5, 6, 3, 6] }, { expressId: 3, positions: [100, 0, 100, 101, 1, 101] }];
    const g = boxVonGuidAus(m, (id) => ({ 1: 'W1', 2: 'W2', 3: 'W3', 10: 'HAUS' } as Record<number, string>)[id], [{ expressId: 10, elementIds: new Set([1, 2]) }]);
    assert.deepEqual(g.get('HAUS'), { x0: 0, x1: 6, lo: 0, hi: 3, z0: 0, z1: 6 });
    assert.deepEqual(g.get('W3'), { x0: 100, x1: 101, lo: 0, hi: 1, z0: 100, z1: 101 });
  });
  it('Zahlen wie im Panel gerundet', () => {
    const t = bcfThemen({ ...paket2, urteile: [{ mass: 'ausnuetzungsziffer', fokus: 'p', ist: '0.397482677334095292', grenze: '0.3', verletzt: true }] } as never, kopf, false);
    assert.match(t[0].titel, /Ist 0\.40, Grenze 0\.30 – verletzt/);
  });
  it('Projekt: Übersicht mit 1 Ansicht, Verletzung mit 2 (Übersicht, auf die Bauteile), Hinweis ohne Bauteil mit 1; Datei lesbar', async () => {
    const boxVon = (g: string) => (g === 'GEB1' ? { x0: 0, x1: 10, lo: 0, hi: 6, z0: 0, z1: 10 } : undefined);
    const pr = bcfProjektJeFall(paket2, kopf, kamera as never, undefined, boxVon);
    const themen = [...pr.topics.values()];
    assert.deepEqual(themen.map((t) => t.viewpoints.length), [1, 2, 1, 1, 1]);
    assert.deepEqual(themen.map((t) => t.topicType), ['Remark', 'Issue', 'Issue', 'Request', 'Remark']);
    const farben = themen[1].viewpoints[1].components?.coloring ?? [];
    assert.equal(farben[0].color, 'FFFF0000');
    assert.deepEqual(farben[0].components.map((x) => x.ifcGuid), ['GEB1']);
    assert.deepEqual(themen[1].viewpoints[1].components?.selection?.map((x) => x.ifcGuid), ['GEB1']);
    const zurueck = await readBCF(await bcfAusPaketJeFall(paket2, kopf, kamera as never, undefined, boxVon));
    assert.equal(zurueck.topics.size, 5);
    assert.deepEqual([...zurueck.topics.values()].map((t) => t.viewpoints.length), [1, 2, 1, 1, 1]);
  });
});

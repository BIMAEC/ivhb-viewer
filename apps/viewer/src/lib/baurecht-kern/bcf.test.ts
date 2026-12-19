/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** ALT.1/D42: BCF aus dem Prüfpaket (Titel, Beschreibung, Farben; die Datei lässt sich wieder lesen). */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readBCF } from '@ifc-lite/bcf';
import { istModellierungsfehler, MASS_NR, bcfAnsichten, bcfAusPaket, bcfAusPaketJeFall, bcfProjekt, bcfProjektJeFall, bcfText, bcfThemen, kameraAufBox, kontextZeile, rechtsgrundlageZeilen, saetze } from './bcf';
import { boxAusSzene } from './bcfBilder';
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
    assert.equal(t.titel, 'Baurechtsvorprüfung: Grenzabstand verletzt');
    assert.match(t.beschreibung, /2 Urteile, davon 1 verletzt/);
    assert.match(t.beschreibung, /Grenzabstand \(m\) · Fassade: 3\.2 \(Grenze 3\.5\) – verletzt/);
    assert.match(t.alle, /Lichte Raumhöhe \(m\) · RAUM1: 2\.5 \(Grenze 2\.4\)$/m);
    assert.equal(t.beschreibung.split('\n').at(-1), 'Geprüft für: Parzelle 1 · Variante A · Zonendatei X · Modell M0');
    assert.equal(bcfText({ ...paket, urteile: [paket.urteile[1]] } as Pruefergebnis, { variante: 'B', quelle: 'Atlas' }).titel, 'Baurechtsvorprüfung: keine Verletzung');
  });
  it('rot das Gebäude der verletzten Seite, grün der Raum; Datei lesbar', async () => {
    const pr = bcfProjekt(paket, { variante: 'A', quelle: 'Z' }, kamera as never);
    const topic = [...pr.topics.values()][0];
    const farben = topic.viewpoints[0].components?.coloring ?? [];
    assert.deepEqual(farben.map((c) => [c.color, c.components.map((x) => x.ifcGuid)]), [['FFFF0000', ['GEB1']], ['FF00FF00', ['RAUM1']]]);
    const blob = await bcfAusPaket(paket, { variante: 'A', quelle: 'Z' }, kamera as never);
    const zurueck = await readBCF(blob);
    assert.equal(zurueck.topics.size, 1);
    assert.equal([...zurueck.topics.values()][0].creationAuthor, 'ivhb-check.ch');
    assert.equal([...zurueck.topics.values()][0].comments.length, 1);
  });
  it('Kontext in einer Zeile ohne Doppelungen und ohne «Prüfkern»', () => {
    assert.equal(kontextZeile(paket, { parzelle: 'Parzelle EL5324 (CH827786708210), Elgg · Zone W2A', variante: 'A', quelle: 'Zonendatei Elgg W2A' }),
      'Geprüft für: Parzelle EL5324 (CH827786708210), Elgg · Zone W2A · Variante A · Zonendatei Elgg W2A · Modell M0');
    assert.equal(kontextZeile(paket, { parzelle: '4042', variante: 'B', quelle: 'Atlas' }), 'Geprüft für: Parzelle 4042 · Variante B · Atlas · Modell M0');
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
  it('nur Probleme: je Verletzung, je nicht prüfbarem Bauteil, je Hinweis an einem Bauteil, dazu die Übersicht; Hinweis an der Parzelle nicht', () => {
    const t = bcfThemen(paket2, kopf);
    assert.deepEqual(t.map((x) => [x.art, x.typ, x.status]), [['uebersicht', 'Remark', 'Open'], ['verletzung', 'Issue', 'Open'], ['verletzung', 'Issue', 'Open'], ['nichtPruefbar', 'Request', 'Open']]);
    assert.equal(bcfThemen(paket2, kopf, false).length, 3);
  });
  it('Verletzung: kurzer Titel, Was/Wo, Kontext zuletzt; «Was tun» und «Grundlage» als Kommentare', () => {
    const v = bcfThemen(paket2, kopf).filter((x) => x.art === 'verletzung');
    assert.equal(v[0].titel, 'Grenzabstand verletzt: Fassade 2, Baukörper 1 (Ist 3.20, Grenze 3.50)');
    assert.deepEqual(v[0].beschreibung.split('\n'), ['Was: Grenzabstand (m) ist verletzt. Ist 3.20, Grenze 3.50.', 'Wo: Fassade 2, Baukörper 1', '', 'Geprüft für: Parzelle 7 · Variante A · Zonendatei X · Modell M0']);
    assert.match(v[0].kommentare[0], /^Was tun:/);
    assert.match(v[0].kommentare[1], /^Grundlage:\n- BZO X Art\. 5: https:\/\/example\.org\/bzo#5 \(Stand 2023-01-01\)\n- Begründung: Eigene Festlegung$/);
    assert.ok(!/GEB1/.test(v[0].beschreibung));
    assert.deepEqual(v[0].guids, ['GEB1']);
    assert.deepEqual(v[1].guids, ['GEB2']);
  });
  it('nicht prüfbar mit Grund am Raum, Hinweis an der Parzelle ohne Bauteil', () => {
    const t = bcfThemen(paket2, kopf);
    const r3 = t.find((x) => x.art === 'nichtPruefbar')!;
    assert.match(r3.titel, /^Nicht prüfbar: ein Bauteil – keine Raumhöhe/);
    assert.ok(!/RAUM9/.test(r3.beschreibung));
    assert.deepEqual(r3.guids, ['RAUM9']);
    assert.equal(t.find((x) => x.art === 'hinweis'), undefined);
  });
  it('Hinweise gleicher Art zu einem Thema mit Ortsliste; Bauteilname statt GlobalId', () => {
    const p3 = { ...paket2, hinweise: [
      { fokus: 'GEB2', text: 'Raum «Büro» endet 0,10 m unter der Decke' },
      { fokus: 'RAUM9', text: 'Raum «Büro» endet 0,20 m unter der Decke' },
      { fokus: 'GEB2', text: 'Kein Dachelement mit LoadBearing = wahr: D1' },
    ] } as never;
    const h = bcfThemen(p3, kopf, false, (g) => (g === 'GEB2' ? 'Garage (GEB2)' : undefined)).filter((x) => x.art === 'hinweis');
    assert.equal(h.length, 2);
    assert.match(h[0].titel, /^Hinweis \(2 Orte\)/);
    assert.match(h[0].beschreibung, /- Garage \(GEB2\): /);
    assert.match(h[0].beschreibung, /- ein Bauteil: /);
    assert.equal(h[1].titel, 'Hinweis: Kein Dachelement mit LoadBearing = wahr: D1 (Garage (GEB2))');
  });
  it('Hinweis lichte Höhe: Titel, Was/Warum/Wo, «Was tun» als Kommentar, keine GlobalId', () => {
    const p4 = { ...paket2, hinweise: [{ fokus: 'RAUM9', text: 'Raum «Empfang» endet 0,26 m unter der Decke. Die lichte Höhe ist bis zur Decke gemessen; Raumhöhe und Raumvolumen im Modell sind zu klein. Raum bis Unterkante Decke modellieren.' }] } as never;
    const h = bcfThemen(p4, kopf, false, () => 'EG06').find((x) => x.art === 'hinweis')!;
    assert.equal(h.titel, 'Lichte Höhe: Empfang (EG06) 0,26 m unter der Decke');
    assert.deepEqual(h.beschreibung.split('\n'), [
      'Was: Raum «Empfang» endet 0,26 m unter der Decke.',
      'Warum: Die lichte Höhe ist bis zur Decke gemessen; Raumhöhe und Raumvolumen im Modell sind zu klein.',
      'Wo: EG06', '', 'Geprüft für: Parzelle 7 · Variante A · Zonendatei X · Modell M0']);
    assert.deepEqual(h.kommentare, ['Was tun: Raum bis Unterkante Decke modellieren.']);
  });
  it('Sätze trennen, Schlusspunkt weg', () => {
    assert.deepEqual(saetze('Eins ist. Zwei «x» sind. Drei.'), ['Eins ist', 'Zwei «x» sind', 'Drei']);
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
    assert.match(t[0].titel, /Ist 0\.40, Grenze 0\.30/);
  });
  it('Projekt: je Thema eine Ansicht (bei bekannter Box auf die Bauteile), Bild je Ansicht, Kommentare; Datei lesbar', async () => {
    const boxVon = (g: string) => (g === 'GEB1' ? { x0: 0, x1: 10, lo: 0, hi: 6, z0: 0, z1: 10 } : undefined);
    const bilder = new Map([['1', 'data:image/png;base64,iVBORw0KGgo=']]);
    const pr = bcfProjektJeFall(paket2, kopf, kamera as never, bilder, boxVon);
    const themen = [...pr.topics.values()];
    assert.deepEqual(themen.map((t) => t.viewpoints.length), [1, 1, 1, 1]);
    assert.deepEqual(themen.map((t) => t.topicType), ['Remark', 'Issue', 'Issue', 'Request']);
    assert.deepEqual(themen.map((t) => t.creationAuthor), Array(4).fill('ivhb-check.ch'));
    assert.deepEqual(themen.map((t) => t.comments.length), [1, 2, 1, 1]);
    const farben = themen[1].viewpoints[0].components?.coloring ?? [];
    assert.equal(farben[0].color, 'FFFF0000');
    assert.deepEqual(farben[0].components.map((x) => x.ifcGuid), ['GEB1']);
    assert.deepEqual(themen[1].viewpoints[0].components?.selection?.map((x) => x.ifcGuid), ['GEB1']);
    assert.notDeepEqual(themen[1].viewpoints[0].perspectiveCamera, themen[0].viewpoints[0].perspectiveCamera);
    const a = bcfAnsichten(paket2, kopf, kamera as never, boxVon);
    assert.deepEqual(a.map((x) => x.map((y) => y.key)), [['0'], ['1'], ['2'], ['3']]);
    // die Datei: ohne Übersicht, nur Probleme; die Schlüssel zählen ohne sie
    const blob = await bcfAusPaketJeFall(paket2, kopf, kamera as never, new Map([['0', bilder.get('1')!]]), boxVon);
    const zurueck = await readBCF(blob);
    assert.equal(zurueck.topics.size, 3);
    const mit = [...zurueck.topics.values()].map((t) => t.viewpoints.map((v) => Boolean(v.snapshot || v.snapshotData)));
    assert.deepEqual(mit, [[true], [false], [false]]);
  });
});

describe('Bilder: Box aus der Szene (BCF.1)', () => {
  it('Vereinigung der Boxen; Teile ohne Box zählen nicht; ohne Box keine Ansicht', () => {
    const boxen: Record<number, unknown> = { 1: { min: { x: 0, y: 0, z: 0 }, max: { x: 2, y: 3, z: 4 } }, 2: { min: { x: 5, y: -1, z: 1 }, max: { x: 6, y: 1, z: 9 } } };
    const r = { getScene: () => ({ getEntityBoundingBox: (id: number) => boxen[id] ?? null }) } as never;
    assert.deepEqual(boxAusSzene(r, [1, 2, 3]), { x0: 0, x1: 6, lo: -1, hi: 3, z0: 0, z1: 9 });
    assert.equal(boxAusSzene(r, [3]), undefined);
    assert.equal(boxAusSzene(null, [1]), undefined);
  });
  it('verschiedene Bauteile geben verschiedene Kameras (also verschiedene Bilder)', () => {
    const k1 = kameraAufBox({ x0: 0, x1: 2, lo: 0, hi: 3, z0: 0, z1: 4 }, 1), k2 = kameraAufBox({ x0: 50, x1: 52, lo: 0, hi: 3, z0: 10, z1: 14 }, 1);
    assert.notDeepEqual(k1.position, k2.position);
  });
});

describe('Hinweise nur bei Modellierungsfehlern (BCF.1)', () => {
  it('Fehler im Modell ja; Information und Einschätzung nein', () => {
    for (const t of ['Raum «Empfang» endet 0,26 m unter der Decke. Raum bis Unterkante Decke modellieren.', 'Kein Dachelement mit LoadBearing = wahr: alle Dachelemente zählen zur Dachkonstruktion: D1',
      'Raum ohne SIA-416-Klassifikation: Hauptwohnraum und Anrechenbarkeit nicht bestimmt (2 von 5 Räumen)', 'Nutzungsangabe oder Zugang fehlt an 2 Räumen: A, B', 'EG: Geschoss «X» ohne Räume, nicht gezählt'])
      assert.equal(istModellierungsfehler(t), true, t);
    for (const t of ['Näherbaurecht (§ 270 Abs. 3 PBG): Mit Zustimmung des Nachbarn kann der Grenzabstand unterschritten werden.', 'Fassadenlänge fast gleich (10 / 10). Bitte prüfen.',
      'Hauptwohnseite nach der Fensterfläche bestimmt; die BZO nennt kein Merkmal (Eigene Festlegung).', 'Nebenbau mit nur Nebennutzflächen angenommen (§ 2a ABV), bitte prüfen'])
      assert.equal(istModellierungsfehler(t), false, t);
  });
  it('Bild der Verletzung aus dem Bericht, wenn vorhanden', () => {
    assert.equal(MASS_NR.grenzAbstand, '7.1');
    const pr = bcfProjektJeFall(paket2, kopf, kamera as never, undefined, undefined, false, undefined, new Map([['grenzAbstand', 'data:image/png;base64,iVBORw0KGgo=']]));
    const t = [...pr.topics.values()];
    assert.ok(t[0].viewpoints[0].snapshot && !t[1].viewpoints[0].snapshot);
  });
});

describe('Bild je verletzter Seite (BCF.1)', () => {
  it('«Mass#Seite» gewinnt vor «Mass»', () => {
    const p5 = { ...paket2, urteile: [
      { mass: 'grenzAbstand', fokus: 'u:1:seite:2', ist: '3', grenze: '3.5', verletzt: true },
      { mass: 'grenzAbstand', fokus: 'u:1:seite:3', ist: '2', grenze: '3.5', verletzt: true },
    ], r3: [], hinweise: [], fokus: { 'u:1:seite:2': { art: 'seite', nr: 2, baukoerper: '1', gebaeude: 'G' }, 'u:1:seite:3': { art: 'seite', nr: 3, baukoerper: '1', gebaeude: 'G' } } } as never;
    const bild = (x: string) => `data:image/png;base64,${x}`;
    const pr = bcfProjektJeFall(p5, kopf, kamera as never, undefined, undefined, false, undefined, new Map([['grenzAbstand', bild('AAAA')], ['grenzAbstand#1:seite:3', bild('BBBB')]]));
    const s = [...pr.topics.values()].map((t) => t.viewpoints[0].snapshot);
    assert.deepEqual(s, [bild('AAAA'), bild('BBBB')]);
  });
});

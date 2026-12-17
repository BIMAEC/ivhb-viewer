/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.31 «Neue Zone erkunden», ohne Atlas: drei Läufe aus den gespeicherten Antworten (pakete/baurecht/test/soll/atlas-antworten-v051.json),
 * Übereinstimmung, Bestätigung und Freigeben (Zonendatei «durchgesehen», vom Validator des Kerns geprüft).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Parser } from 'n3';
import * as kern from '@pruefung/baurecht';
import { checklistenElemente } from './atlasCheckliste';
import {
  antwortenJson, beantwortet, bzoUnvollstaendig, fehlendeTeile, grundVon, freigabeMoeglich, freigeben, frageLaeufe, richtigMoeglich, vergleiche, wertVonEingabe, zaehle, zaehleBestaetigt,
  type AtlasAbfrage, type Bestaetigung, type Lauf,
} from './zonenErkunden';
import { vergleichsquellen } from './zonenErkundenQuellen';

const KERN = process.env.PRUEF_BAURECHT_SRC ?? fileURLToPath(new URL('../../../../../../pakete/baurecht/src', import.meta.url));
const ROOT = path.resolve(KERN, '../../..');
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'pakete/baurecht/test/soll/atlas-antworten-v051.json'), 'utf8')) as {
  zonen: Array<{ gemeinde: string; zone: string; teile: Array<{ prompt_teil: string; antwort: string }> }> };
const zone = fixture.zonen[0];
const ONTO = ['ivhb.ttl', 'werkzeug/regelkern.ttl', 'zuerich.ttl', 'gemeinden/gemeinden.ttl', 'werkzeug/kontext.ttl'].map((d) => readFileSync(path.join(ROOT, 'ontologie', d), 'utf8'));
const pruefung = (text: string) => kern.pruefeZonendatei(text, kern.ontologieIndex(ONTO, Parser), Parser);

const PROMPTS = [1, 2, 3].map((teil) => ({ teil, text: `Prompt ${teil}` }));
const antwortVon = (teil: number, lauf: number): string => {
  const a = zone.teile.find((t) => Number(t.prompt_teil) === teil)!.antwort;
  const o = JSON.parse(a.slice(a.indexOf('{'), a.lastIndexOf('}') + 1)) as { punkte: Array<{ punkt: string; ergebnis: string; wert?: unknown }> };
  // Lauf 2: «grenzabstand_klein» anders; Lauf 3: «grenzabstand_klein» noch anders und «ausnuetzung» nicht geregelt
  for (const p of o.punkte) {
    if (lauf === 2 && p.punkt === 'grenzabstand_klein') p.wert = 99;
    if (lauf === 3 && p.punkt === 'grenzabstand_klein') p.wert = 98;
    if (lauf === 3 && p.punkt === 'fassadenhoehe') { p.wert = 77; }
  }
  return JSON.stringify(o);
};
const abfrage: AtlasAbfrage = async (_p, { lauf, teil }) => antwortVon(teil, lauf);

describe('Neue Zone erkunden: Läufe und Übereinstimmung', () => {
  it('3 Läufe nacheinander, 9 Fragen; die Zeilen sind die 43 Punkte der Checkliste', async () => {
    const reihenfolge: string[] = [];
    const laeufe = await frageLaeufe(PROMPTS, async (p, i) => { reihenfolge.push(`${i.lauf}.${i.teil}`); return abfrage(p, i); });
    assert.equal(reihenfolge.length, 9);
    assert.deepEqual(reihenfolge.slice(0, 4), ['1.1', '1.2', '1.3', '2.1']);
    assert.ok(laeufe.every((l) => l.gelesen));
    const zeilen = vergleiche(laeufe);
    assert.equal(zeilen.length, checklistenElemente().length);
  });

  it('einig / Mehrheit / uneinig; uneinige zuerst; die Zählung stimmt mit den Zeilen', async () => {
    const laeufe = await frageLaeufe(PROMPTS, abfrage);
    const zeilen = vergleiche(laeufe);
    const voll = zeilen.find((z) => z.punkt === 'grenzabstand_klein')!;
    assert.equal(voll.klasse, 'uneinig'); // 3 verschiedene Werte (Original, 99, 98)
    assert.equal(voll.anzahl, 1);
    assert.equal(richtigMoeglich(voll), false);
    assert.equal(zeilen[0].klasse, 'uneinig');
    const z = zaehle(zeilen, laeufe);
    assert.equal(z.punkte, zeilen.length);
    assert.equal(z.einig + z.mehrheit + z.uneinig + z.ohne, z.punkte); // «ohne»: Punkte, die kein Lauf nennt
    assert.equal(z.uneinig, 1); // grenzabstand_klein
    const fh = zeilen.find((x) => x.punkt === 'fassadenhoehe')!;
    assert.equal(fh.klasse, 'mehrheit'); // 2 von 3 gleich
    assert.equal(`${fh.anzahl}/${fh.von}`, '2/3');
    assert.equal(z.mehrheit, 1); // fassadenhoehe
  });

  it('ein abgebrochener Lauf wird nicht wiederholt; er zählt nur für die beantworteten Teile', async () => {
    let aufrufe = 0;
    const laeufe = await frageLaeufe(PROMPTS, async (p, i) => {
      aufrufe++;
      if (i.lauf === 2 && i.teil === 2) throw new Error('Zu viele Anfragen');
      return abfrage(p, i);
    });
    assert.equal(aufrufe, 3 + 2 + 3); // Lauf 2 bricht nach Teil 2 ab, Teil 3 wird nicht gefragt
    assert.deepEqual(laeufe.map((l) => l.gelesen), [true, false, true]);
    assert.match(laeufe[1].grund ?? '', /Zu viele Anfragen/);
    const zeilen = vergleiche(laeufe);
    assert.deepEqual([...new Set(zeilen.map((z) => z.von))].sort(), [2, 3]); // Punkte aus Teil 1 hat auch Lauf 2
    assert.equal(fehlendeTeile(laeufe), 'Teil 2/3 in einzelnen Läufen ohne Antwort');
    assert.equal(zaehle(zeilen, laeufe).gelesen, 2);
  });

  it('Fehlerantwort (0 Punkte) und unlesbarer Text machen den Lauf zum fehlgeschlagenen', async () => {
    const laeufe = await frageLaeufe(PROMPTS, async (p, i) => (i.lauf === 1 ? '{"punkte":[],"fehler":"Adresse nicht gefunden"}' : i.lauf === 2 ? 'Ich weiss es nicht' : abfrage(p, i)));
    assert.deepEqual(laeufe.map((l) => l.gelesen), [false, false, true]);
    assert.match(laeufe[0].grund ?? '', /keine Punkte \(Adresse nicht gefunden\)/);
    assert.match(laeufe[1].grund ?? '', /keine lesbare Antwort/);
  });

  it('BZO nur auszugsweise: unbeantwortete Teile sind «ohne», nie einig; Grund in voller Länge', async () => {
    const fehler = `Die BZO liegt nur auszugsweise vor. ${'Eine vollständige Suche ist nicht möglich. '.repeat(4)}`;
    const laeufe = await frageLaeufe(PROMPTS, async (p, i) => (i.teil === 1 ? abfrage(p, i) : JSON.stringify({ punkte: [], fehler })));
    const zeilen = vergleiche(laeufe);
    const z = zaehle(zeilen, laeufe);
    assert.equal(z.einig + z.mehrheit + z.uneinig + z.ohne, z.punkte);
    assert.ok(z.ohne > 0 && z.einig > 0);
    assert.ok(zeilen.filter((x) => x.klasse === 'ohne').every((x) => !richtigMoeglich(x)));
    assert.equal(fehlendeTeile(laeufe), 'Teil 2/3 in allen Läufen ohne Antwort');
    assert.equal(grundVon({ ...laeufe[0], grund: 'abgeschnitten' }), `Teil 2: ${fehler}`);
    assert.equal(bzoUnvollstaendig(laeufe), true);
    // nur ein Lauf antwortet: 1/1 ist nie «einig»
    const einer = await frageLaeufe(PROMPTS, async (p, i) => (i.lauf === 1 ? abfrage(p, i) : JSON.stringify({ punkte: [], fehler })));
    const e = zaehle(vergleiche(einer), einer);
    assert.equal(e.einig, 0);
    assert.ok(e.mehrheit > 0);
    // gar keine Antwort: nichts ist einig
    const nichts = await frageLaeufe(PROMPTS, async () => JSON.stringify({ punkte: [], fehler }));
    const n = zaehle(vergleiche(nichts), nichts);
    assert.equal(n.einig, 0);
    assert.equal(n.ohne, n.punkte);
  });

  it('Quellen: IVHB-Begriff und Kanton aus der Ontologie', () => {
    const q = vergleichsquellen(ONTO);
    const gr = q({ mass: 'ivhb:grenzAbstand', vorlage: 'ivhb:ZH_GrosserGrundabstand', art: 'Grenzwert' });
    assert.equal(gr.begriff, 'Grenzabstand');
    assert.match(gr.kanton ?? '', /grosser Grundabstand/);
    const bz = q({ mass: 'ivhb:baumassenziffer', art: 'Grenzwert' });
    assert.match(bz.kanton ?? '', /258 Abs. 3 PBG/);
    assert.equal(q({ mass: 'ivhb:gibtEsNicht' }).kanton, undefined);
    // der Name steht zuerst ohne Bezeichnung in einem anderen Block: die Bezeichnung gewinnt
    const q2 = vergleichsquellen(['ivhb:xMass ivhb:ausnahme [ ] .\n\nivhb:xMass a owl:DatatypeProperty ;\n  rdfs:label "Das X"@de .']);
    assert.equal(q2({ mass: 'ivhb:xMass' }).begriff, 'Das X');
  });
});

describe('Neue Zone erkunden: Bestätigen und Freigeben', () => {
  const alles = async () => {
    const laeufe = await frageLaeufe(PROMPTS, abfrage);
    return { laeufe, zeilen: vergleiche(laeufe) };
  };
  const antwortFuer = (z: ReturnType<typeof vergleiche>[number]): Bestaetigung =>
    richtigMoeglich(z) ? { wahl: 'richtig' } : z.typ === 'zahl' ? { wahl: 'anders', wert: '2' } : { wahl: 'nicht_geregelt' };

  it('Eingabe «anders»: Zahl mit Komma oder Einheit; Wörter; leer und Unsinn sind ungültig', () => {
    assert.equal(wertVonEingabe('zahl', '4,5 m'), 4.5);
    assert.equal(wertVonEingabe('zahl', 'viel'), undefined);
    assert.equal(wertVonEingabe('zahl', ''), undefined);
    assert.deepEqual(wertVonEingabe('menge', 'Flachdach, Schrägdach'), ['Flachdach', 'Schrägdach']);
    assert.equal(wertVonEingabe('wahl', 'Nein'), 'Nein');
  });

  it('Freigeben ist erst aktiv, wenn alle Zeilen beantwortet sind', async () => {
    const { zeilen } = await alles();
    const b: Record<string, Bestaetigung> = {};
    assert.equal(freigabeMoeglich(zeilen, b), false);
    for (const z of zeilen.slice(1)) b[z.punkt] = antwortFuer(z);
    assert.equal(zaehleBestaetigt(zeilen, b), zeilen.length - 1);
    assert.equal(freigabeMoeglich(zeilen, b), false);
    assert.throws(() => freigeben({ gemeinde: 'Testdorf', zone: 'W2' }, zeilen, b, pruefung), /nicht beantwortet/);
    b[zeilen[0].punkt] = antwortFuer(zeilen[0]);
    assert.equal(freigabeMoeglich(zeilen, b), true);
    // «richtig» bei einer uneinigen Zeile zählt nicht
    const uneinig = zeilen.find((z) => z.klasse === 'uneinig')!;
    assert.equal(beantwortet(uneinig, { wahl: 'richtig' }), false);
    assert.equal(beantwortet(uneinig, { wahl: 'anders', wert: '' }), false);
    assert.equal(beantwortet(uneinig, { wahl: 'anders', wert: '2' }), true);
  });

  it('Freigeben erzeugt die Zonendatei: Prüfstand durchgesehen, Werte der Bestätigung, Validator ohne Fehler', async () => {
    const { laeufe, zeilen } = await alles();
    const b: Record<string, Bestaetigung> = {};
    for (const z of zeilen) b[z.punkt] = antwortFuer(z);
    b.grenzabstand_klein = { wahl: 'anders', wert: '2', fundstelle: 'Art. 12 BZO' };
    const f = freigeben({ gemeinde: 'Testdörfli', zone: 'W 2/1.4' }, zeilen, b, pruefung, '2026-12-15');
    assert.equal(f.name, 'Testdorfli-W_2_1_4.ttl');
    assert.equal(f.bericht.fehler.length, 0);
    assert.match(f.text, /rd:pruefstand "durchgesehen"/);
    assert.doesNotMatch(f.text, /rd:pruefstand "entwurf"/);
    assert.match(f.text, /von einem Menschen gegen die BZO gelesen und bestätigt \(2026-12-15\)/);
    assert.match(f.text, /rd:gemeinde "Testdörfli"/);
    assert.match(f.text, /ivhb:wert "2"\^\^xsd:decimal[^]*Art\. 12 BZO/);
    assert.match(f.text, /ivhb:begruendung "BZO Testdörfli, Zone W 2\/1\.4: Wert von Atlas genannt/);
    const json = JSON.parse(antwortenJson({ gemeinde: 'Testdörfli', zone: 'W 2/1.4' }, laeufe, zeilen, b));
    assert.equal(json.laeufe.length, 3);
    assert.equal(json.zeilen.length, zeilen.length);
    assert.equal(json.zeilen.find((z: { punkt: string }) => z.punkt === 'grenzabstand_klein').bestaetigung.wahl, 'anders');
  });

  it('«nicht geregelt» wird zu rd:nichtGeregelt', async () => {
    const { zeilen } = await alles();
    const b: Record<string, Bestaetigung> = {};
    for (const z of zeilen) b[z.punkt] = antwortFuer(z);
    b.gesamtlaenge = { wahl: 'nicht_geregelt' };
    const f = freigeben({ gemeinde: 'Testdorf', zone: 'W2' }, zeilen, b, pruefung);
    assert.match(f.text, /rd:nichtGeregelt \[ rd:punkt "gesamtlaenge"/);
  });

  it('Fehler des Validators sperren das Freigeben', async () => {
    const { zeilen } = await alles();
    const b: Record<string, Bestaetigung> = {};
    for (const z of zeilen) b[z.punkt] = antwortFuer(z);
    assert.throws(() => freigeben({ gemeinde: 'Testdorf', zone: 'W2' }, zeilen, b, () => ({ fehler: [{ art: 'x', knoten: 'k', text: 'kaputt' }], hinweise: [], fehlendeBegriffe: [], werte: 0 })), /1 Fehler/);
  });
});

export type { Lauf };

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
  antwortenJson, beantwortet, bezeichnung, bruchText, istTabelle, nachThema, quelleZuFundstelle, zitateEinmal, zitatLesbar, bzoUnvollstaendig, sammleQuellen, wertAnzeige, fehlendeTeile, grundVon, freigabeMoeglich, freigeben, frageLaeufe, richtigMoeglich, vergleiche, wertVonEingabe, zaehle, zaehleBestaetigt,
  type AtlasAbfrage, type Bestaetigung, type Lauf,
} from './zonenErkunden';
import { vergleichsquellen } from './zonenErkundenQuellen';
import { quellenVon } from './chatApi';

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
    assert.equal(z.einig + z.mehrheit + z.uneinig + z.ohne + z.unklar, z.punkte); // «ohne»: Punkte, die kein Lauf nennt
    assert.equal(z.uneinig, 1); // grenzabstand_klein
    const fh = zeilen.find((x) => x.punkt === 'fassadenhoehe')!;
    assert.equal(fh.klasse, 'mehrheit'); // 2 von 3 gleich
    assert.equal(`${fh.anzahl}/${fh.von}`, '2/3');
    assert.equal(z.mehrheit, 1); // fassadenhoehe
  });

  it('Punktname als Bezeichnung («Fassadenhöhe») gilt wie die Kennung (Niederhasli 19.12.)', async () => {
    const laeufe = await frageLaeufe(PROMPTS, async (_p, i) => {
      const o = JSON.parse(antwortVon(i.teil, i.lauf)) as { punkte: Array<{ punkt: string; wert?: unknown }> };
      for (const x of o.punkte) if (x.punkt === 'fassadenhoehe') { x.punkt = 'Fassadenhöhe'; x.wert = 8.1; }
      return JSON.stringify(o);
    });
    const fh = vergleiche(laeufe).find((x) => x.punkt === 'fassadenhoehe')!;
    assert.equal(fh.klasse, 'einig');
    assert.equal(`${fh.anzahl}/${fh.von}`, '3/3');
    assert.ok(fh.teil && fh.teil !== 'undefined');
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
    assert.equal(z.einig + z.mehrheit + z.uneinig + z.ohne + z.unklar, z.punkte);
    assert.ok(z.ohne > 0 && z.einig > 0);
    assert.ok(zeilen.filter((x) => x.klasse === 'ohne').every((x) => !richtigMoeglich(x)));
    assert.equal(fehlendeTeile(laeufe), 'Teil 2/3 in allen Läufen ohne Antwort');
    assert.equal(grundVon({ ...laeufe[0], grund: 'abgeschnitten' }), `Teil 2: ${fehler}`);
    assert.equal(bzoUnvollstaendig(laeufe), true);
    // nur ein Lauf antwortet: 1/1 ist nie «einig»
    const einer = await frageLaeufe(PROMPTS, async (p, i) => (i.lauf === 1 ? abfrage(p, i) : JSON.stringify({ punkte: [], fehler })));
    const e = zaehle(vergleiche(einer), einer);
    assert.equal(e.einig, 0);
    assert.ok(e.unklar > 0);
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

describe('ATL.13: Quellen von Atlas', () => {
  const roh = [
    { law: 'BZO Egg', reference: 'BZO Egg, Art. 12', section: '12', printed_page: 14, url: 'https://oereb.zh.ch/egg-bzo.pdf', excerpt: 'x'.repeat(900) },
    { law: 'PBG', reference: '§ 270 PBG', url: null },
    'kein Objekt', null, { url: 'javascript:alert(1)' },
  ];
  it('quellenVon: nur Objekte mit Inhalt, nur http(s)-Adressen, Auszug gekürzt, nichts ergänzt', () => {
    const q = quellenVon(roh);
    assert.equal(q.length, 2);
    assert.equal(q[0].url, 'https://oereb.zh.ch/egg-bzo.pdf');
    assert.equal(q[0].excerpt?.length, 600);
    assert.equal(q[0].printed_page, '14');
    assert.equal(q[1].url, undefined);
    assert.deepEqual(quellenVon(undefined), []);
  });

  it('die Läufe tragen die Quellen; sammleQuellen führt Doppelte aus den Läufen zusammen, häufigste zuerst', async () => {
    const quellen = quellenVon(roh);
    const laeufe = await frageLaeufe(PROMPTS, async (p, i) => ({ text: antwortVon(i.teil, i.lauf), quellen: i.lauf === 3 ? quellen.slice(1) : quellen }));
    assert.ok(laeufe.every((l) => l.gelesen));
    const z = sammleQuellen(laeufe);
    assert.equal(z.length, 2);
    assert.equal(z[0].laeufe, 3);
    assert.deepEqual(z[0].teile, [1, 2, 3]);
    assert.deepEqual(z.map((x) => x.titel), ['§ 270 PBG', 'BZO Egg, Art. 12']);   // PBG in 3 Läufen, BZO in 2
    assert.equal(z[1].laeufe, 2);
    assert.deepEqual(z[1].stelle, ['Abschnitt 12', 'Seite 14']);
    assert.equal(z[1].url, 'https://oereb.zh.ch/egg-bzo.pdf');
    // ohne Quellen (alte Läufe, Abfrage liefert Text): leer
    assert.deepEqual(sammleQuellen(await frageLaeufe(PROMPTS, abfrage)), []);
    // sie stehen in der gespeicherten Antwort-Datei
    assert.match(antwortenJson({ gemeinde: 'Egg', zone: 'W2' }, laeufe, vergleiche(laeufe), {}), /BZO Egg, Art\. 12/);
  });
});

describe('ZV.2: «kein Zitat» heisst vermutlich nicht geregelt; Anzeige', () => {
  const fehler = 'Die BZO liegt nur auszugsweise vor.';
  // Teil 1 liefert Punkte, der Punkt «gesamtlaenge» fehlt in allen Läufen (kein Wert, kein Zitat)
  const ohnePunkt = (p: string) => async (_t: string, i: { lauf: number; teil: number }) => {
    const o = JSON.parse(antwortVon(i.teil, i.lauf)) as { punkte: Array<{ punkt: string }> };
    o.punkte = o.punkte.filter((x) => x.punkt !== p);
    return JSON.stringify(o);
  };

  it('kein Wert und kein Zitat in allen gelesenen Läufen: einig (vermutlich nicht geregelt), «richtig» möglich', async () => {
    const laeufe = await frageLaeufe(PROMPTS, ohnePunkt('gesamtlaenge'));
    const z = vergleiche(laeufe).find((x) => x.punkt === 'gesamtlaenge')!;
    assert.equal(z.keinZitat, true);
    assert.equal(z.klasse, 'einig');
    assert.equal(wertAnzeige(z), 'nicht geregelt');
    assert.equal(richtigMoeglich(z), true);
    const zz = zaehle(vergleiche(laeufe), laeufe);
    assert.ok(zz.einigKeinZitat >= 1);
    assert.equal(zz.einigWert + zz.einigNichtGeregelt + zz.einigKeinZitat + zz.einigUnklar, zz.einig);
  });

  it('Freigeben mit «richtig» schreibt rd:nichtGeregelt, im Ergebnis als «aus Atlas, vermutlich nicht geregelt» gekennzeichnet', async () => {
    const laeufe = await frageLaeufe(PROMPTS, ohnePunkt('gesamtlaenge'));
    const zeilen = vergleiche(laeufe);
    const b: Record<string, Bestaetigung> = {};
    for (const z of zeilen) b[z.punkt] = richtigMoeglich(z) ? { wahl: 'richtig' } : z.typ === 'zahl' ? { wahl: 'anders', wert: '2' } : { wahl: 'nicht_geregelt' };
    const f = freigeben({ gemeinde: 'Testdorf', zone: 'W2' }, zeilen, b, pruefung);
    assert.match(f.text, /rd:nichtGeregelt \[ rd:punkt "gesamtlaenge" ; rd:quelle "aus Atlas, vermutlich nicht geregelt/);
    assert.equal(f.name, 'Testdorf-W2.ttl');
  });

  it('kein Lauf hat den Teil beantwortet: «ohne», nie einig und kein «richtig»', async () => {
    const laeufe = await frageLaeufe(PROMPTS, async () => JSON.stringify({ punkte: [], fehler }));
    const zeilen = vergleiche(laeufe);
    assert.ok(zeilen.every((x) => x.klasse === 'ohne' && !x.keinZitat && !richtigMoeglich(x)));
    assert.equal(wertAnzeige(zeilen[0]), 'nicht gefunden');
  });

  it('Bezeichnung: nur das Label, ohne Anführungszeichen, Synonyme und Bezugsobjekt; Dateiname wie die Zonendateien', () => {
    assert.equal(bezeichnung({ punkt: 'dach_attika_geschosse', frage: '«Zahl der Dach- und Attikageschosse», an Gebäude, ≤; auch wenn die BZO sie zusammen zählt' }), 'Zahl der Dach- und Attikageschosse');
    assert.equal(bezeichnung({ punkt: 'fassadenhoehe', frage: '«Fassadenhöhe» (auch Traufseitige Fassadenhöhe), an Gebäude/Gebäudeseite, ≤' }), 'Fassadenhöhe');
    assert.equal(bezeichnung({ punkt: 'x' }), 'x');
    for (const [g, zone, name] of [['Bassersdorf', 'W2L 1.5', 'Bassersdorf-W2L_1_5.ttl'], ['Durnten', 'W 2.9', 'Durnten-W_2_9.ttl'], ['Elgg', 'W2A', 'Elgg-W2A.ttl'], ['Dürnten', 'W2', 'Durnten-W2.ttl']]) {
      assert.equal(`${kern.nameTeil(g)}-${kern.nameTeil(zone)}.ttl`, name);
    }
  });
});

describe('ZV.4: Bezeichnungen, Brüche, Zitate, Quellen, Themen', () => {
  it('alle Punkte der Checkliste haben eine eigene Bezeichnung', () => {
    const el = checklistenElemente() as unknown as Array<{ id: string; frage?: string }>;
    const namen = el.map((e) => bezeichnung({ punkt: e.id, frage: e.frage }));
    const doppelt = namen.filter((n, i) => namen.indexOf(n) !== i);
    assert.deepEqual(doppelt, []);
    assert.equal(bezeichnung({ punkt: 'mehrlaenge_klein_anteil', frage: '«Mehrlängenzuschlag zum kleinen Grundabstand» (Mass Grenzabstand), Anteil' }), 'Mehrlängenzuschlag zum kleinen Grundabstand: Anteil der Mehrlänge');
  });
  it('Brüche und LaTeX', () => {
    assert.equal(bruchText(0.33333), '1/3'); assert.equal(bruchText(0.66667), '2/3'); assert.equal(bruchText(0.4), '2/5'); assert.equal(bruchText(12), '12'); assert.equal(bruchText(0.123), '0.123');
    assert.equal(zitatLesbar('um $\\frac{1}{3}$ der Mehrlänge'), 'um 1/3 der Mehrlänge');
  });
  it('ZV.12: Zitat als Markdown-Tabelle behält die Zeilen und gilt als Tabelle; ein Satz bleibt einzeilig', () => {
    const tab = '| Zone | W1 | W2 |\n|---|---|---|\n| g) Grünflächenziffer*** mind. % | 20  |  20 |\n';
    assert.equal(zitatLesbar(tab), '| Zone | W1 | W2 |\n|---|---|---|\n| g) Grünflächenziffer*** mind. % | 20 | 20 |');
    assert.ok(istTabelle(zitatLesbar(tab)));
    assert.ok(istTabelle('Zone | W1\n:--- | ---:\nGZ | 20'));
    assert.equal(zitatLesbar('um  1/3 der\n  Mehrlänge '), 'um 1/3 der\nMehrlänge');
    assert.ok(!istTabelle('g) Grünflächenziffer*** | mind. % | 20 | 20 | 20'));
    assert.ok(!istTabelle('um 1/3 der Mehrlänge'));
  });
  it('Zitate einmal, auch wenn eines im anderen steckt', () => {
    const z = { laeufe: ['um $\\frac{1}{3}$ der Mehrlänge', 'um 1/3 der Mehrlänge', 'um 1/3 der Mehrlänge, höchstens 9 m', undefined].map((zitat) => ({ zitat })) } as never;
    assert.deepEqual(zitateEinmal(z), ['um 1/3 der Mehrlänge, höchstens 9 m']);
  });
  it('Quelle zur Fundstelle: gleicher Artikel, sonst das BZO-Dokument, sonst keine', () => {
    const q = (titel: string, url?: string, auszug?: string) => ({ titel, stelle: [], url, auszug, laeufe: 1, teile: [3] });
    const quellen = [q('PBG', 'https://x/pbg'), q('BZO Embrach', 'https://x/bzo', 'Art. 29 Abs. 1 Grundmasse')];
    assert.equal(quelleZuFundstelle(['Art. 29 Abs. 1 BZO'], quellen)?.url, 'https://x/bzo');
    assert.equal(quelleZuFundstelle(['Art. 29 Abs. 1 BZO'], quellen)?.genau, true);
    assert.deepEqual([quelleZuFundstelle(['Art. 7 BZO'], quellen)?.url, quelleZuFundstelle(['Art. 7 BZO'], quellen)?.genau], ['https://x/bzo', false]);
    assert.equal(quelleZuFundstelle(['Art. 7 BZO'], [q('PBG', 'https://x/pbg')]), undefined);
  });
  it('nach Thema in der Reihenfolge der Checkliste; Unbekanntes am Schluss', () => {
    const g = nachThema([{ thema: 'hoehen' }, { thema: 'grundabstaende' }, { thema: 'x' }], [['grundabstaende', 'Grundabstände'], ['hoehen', 'Höhen und Zuschläge']]);
    assert.deepEqual(g.map((x) => x.titel), ['Grundabstände', 'Höhen und Zuschläge', 'Weitere Punkte']);
  });
});

describe('ZV.6: Zählung der Kacheln', () => {
  it('nur ein Lauf mit Antwort: «unklar» (nicht übernommen, nicht abweichend); Nenner ist die Zahl der Läufe', async () => {
    const laeufe = await frageLaeufe(PROMPTS, async (_t, i) => {
      if (i.lauf > 1) throw new Error('keine Antwort');
      return antwortVon(i.teil, i.lauf);
    });
    const zz = zaehle(vergleiche(laeufe), laeufe);
    assert.equal(zz.einig, 0);
    assert.equal(zz.uneinig, 0);
    assert.equal(zz.mehrheit, 0);
    assert.equal(zz.unklar + zz.ohne, zz.punkte);
    assert.ok(vergleiche(laeufe).every((x) => x.gesamt === 3));
  });

  // ZV.7: nur konkrete Werte zählen; «?», «–», «n.g.» sind keine Werte
  it('Uster-ähnliche Muster: 10 Punkte', async () => {
    // je Punkt die Antworten der drei Läufe: Zahl = Wert, 'n.g.', '?' = unklar, '-' = Punkt nicht genannt
    const muster: Record<string, Array<unknown>> = {
      fassadenhoehe: [8, 8, 8], gesamthoehe: [11, 11, 'n.g.'], vollgeschosse: [2, 2, 3], dachgeschosse: [1, '-', '-'], attikageschosse: ['n.g.', 'n.g.', '-'],
      gesamtlaenge: ['-', '-', '-'], laenge_max: ['?', '?', 'n.g.'], breite_max: ['?', '-', '-'], strassenabstand: [5, 5.0, '5'], gebaeudeabstand: [4, 5, 6],
    };
    const laeufe = await frageLaeufe(PROMPTS, async (_p, i) => JSON.stringify({ punkte: Object.entries(muster).flatMap(([punkt, w]) => {
      const v = w[i.lauf - 1];
      if (v === '-') return [];
      return [{ punkt, ergebnis: v === 'n.g.' ? 'nicht_geregelt' : v === '?' ? 'unklar' : 'wert', ...(v === 'n.g.' || v === '?' ? {} : { wert: v }) }];
    }) }));
    const zl = Object.fromEntries(vergleiche(laeufe).map((x) => [x.punkt, x]));
    assert.equal(zl.fassadenhoehe!.klasse, 'einig');
    assert.equal(zl.gesamthoehe!.klasse, 'einig');   // 2 gleiche Werte, der dritte ohne Wert
    assert.equal(zl.gesamthoehe!.anzahl, 2);
    assert.equal(zl.vollgeschosse!.klasse, 'mehrheit');
    assert.equal(zl.dachgeschosse!.klasse, 'unklar');   // nur 1 Lauf nennt einen Wert
    assert.equal(zl.attikageschosse!.klasse, 'einig'); assert.equal(zl.attikageschosse!.mehrheit.schluessel, 'nicht_geregelt');
    assert.equal(zl.gesamtlaenge!.keinZitat, true); assert.equal(zl.gesamtlaenge!.klasse, 'einig');
    assert.equal(zl.laenge_max!.klasse, 'unklar'); assert.equal(zl.breite_max!.klasse, 'unklar');
    assert.equal(zl.strassenabstand!.klasse, 'einig'); assert.equal(zl.strassenabstand!.anzahl, 3);   // 5 = 5.0 = «5»
    assert.equal(zl.gebaeudeabstand!.klasse, 'uneinig');
  });
});

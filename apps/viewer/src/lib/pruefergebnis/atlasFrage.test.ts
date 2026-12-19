/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { baueFragePrompt, FRAGE_PROMPT_ID, hauptwohnseiteZeilen, vorsprungZeilen, kontextAuswahl, kontextPruefresultat, MAX_ELEMENT_ZEICHEN, MAX_ELEMENTE, MAX_FRAGE_ZEICHEN, rechtsgrundlageText, type GewaehltesElement } from './atlasFrage';
import { alsPruefergebnis } from '@/lib/baurecht-kern/paket';
import { darstellungAusQuads } from '@/lib/baurecht-kern/darstellung';
import { holeVorlage } from '@/lib/rdf/promptVorlagen';
import type { Pruefergebnis } from './pruefergebnis';
import { gegliederteHinweise, gegliederteR3, type HinweisGruppe } from './hinweise';

/** Cases of the package in groups (UI.1c). */
const faelle = (g: readonly HinweisGruppe[]) => g.reduce((s, x) => s + x.anzahl, 0);

const GEB = '1Js$qJGX97SQgSo52du$nv';
const P: Pruefergebnis = {
  format: 'pruefergebnis-v1',
  kopf: { modell: 'EFH_Grundlage', commit: '-', sauber: true, ontologieHash: '-', zaUrteileHash: '-', messwerte: '-', messwerteHash: '-', zeit: '2026-12-03T12:00:00Z' },
  urteile: [
    { mass: 'gebaeudeHoehe', fokus: GEB, ist: '8.40', grenze: '11', verletzt: false },
    { mass: 'grenzAbstand', fokus: '1:seite:3', ist: '5.1312', grenze: '8', verletzt: true },
  ],
  r3: [{ fokus: GEB, grund: 'Hauptwohnseite: aus dem Modell nicht bestimmbar (Merkmal der BZO)' }],
  hinweise: [
    { fokus: '1:seite:3', text: 'Grenzabstand unterschritten (5.131 m statt 8 m): zulässig nur mit Näherbaurecht (§ 270 Abs. 3 PBG).' },
    { fokus: GEB, text: 'Für den Lärmschutz gilt Bundesrecht (Lärmschutz-Verordnung). Der Lärmschutznachweis ist nicht Teil der Prüfung.' },
  ],
  zustaende: [
    { zustand: 'nichtGeregelt', fokus: GEB, mass: 'gruenflaechenZiffer' },
    { zustand: 'nichtGeregelt', fokus: GEB, mass: 'gruenflaechenZiffer' },
    { zustand: 'nichtAnwendbar', fokus: GEB, mass: 'baumassenZiffer' },
  ],
  fokus: { [GEB]: { art: 'element', guid: GEB }, '1:seite:3': { art: 'seite', baukoerper: '1', nr: 3, crs: 'EPSG:2056' } },
};
const KOPF = { parzelle: 'Parzelle EL5324 (CH827786708210), Zone Wohnzone 2A', egrid: 'CH827786708210', quelle: 'Variante A · Zonendatei Elgg W2A' };
const name = (g: string) => (g === GEB ? 'Gebäude «EFH»' : undefined);
/** Lines of the verdict table in a text. */
/** UI.2: a verdict line may end with its Fundstelle. */
const URTEIL_ENDE = / \| (verletzt|erfüllt)( \(Fundstelle: [^)]*\))?$/;
const urteilsZeilen = (t: string) => t.split('\n').filter((z) => URTEIL_ENDE.test(z)).length;

describe('Atlas fragen: Kontext und Prompt (UI.1)', () => {
  it('the template (P5-v005 since ATL.14: nothing from the context the question does not ask for) is in the viewer and has the four placeholders; P5-v001 stays', () => {
    const v = holeVorlage(FRAGE_PROMPT_ID);
    assert.equal(FRAGE_PROMPT_ID, 'P5-v005');
    assert.ok(holeVorlage('P5-v004').text.includes('keine Linkliste'), 'P5-v004 stays');
    assert.ok(holeVorlage(FRAGE_PROMPT_ID).text.includes('Weitere'));
    assert.ok(holeVorlage('P5-v003').text.includes('Nenne keine Seiten- oder Baukörpernummern.'), 'P5-v003 stays');
    assert.ok(holeVorlage(FRAGE_PROMPT_ID).text.includes('keine Linkliste'));
    assert.ok(holeVorlage(FRAGE_PROMPT_ID).text.includes('Nenne keine Seiten- oder Baukörpernummern.'));
    for (const ph of ['{PARZELLE}', '{PRUEFRESULTAT}', '{AUSWAHL}', '{FRAGE}']) assert.ok(v.text.includes(ph), ph);
    assert.match(v.sha256, /^[0-9a-f]{64}$/);
    assert.ok(v.text.includes('Nenne als Rechtsgrundlage die Fundstelle aus dem Prüfresultat.'), 'the new rule');
    assert.ok(!v.text.includes('Nenne bei jeder Rechtsgrundlage Erlass und Artikel'), 'the old rule is gone');
    assert.ok(holeVorlage('P5-v001').text.includes('Nenne bei jeder Rechtsgrundlage Erlass und Artikel'), 'v001 unchanged');
  });

  it('UI.2: each verdict line carries its Fundstelle word for word from the package; without one the line stays as before', () => {
    const mit: Pruefergebnis = { ...P, urteile: [
      { ...P.urteile[0], fundstelle: 'Annahme (vorläufig): kein Rechtswert' },
      { ...P.urteile[1], fundstelle: 'BZO Elgg, Art. 47; BZO Elgg, Art. 63 Abs. 1' },
    ] };
    const zeilen = kontextPruefresultat(mit, KOPF, 9000, name).split('\n');
    assert.equal(zeilen[3], 'grenzAbstand | Fassade | 5.13 | 8 | verletzt (Fundstelle: BZO Elgg, Art. 47; BZO Elgg, Art. 63 Abs. 1)');
    assert.equal(zeilen[4], 'gebaeudeHoehe | Gebäude «EFH» | 8.4 | 11 | erfüllt (Fundstelle: Annahme (vorläufig): kein Rechtswert)');
    assert.equal(rechtsgrundlageText({ ...P.urteile[0], fundstelle: '  ' }), undefined);
    // the Fundstelle belongs to its line: a cut verdict takes it along, a listed one keeps it whole
    const gross: Pruefergebnis = { ...P, urteile: Array.from({ length: 400 }, (_, i) => ({ mass: `mass${i}`, fokus: GEB, ist: '1', grenze: '2', verletzt: false, fundstelle: '§ 304 Abs. 2 PBG' })) };
    const q = baueFragePrompt(holeVorlage(FRAGE_PROMPT_ID).text, { kopf: KOPF, paket: gross, elemente: [], frage: 'Was fehlt?', name });
    const n = Number(q.match(/\((\d+) Urteile wegen der Länge nicht aufgeführt/)?.[1]);
    const gelistet = q.split('\n').filter((z) => URTEIL_ENDE.test(z));
    assert.ok(n > 0 && gelistet.length + n === 400, `${gelistet.length} + ${n}`);
    assert.ok(gelistet.every((z) => z.endsWith(' | erfüllt (Fundstelle: § 304 Abs. 2 PBG)')), 'no line without or with a cut Fundstelle');
    assert.ok(q.length <= MAX_FRAGE_ZEICHEN);
  });

  it('REC.1: with rechtsgrundlage the labels joined with «; », then «Begründung: …», no links; without it the Fundstelle', () => {
    const ERL = 'https://w3id.org/ivhb/erlasse#';
    const u = { ...P.urteile[0], fundstelle: 'BZO Elgg, Art. 47; Entscheid David (D45)', rechtsgrundlage: [
      { art: 'stelle', stelle: ERL + 'BZO_Elgg_Art47', label: 'BZO Elgg Art. 47', link: 'https://oerebdocs.zh.ch/documents?docid=1', stand: '2022-05-19' },
      { art: 'stelle', stelle: ERL + 'PBG_270_Abs1', label: 'PBG § 270 Abs. 1' },
      { art: 'begruendung', text: 'Entscheid David (D45)' }] };
    assert.equal(rechtsgrundlageText(u as never), 'BZO Elgg Art. 47; PBG § 270 Abs. 1; Begründung: Entscheid David (D45)');
    assert.equal(rechtsgrundlageText({ ...u, rechtsgrundlage: [{ art: 'begruendung', text: 'Annahme AB.2' }] } as never), 'Begründung: Annahme AB.2');
    assert.equal(rechtsgrundlageText({ ...u, rechtsgrundlage: [] } as never), 'BZO Elgg, Art. 47; Entscheid David (D45)');
    assert.equal(rechtsgrundlageText({ ...u, rechtsgrundlage: 'kaputt' } as never), 'BZO Elgg, Art. 47; Entscheid David (D45)');
    const zeilen = kontextPruefresultat({ ...P, urteile: [u as never] }, KOPF, 9000, name).split('\n');
    assert.ok(zeilen.some((z) => z.endsWith('(Fundstelle: BZO Elgg Art. 47; PBG § 270 Abs. 1; Begründung: Entscheid David (D45))')), 'Zeile mit Rechtsgrundlage');
    assert.ok(!zeilen.some((z) => z.includes('oerebdocs')), 'keine Links im Prompt');
  });

  it('the Prüfresultat: counts, violated first, values rounded, R3, Hinweise, states by name once, rules not checked by topic', () => {
    const k = kontextPruefresultat(P, KOPF, 9000, name);
    const zeilen = k.split('\n');
    assert.match(zeilen[0], /^Modell: EFH_Grundlage; Prüfung: Variante A · Zonendatei Elgg W2A/);
    assert.match(zeilen[1], /2 Urteile \(1 verletzt, 1 erfüllt\), 1 nicht prüfbar, 2 nicht geregelt, 1 nicht anwendbar, 2 Hinweise/);
    assert.equal(zeilen[3], 'grenzAbstand | Fassade | 5.13 | 8 | verletzt');
    assert.equal(zeilen[4], 'gebaeudeHoehe | Gebäude «EFH» | 8.4 | 11 | erfüllt');
    assert.ok(k.includes('- Hauptwohnseite (Gebäude «EFH»)'), k);
    assert.ok(k.includes('- Grenzabstand unterschritten (Fassade: 5.13 m statt 8 m). zulässig nur mit Näherbaurecht (§ 270 Abs. 3 PBG).'), k);
    assert.ok(k.includes('Nicht geregelt (kein Grenzwert in Zone und Kanton): gruenflaechenZiffer\n'), k);
    assert.ok(k.includes('Nicht geprüft (Vorschriften ausserhalb der Prüfung): Für den Lärmschutz gilt Bundesrecht'), k);
  });

  it('UI.1b: too long, the rules not checked go first; every verdict stays, and the cut is named', () => {
    const voll = kontextPruefresultat(P, KOPF, 9000, name);
    const k = kontextPruefresultat(P, KOPF, voll.length - 60, name);
    assert.ok(k.length <= voll.length - 60, String(k.length));
    assert.equal(urteilsZeilen(k), 2, 'both verdicts listed');
    assert.ok(!k.includes('Nicht geprüft (Vorschriften'), 'the rules not checked are cut first');
    // in order: the rules not checked, the masses not regulated, then the Hinweise; the R3 reasons stay. UI.1c: counted are cases
    // as in the head (2 Hinweise = 1 zum Modell + 1 nicht geprüft; 3 = 2 nicht geregelt + 1 nicht anwendbar)
    assert.ok(k.endsWith('(gekürzt wegen der Länge: 1 Hinweis zum Modell, 3 Fälle «nicht geregelt», «nicht anwendbar» oder «keine Linie», die Liste der nicht geprüften Vorschriften (1 Hinweis) nicht aufgeführt)'), k);
    assert.ok(k.includes('- Hauptwohnseite'), k);
    assert.ok(!k.includes('Urteile wegen der Länge'), 'no verdict cut');
  });

  it('the selection: «keine», at most MAX_ELEMENTE elements, long ones cut', () => {
    assert.equal(kontextAuswahl([]), 'keine');
    const e = (i: number): GewaehltesElement => ({ guid: `G${i}`, typ: 'IfcWindow', name: `F${i}`, eigenschaften: [['Pset_WindowCommon.IsExternal', 'true']], masse: [['Qto_WindowBaseQuantities.Area', '1.44 m²']] });
    const a = kontextAuswahl([e(1)]);
    assert.equal(a, '- IfcWindow «F1», GUID G1\n  Eigenschaften: Pset_WindowCommon.IsExternal = true\n  Mengen: Qto_WindowBaseQuantities.Area = 1.44 m²');
    const viele = kontextAuswahl(Array.from({ length: MAX_ELEMENTE }, (_, i) => e(i)), MAX_ELEMENTE + 2);
    assert.match(viele, /\(2 weitere gewählte Bauteile nicht mitgeschickt\)$/);
    const lang = kontextAuswahl([{ ...e(9), eigenschaften: Array.from({ length: 200 }, (_, i) => [`P.E${i}`, 'x'.repeat(10)] as [string, string]) }]);
    assert.ok(lang.length <= 1200 && lang.endsWith('(gekürzt)'));
  });

  it('the filled prompt: placeholders replaced, question at the end, never longer than the limit', () => {
    const v = holeVorlage(FRAGE_PROMPT_ID).text;
    const p = baueFragePrompt(v, { kopf: KOPF, paket: P, elemente: [], frage: '  Warum ist der Grenzabstand verletzt?  ', name });
    assert.ok(!/\{[A-Z]+\}/.test(p), 'no placeholder left');
    assert.ok(p.includes('Parzelle EL5324 (CH827786708210), Zone Wohnzone 2A\n'), 'EGRID not repeated when the parcel names it');
    assert.ok(p.includes('Gewählte Bauteile:\nkeine\n'));
    assert.ok(p.trimEnd().endsWith('Frage:\nWarum ist der Grenzabstand verletzt?'));
    // a large package is cut to fit; the question stays whole
    const gross: Pruefergebnis = { ...P, urteile: Array.from({ length: 400 }, (_, i) => ({ mass: `mass${i}`, fokus: GEB, ist: '1', grenze: '2', verletzt: false })) };
    const q = baueFragePrompt(v, { kopf: KOPF, paket: gross, elemente: [], frage: 'Was fehlt?', name });
    assert.ok(q.length <= MAX_FRAGE_ZEICHEN, String(q.length));
    assert.ok(q.endsWith('Frage:\nWas fehlt?'));
    // UI.1b: no verdict is left out silently: listed + counted as not listed = all 400; the Hinweise went before
    const n = Number(q.match(/\((\d+) Urteile wegen der Länge nicht aufgeführt: 0 verletzt, (\d+) erfüllt/)?.[1]);
    assert.equal(urteilsZeilen(q) + n, 400);
    assert.ok(!q.includes('Hinweise zum Modell:') && q.includes('1 Hinweis zum Modell') && q.includes('(1 Hinweis)'), 'the Hinweise are cut before the verdicts and named');
  });
});

describe('UI.1b: a large package (IT3 EFH_M4, kern output of the CLI: 43 verdicts, 5 violated, 5 R3, 21 Hinweise)', () => {
  const kern = JSON.parse(readFileSync(new URL('./fixtures/IT3_EFH_M4.pruefpaket.json', import.meta.url), 'utf8'));
  const M4 = alsPruefergebnis(kern, undefined, { modell: 'EFH_M4', grundlage: 'zonengraph', quelle: 'Zonendatei Elgg W2A' });
  const vorlage = holeVorlage(FRAGE_PROMPT_ID).text;
  // five selected elements, each as long as allowed
  const gross = (i: number): GewaehltesElement => ({ guid: `G${i}`, typ: 'IfcWall', name: `W${i}`, eigenschaften: Array.from({ length: 80 }, (_, j) => [`Pset_WallCommon.P${j}`, 'x'.repeat(12)] as [string, string]), masse: [] });
  const elemente = Array.from({ length: MAX_ELEMENTE }, (_, i) => gross(i));

  it('the package as it is fits: all 43 verdicts, nothing cut', () => {
    assert.equal(M4.urteile.length, 43);
    const q = baueFragePrompt(vorlage, { kopf: KOPF, paket: M4, elemente: [], frage: 'Was ist verletzt?' });
    assert.ok(q.length <= MAX_FRAGE_ZEICHEN, String(q.length));
    assert.equal(urteilsZeilen(q), 43);
    assert.ok(!q.includes('wegen der Länge'));
  });

  it('with 5 long elements: the Hinweise go, then elements; every verdict stays', () => {
    assert.ok(elemente.every((e) => kontextAuswahl([e]).length >= MAX_ELEMENT_ZEICHEN - 12));
    const q = baueFragePrompt(vorlage, { kopf: KOPF, paket: M4, elemente, gewaehltGesamt: MAX_ELEMENTE, frage: 'Was ist verletzt?' });
    assert.ok(q.length <= MAX_FRAGE_ZEICHEN, String(q.length));
    assert.equal(urteilsZeilen(q), 43, 'no verdict cut');
    // UI.1c: the cut Hinweise are counted as cases of the package (as in the head), not as groups
    const hinweise = Number(q.match(/gekürzt wegen der Länge: (\d+) Hinweise zum Modell/)?.[1]);
    assert.equal(hinweise, faelle(gegliederteHinweise(M4).zumModell));
    assert.ok(hinweise > gegliederteHinweise(M4).zumModell.length, 'M4 has groups with more than one case');
    const ng = Number(q.match(/die Liste der nicht geprüften Vorschriften \((\d+) Hinweise\)/)?.[1]);
    assert.equal(hinweise + ng, M4.hinweise.length, 'cut Hinweise add up to the head (21)');
    assert.ok(!q.includes('Hinweise zum Modell:'), 'all Hinweise went before an element');
    const weg = Number(q.match(/davon (\d+) wegen der Länge/)?.[1]);
    assert.ok(weg >= 1 && weg <= MAX_ELEMENTE, String(weg));
    assert.equal((q.match(/^- IfcWall /gm) ?? []).length, MAX_ELEMENTE - weg, 'elements sent and elements counted as cut add up');
  });

  it('very short: the verdicts go last, the fulfilled before the violated, and the numbers add up to 43', () => {
    const q = baueFragePrompt(vorlage, { kopf: KOPF, paket: M4, elemente, gewaehltGesamt: 7, frage: 'Was ist verletzt?' }, 3_000);
    assert.ok(q.length <= 3_000, String(q.length));
    const m = q.match(/\((\d+) Urteile wegen der Länge nicht aufgeführt: (\d+) verletzt, (\d+) erfüllt/);
    assert.ok(m, 'the cut verdicts are counted');
    assert.equal(urteilsZeilen(q) + Number(m![1]), 43);
    assert.equal(Number(m![2]), 0, 'the 5 violated verdicts stay while fulfilled ones can go');
    assert.equal(q.split('\n').filter((z) => / \| verletzt( \(Fundstelle: [^)]*\))?$/.test(z)).length, 5);
    assert.match(q, /Gewählte Bauteile:\n\(7 weitere gewählte Bauteile nicht mitgeschickt, davon 5 wegen der Länge\)/);
    assert.ok(q.includes('Zählung: 43 Urteile (5 verletzt, 38 erfüllt)'), 'the counts cover all');
  });

  /** The prompt with the largest limit (in steps of 25) at which `bedingung` holds; the cutting order makes that the first such state. */
  const ersteGrenze = (bedingung: (q: string) => boolean) => {
    for (let max = 3_000; max > 600; max -= 25) {
      const q = baueFragePrompt(vorlage, { kopf: KOPF, paket: M4, elemente: [], frage: 'Was ist verletzt?' }, max);
      if (bedingung(q)) return { q, max };
    }
    throw new Error('Grenze nicht gefunden');
  };
  const r3Gruppen = () => gegliederteR3(M4);
  /** R3 cases listed in a prompt: the first k groups, k = the lines of the section «Nicht prüfbar». */
  const r3Aufgefuehrt = (q: string) => {
    const teil = q.split('Nicht prüfbar (es fehlt etwas im Modell oder in den Daten):\n')[1] ?? '';
    const k = teil.split('\n').filter((z, i, a) => z.startsWith('- ') && a.slice(0, i).every((y) => y.startsWith('- '))).length;
    return faelle(r3Gruppen().slice(0, k));
  };

  it('UI.1c: R3 reasons cut: only after all fulfilled verdicts, before any violated one; listed + counted = 5 cases', () => {
    assert.equal(M4.r3.length, 5);
    const { q } = ersteGrenze((x) => x.includes('Fällen «nicht prüfbar» wegen der Länge'));
    const m = q.match(/\((\d+) von (\d+) Fällen «nicht prüfbar» wegen der Länge nicht aufgeführt\)/)!;
    assert.equal(Number(m[2]), 5, 'the whole is the number of the head');
    assert.equal(r3Aufgefuehrt(q) + Number(m[1]), 5);
    const u = q.match(/\((\d+) Urteile wegen der Länge nicht aufgeführt: (\d+) verletzt, (\d+) erfüllt/)!;
    assert.deepEqual([Number(u[2]), Number(u[3])], [0, 38], 'all fulfilled verdicts went first, no violated one');
    assert.equal(urteilsZeilen(q), 5);
  });

  it('UI.1c: violated verdicts cut: last of all; listed + counted = 5 violated, 43 verdicts', () => {
    const { q } = ersteGrenze((x) => /: [1-9]\d* verletzt, \d+ erfüllt; die Zählung/.test(x));
    const u = q.match(/\((\d+) Urteile wegen der Länge nicht aufgeführt: (\d+) verletzt, (\d+) erfüllt/)!;
    const verletztAufgefuehrt = q.split('\n').filter((z) => / \| verletzt( \(Fundstelle: [^)]*\))?$/.test(z)).length;
    assert.equal(verletztAufgefuehrt + Number(u[2]), 5);
    assert.equal(urteilsZeilen(q) + Number(u[1]), 43);
    assert.equal(Number(u[3]), 38);
    // by then all R3 reasons are cut too, and counted
    assert.match(q, /\(5 von 5 Fällen «nicht prüfbar» wegen der Länge nicht aufgeführt\)/);
    assert.ok(q.includes('Zählung: 43 Urteile (5 verletzt, 38 erfüllt), 5 nicht prüfbar'));
  });
});

describe('ATL.6: die Hauptwohnseite geht mit', () => {
  const I = 'https://w3id.org/ivhb#';
  const q = (s: string, p: string, o: string) => ({ subject: { value: s }, predicate: { value: p }, object: { value: o } });
  const seite = 'urn:baukoerper:1:seite:1';
  const d = darstellungAusQuads([
    q('urn:ifc:haus', `${I}hwsMerkmal`, `${I}MA_Fensterflaeche`),
    q(seite, `${I}istHauptwohnseite`, 'true'),
    q(seite, `${I}azimut`, '270'),
    q(seite, `${I}fassadenLaenge`, '10.01'),
    q('urn:ifc:f1', `${I}fensterflaeche`, '2.8'), q('urn:ifc:f1', `${I}anSeite`, seite),
    q('urn:ifc:f2', `${I}fensterflaeche`, '1.54'), q('urn:ifc:f2', `${I}anSeite`, seite),
    q('urn:ifc:r1', 'https://w3id.org/bot#adjacentElement', 'urn:ifc:f1'), q('urn:ifc:r1', `${I}istHauptwohnraum`, 'true'),
    q('urn:mp', `${I}fuerMessweise`, `${I}ZH_Hauptwohnseite_Messweise`), q('urn:mp', `${I}inZone`, 'urn:zone'), q('urn:mp', `${I}fundstelle`, 'BZO Elgg, Art. 63 Abs. 4'),
  ]);

  it('passes the kern values per Seite, only windows of Hauptwohnräume, with Merkmal and Fundstelle', () => {
    const z = hauptwohnseiteZeilen(d).join('\n');
    assert.match(z, /Merkmal: Fensterfläche der Hauptwohnräume \(BZO Elgg, Art\. 63 Abs\. 4\)/);
    assert.match(z, /Gewählt: Westfassade/);
    assert.match(z, /Westfassade \(gewählt\), Azimut 270°, Länge 10,01 m, Fenster an Hauptwohnräumen \(m² je Fenster\): 2,8$/m);
  });

  it('stands whole in the question, and nothing without such data', () => {
    const p = baueFragePrompt(holeVorlage(FRAGE_PROMPT_ID).text, { kopf: { ...KOPF, hauptwohnseite: hauptwohnseiteZeilen(d) }, paket: P, elemente: [], frage: 'Welche ist die Hauptwohnseite?' });
    assert.match(p, /Hauptwohnseite \(Angaben des Prüfkerns\):/);
    assert.deepEqual(hauptwohnseiteZeilen(darstellungAusQuads([])), []);
  });
});

describe('ATL.10: Hinweise «Raum endet unter der Decke» mit Raumnamen im Atlas-Kontext', () => {
  it('jeder Raum steht mit Namen und Wert im Prompt', () => {
    const R = (n: string, v: string, g: string) => ({ fokus: g, text: `Raum «${n}» endet ${v} m unter der Decke. Die lichte Höhe ist bis zur Decke gemessen; die Decke liegt höher.` });
    const p: Pruefergebnis = { ...P, hinweise: [R('Zimmer', '0,26', 'AAAAAAAAAAAAAAAAAAAAAA'), R('Bad', '0,30', 'BBBBBBBBBBBBBBBBBBBBBB'), R('Zimmer', '0,26', 'CCCCCCCCCCCCCCCCCCCCCC')] };
    const text = kontextPruefresultat(p, KOPF, 20_000, name);
    assert.match(text, /3 Räume enden unter der Decke \(Zimmer 0,26 m; Bad 0,30 m; Zimmer 0,26 m\)/);
  });
});

describe('ATL.11: Vorsprünge mit Bauteilnamen im Atlas-Kontext', () => {
  it('je Fassade die Bauteile mit Namen; ohne Vorsprung keine Zeile', () => {
    const n = (g: string) => ({ a: 'Bodenplatte', b: 'Geländer', c: 'Bodenplatte' } as Record<string, string>)[g];
    const z = vorsprungZeilen({ '1:seite:2': ['a', 'b'], '1:seite:1': ['c'], '1:seite:9': [] }, new Map([['1:seite:2', 'Ostfassade'], ['1:seite:1', 'Westfassade']]), n);
    assert.deepEqual(z, ['Vorsprung an der Ostfassade: 2 Bauteile (Bodenplatte; Geländer)', 'Vorsprung an der Westfassade: 1 Bauteil (Bodenplatte)']);
    const text = kontextPruefresultat(P, { ...KOPF, vorsprungZeilen: z }, 20_000, name);
    assert.ok(text.includes('Vorsprung an der Ostfassade: 2 Bauteile (Bodenplatte; Geländer)'));
  });
});

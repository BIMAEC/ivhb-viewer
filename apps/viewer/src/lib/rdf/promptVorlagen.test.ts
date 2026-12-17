/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { PROMPT_VORLAGEN } from './promptVorlagen.generated';
import { baueAPrompts, baueNachweis, gemerktePrompts, holeVorlage, merkePrompts, PROMPT_STANDARD, sha256Hex, vergissPrompts } from './promptVorlagen';
import type { PromptParcelInfo } from './baurechtPrompts';

// The Markdown files in experiments/prompts/ are the one source (D-023 point 8); skipped where that folder is not next to the viewer.
const REPO = '../../../../../../../';
const hatRepo = existsSync(new URL(REPO + 'tools/prompts-erzeugen.mjs', import.meta.url));

/** The text of a prompt file as the hash rule says: after the second line `---` and the blank line, LF. */
function mdText(datei: string): string {
  const zeilen = readFileSync(new URL(REPO + datei, import.meta.url), 'utf8').replace(/\r\n/g, '\n').split('\n');
  const trenner = zeilen.map((z, i) => (z === '---' ? i : -1)).filter((i) => i >= 0);
  let start = trenner[1] + 1;
  if (zeilen[start] === '') start += 1;
  return zeilen.slice(start).join('\n');
}

describe('generierte Prompt-Vorlagen passen zu den Markdown-Dateien', () => {
  it('Text, Hash und Länge jeder Vorlage stimmen mit der Datei überein', { skip: !hatRepo }, () => {
    for (const v of PROMPT_VORLAGEN) {
      const text = mdText(v.datei);
      assert.equal(v.text, text, `${v.datei}: Text weicht ab (node tools/prompts-erzeugen.mjs)`);
      assert.equal(v.sha256, createHash('sha256').update(text, 'utf8').digest('hex'), `${v.datei}: Hash weicht ab`);
      assert.equal(v.zeichen, [...text].length, `${v.datei}: Länge weicht ab`);
    }
  });

  it('die ganze generierte Datei ist die, die das Skript heute erzeugt', { skip: !hatRepo }, async () => {
    const modul = (await import(new URL(REPO + 'tools/prompts-erzeugen.mjs', import.meta.url).href)) as { erzeuge: () => string };
    const datei = readFileSync(new URL('./promptVorlagen.generated.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(datei, modul.erzeuge(), 'promptVorlagen.generated.ts passt nicht zu experiments/prompts/*.md: node tools/prompts-erzeugen.mjs');
  });

  it('der Kopf jeder Datei nennt denselben Hash (body_sha256)', { skip: !hatRepo }, () => {
    for (const v of PROMPT_VORLAGEN) {
      const kopf = readFileSync(new URL(REPO + v.datei, import.meta.url), 'utf8').match(/^body_sha256:\s*"?([0-9a-f]{64})"?/m);
      assert.equal(kopf?.[1], v.sha256, `${v.datei}: body_sha256 im Kopf`);
    }
  });

  it('die Standardversionen gibt es', () => {
    for (const teil of [1, 2]) {
      holeVorlage(PROMPT_STANDARD.A, teil);
      holeVorlage(PROMPT_STANDARD.B, teil);
    }
    holeVorlage(PROMPT_STANDARD.C);
    holeVorlage(PROMPT_STANDARD.C1);
    assert.throws(() => holeVorlage('P1-v999', 1), /fehlt in promptVorlagen\.generated\.ts/);
  });
});

describe('sha256Hex', () => {
  it('gleicht node:crypto bei kurzen, langen und Unicode-Texten (auch an den Blockgrenzen)', () => {
    const proben = ['', 'a', 'Grösse «Grenzabstand» ≥ 4.0 m', ...[55, 56, 63, 64, 65, 119, 120, 1000].map((n) => 'x'.repeat(n)), PROMPT_VORLAGEN[0].text];
    for (const p of proben) assert.equal(sha256Hex(p), createHash('sha256').update(p, 'utf8').digest('hex'), `Länge ${p.length}`);
  });
});

// Behaviour of variant A did not change with the change to one source: the output equals the former builder (still there for the Turtle and
// single prompts of the hand-pasted dialog) for every kind of parcel data.
const VOLL: PromptParcelInfo = { nummer: '3052', egrid: 'CH367760408580', lv95: { e: 2700000.1, n: 1260000.2 }, gemeinde: 'Elgg', zonen: [{ code: 'W2', bezeichnung: 'Wohnzone 2 (W2)', anteilProzent: 100 }] };
const FAELLE: Array<[string, string, PromptParcelInfo | undefined]> = [
  ['Adresse und volle Parzellendaten', 'Im Boden 3, 8353 Elgg', VOLL],
  ['Ortsteil: politische Gemeinde weicht ab', 'Brunnenstrasse 9, 8632 Tann', { ...VOLL, gemeinde: 'Dürnten' }],
  ['mehrere Zonen', 'Kellerhofstrasse 3, 8353 Elgg', { ...VOLL, zonen: [{ code: 'W2A', bezeichnung: 'Wohnzone 2A', anteilProzent: 62 }, { code: 'K', bezeichnung: 'Kernzone', anteilProzent: 38 }] }],
  ['ohne Adresse (nur Parzelle)', '', VOLL],
  ['ohne Parzellendaten', 'Im Boden 3, 8353 Elgg', undefined],
  ['ohne Koordinaten und Zone', 'Im Boden 3, 8353 Elgg', { nummer: '3052', gemeinde: 'Elgg' }],
  ['nur Zone', 'Im Boden 3, 8353 Elgg', { zonen: [{ code: 'W3', bezeichnung: 'W3', anteilProzent: 100 }] }],
  ['ohne Adresse und ohne Daten', '', undefined],
];

describe('Variante A aus der Vorlage', () => {
  // ONT.2: der Vergleich mit dem früheren Baustein (buildTriplesPrompt) ist mit diesem entfernt.
  it('beide Teile bleiben unter dem Limit des Atlas-Chats (10 000 Zeichen), auch mit langer Adresse und mehreren Zonen', () => {
    const lang = 'Sehr lange Strassenbezeichnung der Gemeinde Musterhausen am See 123b, 8999 Musterhausen am Albis';
    const { texte } = baueAPrompts(lang, { ...VOLL, gemeinde: 'Hausen am Albis', zonen: FAELLE[2][2]!.zonen });
    for (const t of texte) assert.ok([...t].length < 10000, `${[...t].length} Zeichen`);
  });

  it('der Nachweis trägt Vorlagen-Hash, Hash und Text des fertigen Prompts', () => {
    const { texte, nachweise } = baueAPrompts('Im Boden 3, 8353 Elgg', VOLL);
    assert.equal(nachweise.length, 2);
    nachweise.forEach((n, i) => {
      assert.equal(n.promptId, PROMPT_STANDARD.A);
      assert.equal(n.vorlagenHash, holeVorlage(PROMPT_STANDARD.A, i + 1).sha256);
      assert.equal(n.textHash, createHash('sha256').update(texte[i], 'utf8').digest('hex'));
      assert.equal(n.text, texte[i]);
      assert.equal(n.zeichen, [...texte[i]].length);
    });
  });
});

describe('gemerkte Prompts', () => {
  it('der letzte Satz je Variante gilt, mit Zeit und Fork-Commit', () => {
    vergissPrompts();
    assert.equal(gemerktePrompts('A'), null);
    const n = baueNachweis('Stufe 2', holeVorlage(PROMPT_STANDARD.C), 'fertig');
    merkePrompts('C', [n], new Date('2026-11-14T10:00:00Z'));
    const satz = gemerktePrompts('C');
    assert.equal(satz?.gesendet, '2026-11-14T10:00:00.000Z');
    assert.equal(satz?.forkCommit, 'unbekannt'); // outside a Vite build
    assert.equal(satz?.prompts[0].promptId, 'P4-v012');
    vergissPrompts();
  });
});

describe('Variante C aus der Vorlage', () => {
  it('nennt die Wertliste der Hauptwohnseite mit besonnt und keine_regel', () => {
    assert.match(holeVorlage(PROMPT_STANDARD.C).text, /ausrichtung: besonnt \| keine \| keine_regel \| sued/);
  });
});

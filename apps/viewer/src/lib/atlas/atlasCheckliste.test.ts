/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * «Prüfen B» nach der Checkliste (AP.2), ohne Atlas:
 *   1. die drei Prompts für die 6 Testfälle: Vorlagen P2-v054/1–3 (ZV.12, vorher P2-v053, davor P2-v052/1, P2-v052/2, P2-v050/3), alle Platzhalter gefüllt, die neuen Punkte gefragt,
 *      Kniestock nicht mehr, Drittel gerundet wie die Zonendateien (Höchstwert 0.33334), unter dem Limit des Atlas-Chats;
 *   2. die Zonendatei aus gespeicherten Antworten (pakete/baurecht/test/soll/atlas-antworten-v051.json) = die des Kerns, Form wie der Skill zonenwert.
 * Der frühere Vergleich mit der Serie pg-v051-n3 (Prompts und Zonendateien byte-gleich) gilt seit AP.2 nicht mehr: Prompt, Checkliste und
 * Form der Zonendatei sind geändert. Die Serie bleibt Beleg (SharePoint 03_Iteration/experimente/laeufe, Tag vor-bereinigung).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as kern from '@pruefung/baurecht';
import { bPrompts, bZonendatei, B_TEILE, B_CHECKLISTE_VERSION, NACHFRAGE, checklistenElemente } from './atlasCheckliste';
import { holeVorlage } from '@/lib/rdf/promptVorlagen';

const KERN = process.env.PRUEF_BAURECHT_SRC ?? fileURLToPath(new URL('../../../../../../pakete/baurecht/src', import.meta.url));
const ROOT = path.resolve(KERN, '../../..');
const testfaelle = (JSON.parse(readFileSync(path.join(ROOT, 'pakete/baurecht/daten/checkliste-zonen-6.json'), 'utf8')) as {
  parzellen: Array<{ testfall_id: string; adresse: string; nummer: string; egrid: string; e: number; n: number; gemeinde: string; zone: string; bez: string }> }).parzellen;
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'pakete/baurecht/test/soll/atlas-antworten-v051.json'), 'utf8')) as {
  zonen: Array<{ testfall_id: string; gemeinde: string; zone: string; teile: Array<{ run_id: string; prompt_id: string; prompt_teil: string; antwort: string }> }> };

describe('Prüfen B nach der Checkliste (AP.2)', () => {
  it('Teile P2-v054/1, P2-v054/2, P2-v054/3; Checkliste v14; Nachfrage je Teil', () => {
    assert.deepEqual(B_TEILE.map((t) => `${t.id}/${t.teil}`), ['P2-v054/1', 'P2-v054/2', 'P2-v054/3']);
    assert.equal(B_CHECKLISTE_VERSION, 'v14');
    assert.deepEqual(Object.keys(NACHFRAGE), ['nachfrage_teil1', 'nachfrage_teil2', 'nachfrage_teil3']);
    assert.ok(!checklistenElemente().some((e) => e.id === 'kniestock'));
  });

  it('Prompts für die 6 Testfälle: gefüllt, neue Punkte gefragt, ohne Kniestock, Drittel gerundet, unter 30 000 Zeichen', () => {
    for (const t of testfaelle) {
      const [p1, p2, p3] = bPrompts({ adresse: t.adresse, nummer: t.nummer, egrid: t.egrid, e: t.e, n: t.n, gemeinde: t.gemeinde, zone: t.zone, bez: t.bez });
      for (const p of [p1, p2, p3]) {
        assert.ok(!/\{[A-Z]+\}/.test(p.text), `${t.testfall_id} ${p.vorlage.id}/${p.vorlage.teil}: Platzhalter offen`);
        assert.ok([...p.text].length < 30000, `${t.testfall_id} ${p.vorlage.id}/${p.vorlage.teil}: ${[...p.text].length} Zeichen`);
        assert.ok(!p.text.includes('= 0.333)') && !p.text.includes('= 0.333;') && !p.text.includes('(1/3 = 0.333)'), `${t.testfall_id}: alte Rundung`);
        assert.ok(!/kniestock/i.test(p.text), `${t.testfall_id} ${p.vorlage.id}/${p.vorlage.teil}: Kniestock`);
      }
      for (const punkt of ['[strassenabstand]', '[gesamtlaenge]', '[gebaeudeabstand]']) assert.ok(p1.text.includes(punkt), `${t.testfall_id} Teil 1: ${punkt}`);
      for (const punkt of ['[gewerbeanteil]', '[gewerbeanteil_bezug]', '[dachaufbauten_anteil]']) assert.ok(p2.text.includes(punkt), `${t.testfall_id} Teil 2: ${punkt}`);
      assert.ok(p3.text.includes('[ausnuetzung_mindest]') && p3.text.includes('[baumasse_mindest]'), `${t.testfall_id} Teil 3`);
      assert.ok(p1.text.includes('0.33333') && p2.text.includes('0.33334'), `${t.testfall_id}: Rundung der Drittel`);
    }
  });

  it('Zonendatei aus gespeicherten Antworten = die des Kerns, Form wie der Skill zonenwert', () => {
    const teile = JSON.parse(readFileSync(path.join(ROOT, 'pakete/baurecht/daten/checkliste-teile.json'), 'utf8')) as Record<string, string[]>;
    for (const z of fixture.zonen) {
      // Die gespeicherten Antworten gehören zu P2-v048/v051/v050; hier zählt nur der Weg Antwort → Zonendatei (Teil 1, 2, 3)
      const v = bZonendatei(z, z.teile.map((t) => ({ teil: Number(t.prompt_teil), run_id: t.run_id, antwort: t.antwort })));
      const k = kern.zonendateiAusTeilen(z, 1, z.teile.map((t) => ({ run_id: t.run_id, prompt_id: B_TEILE.find((b) => b.teil === Number(t.prompt_teil))!.id,
        prompt_teil: t.prompt_teil, antwort: t.antwort })), checklistenElemente(), teile);
      assert.equal(v.text, k.text, z.testfall_id);
      assert.ok(v.knoten > 5, z.testfall_id);
      assert.ok(v.text.includes(`rd:quelle "${kern.ATLAS_QUELLE}"`), z.testfall_id);
      assert.ok(!/rd:pruefstand "(?!entwurf")/.test(v.text), `${z.testfall_id}: nur «entwurf»`);
      assert.match(v.text, /rd:nichtGeregelt \[ rd:punkt "/, z.testfall_id);
      assert.match(v.text, /rdfs:comment "Atlas-Antwort, Wortlaut nicht geprüft: «/, z.testfall_id);
    }
  });
});

describe('P2-v054 für B und den Zonen-Validator (ZV.8, ZV.10, ZV.12)', () => {
  const REGELN = [
    'Lehne keinen Teil ab; setze für jeden Punkt einzeln «wert», «nicht_geregelt» oder «unklar».',
    'Regelt die BZO einen Punkt nicht, gilt «nicht_geregelt». «unklar» nur dann, wenn die Stelle gefunden ist, der Wert aber nicht eindeutig ist.',
    'den Wert der eigenen Zone nach ihrer Stellung zuordnen. Den Punktnamen («punkt») genau so zurückgeben, wie er in der Liste steht.',
    'Steht der Wert in einer Tabelle: «zitat» als Markdown-Tabelle mit Zeilenumbrüchen (im JSON \\n), mit der Kopfzeile (Zonen) und der Zeile des Werts',
  ];
  const VORHER = [['P2-v052', 1], ['P2-v052', 2], ['P2-v050', 3]] as const;

  it('P2-v054 = P2-v052/1, P2-v052/2, P2-v050/3 mit genau den vier Regeln vor «Findest du Parzelle oder BZO nicht»; die alten Vorlagen bleiben', () => {
    for (const [i, b] of B_TEILE.entries()) {
      const alt = holeVorlage(VORHER[i][0], VORHER[i][1]).text, neu = holeVorlage(b.id, b.teil).text;
      for (const r of REGELN) assert.ok(!alt.includes(r) && neu.split(r).length === 2, `${b.id}/${b.teil}: ${r.slice(0, 30)}`);
      const einschub = neu.slice(neu.indexOf('\n- Antworte mit dem, was'), neu.indexOf('\n\nFindest du Parzelle oder BZO nicht:'));
      assert.equal(neu.replace(einschub, ''), alt, `${b.id}/${b.teil}: sonst gleicher Text`);
    }
  });

  it('die gefüllten Prompts der 6 Testfälle tragen jede Regel genau einmal (kein doppelter Einschub)', () => {
    for (const t of testfaelle) {
      for (const p of bPrompts({ adresse: t.adresse, nummer: t.nummer, egrid: t.egrid, e: t.e, n: t.n, gemeinde: t.gemeinde, zone: t.zone, bez: t.bez })) {
        assert.equal(p.vorlage.id, 'P2-v054');
        for (const r of REGELN) assert.equal(p.text.split(r).length, 2, `${t.testfall_id} Teil ${p.vorlage.teil}: ${r.slice(0, 30)}`);
      }
    }
  });
});

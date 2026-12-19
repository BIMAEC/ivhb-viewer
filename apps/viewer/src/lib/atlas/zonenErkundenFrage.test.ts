import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atlasFrageZurZeile, chatZustandFuerFrage, egridAusParzelle } from './zonenErkundenFrage';
import { useAtlasChatStore } from '../../components/viewer/AtlasChatFenster';
import { bezeichnung, beispiel } from './zonenErkunden';
import { vergleichsquellen } from './zonenErkundenQuellen';
import { checklistenElemente } from './atlasCheckliste';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const zone = { gemeinde: 'Elgg', code: 'W2A', parzelle: 'Parzelle 123 (CH123456789012), Elgg · Zone W2A' };
const HWS = { punkt: 'hws_seite', frage: 'Hauptwohnseite: auf welcher Gebäudeseite der grosse Grundabstand gilt (nur Merkmale, die die BZO nennt; «sonstige» nur, wenn kein Wort passt, nie zusätzlich)' };

test('EGRID aus der Bezeichnung der Parzelle', () => {
  assert.equal(egridAusParzelle(zone.parzelle), 'CH123456789012');
  assert.equal(egridAusParzelle('Hauptstrasse 1, Elgg'), '');
});

test('«Atlas fragen» setzt Frage und EGRID im Chat-Store, ohne zu senden', () => {
  const f = atlasFrageZurZeile(zone, { punkt: 'grenzabstand_gross', frage: '«grosser Grundabstand» (Mass Grenzabstand), an Gebäudeseite, ≥' });
  assert.match(f.frage, /^Wo regelt die BZO Elgg «grosser Grundabstand» für die Zone W2A\?/);
  assert.match(f.frage, /Bitte Artikel, Absatz und wörtliches Zitat; steht der Wert in einer Tabelle, zitiere sie mit Kopfzeile; regelt die BZO es nicht, sag das\.$/);
  useAtlasChatStore.getState().setze(chatZustandFuerFrage(f, useAtlasChatStore.getState(), () => 's1'));
  const s = useAtlasChatStore.getState();
  assert.equal(s.parzelle, 'CH123456789012');
  assert.equal(s.frage, f.frage);
  assert.equal(s.verlauf.length, 0);
  assert.equal(s.laeuft, false);
});

test('die Frage geht auf die Zeile ein: Name, Bedeutung, was Atlas sagte', () => {
  const f = atlasFrageZurZeile(zone, HWS, { gemeint: 'Auf welcher Seite gilt der grosse Grundabstand.', bisher: 'nicht geregelt, ohne Zitat (3 von 3 Läufen)' });
  assert.match(f.frage, /«Seite des grossen Grundabstands \(Hauptwohnseite\)»/);
  assert.match(f.frage, /Gemeint ist: Auf welcher Seite gilt der grosse Grundabstand\./);
  assert.match(f.frage, /In meinen Läufen sagte Atlas: nicht geregelt, ohne Zitat \(3 von 3 Läufen\)\./);
});

test('die Zone des Validators gilt auch bei anderer Parzelle im Chat: neue Sitzung, alter Verlauf weg', () => {
  const f = atlasFrageZurZeile(zone, HWS);
  const z = chatZustandFuerFrage(f, { parzelle: 'CH999', verlauf: [{ rolle: 'frage', text: 'x' }], laeuft: false }, () => 'neu');
  assert.equal(z.parzelle, 'CH123456789012');
  assert.deepEqual(z.verlauf, []);
  assert.equal(z.sessionId, 'neu');
  // dieselbe Parzelle: der Verlauf bleibt
  const gleich = chatZustandFuerFrage(f, { parzelle: 'CH123456789012', verlauf: [{}], laeuft: false }, () => 'neu');
  assert.equal('verlauf' in gleich, false);
  // läuft eine Frage, wird nichts zurückgesetzt
  assert.equal('verlauf' in chatZustandFuerFrage(f, { parzelle: 'CH999', verlauf: [{}], laeuft: true }, () => 'neu'), false);
});

test('alle Namen: kein Name ist ein Wort der Auswahl', () => {
  for (const e of checklistenElemente() as unknown as Array<{ id: string; frage: string }>) {
    const n = bezeichnung({ punkt: e.id, frage: e.frage });
    assert.notEqual(n, 'sonstige');
    assert.ok(!n.endsWith('…'), `${e.id}: ${n}`);
  }
  assert.equal(bezeichnung(HWS), 'Seite des grossen Grundabstands (Hauptwohnseite)');
  assert.ok(beispiel('hws_seite') && beispiel('dachgeschosse') && !beispiel('fassadenhoehe'));
});

test('Kanton-Vergleich: keine Toleranzen der Messweise', () => {
  const ROOT = path.resolve(process.env.PRUEF_BAURECHT_SRC ?? fileURLToPath(new URL('../../../../../../pakete/baurecht/src', import.meta.url)), '../../..');
  const v = vergleichsquellen(['ivhb.ttl', 'zuerich.ttl'].map((d) => readFileSync(path.join(ROOT, 'ontologie', d), 'utf8')));
  const k = v({ mass: undefined, messweise: 'ivhb:ZH_Hauptwohnseite_Messweise', art: 'Messparameter' }).kanton ?? '';
  assert.ok(!/gleich lang|0\.001/.test(k), k);
});

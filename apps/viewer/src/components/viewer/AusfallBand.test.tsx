/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// API.1 (David 17.12., «Hinweis, wenn eine der APIs failt»): gelbes Band, Erkennung der Dienstfehler, Atlas «Erneut versuchen»
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { AusfallBand, dienstFehler } from './AusfallBand';
import { useAtlasChatStore } from './AtlasChatFenster';
import { ausfallText } from '@pruefung/baurecht';

test('AusfallBand: gelb, Text und Knopf «Erneut versuchen»', () => {
  const text = ausfallText([{ name: 'Baulinien', dienst: 'maps.zh.ch', status: 'zeitueberschreitung', zeit: '2026-12-17T13:00:00Z', versuche: 2 }]);
  assert.equal(text, 'Geodaten teilweise nicht geladen: Baulinien (maps.zh.ch) – Zeitüberschreitung. Betroffene Prüfungen sind als nicht prüfbar markiert.');
  const html = renderToStaticMarkup(<AusfallBand text={text} testid="kern-ausfall" erneut={() => {}} />);
  assert.match(html, /role="alert"/);
  assert.match(html, /bg-amber-50/);
  assert.match(html, /Baulinien \(maps\.zh\.ch\) – Zeitüberschreitung/);
  assert.match(html, /data-testid="kern-ausfall-erneut"[^>]*>Erneut versuchen|>Erneut versuchen</);
});

test('dienstFehler: Dienst- und Atlasfehler ja, Modellfehler nein', () => {
  for (const t of ['Zonenplan (maps.zh.ch) nicht erreichbar, einmal wiederholt: maps.zh.ch: Zeitüberschreitung (15 s)',
    'Parzelle (geo.admin.ch) nicht erreichbar, einmal wiederholt: geo.admin.ch nicht erreichbar: fetch failed',
    'Variante B: Atlas hat nicht rechtzeitig geantwortet. In einer Minute nochmals versuchen.',
    'Variante B: Atlas hat mit einem Fehler geantwortet (HTTP 502).', 'Prüfensignal timed out']) assert.ok(dienstFehler(t), t);
  for (const t of ['Kein Modell geladen: zuerst ein IFC-Modell öffnen, dann prüfen.', 'Modell ohne brauchbare Georeferenz: x']) assert.ok(!dienstFehler(t), t);
});

test('Atlas-Fenster: Fehler merkt die Frage; «Erneut versuchen» setzt den Verlauf zurück und sendet dieselbe Frage', async () => {
  const st = useAtlasChatStore;
  const alt = globalThis.fetch;
  globalThis.fetch = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
  try {
    st.setState({ verlauf: [], frage: '', parzelle: '', laeuft: false, fehler: null, wiederholen: null });
    await st.getState().senden('Wie hoch darf ich bauen?');
    const s1 = st.getState();
    assert.ok(s1.fehler, 'Fehler gesetzt');
    assert.deepEqual(s1.wiederholen, { text: 'Wie hoch darf ich bauen?', verlauf: [] });
    const gesendet: string[] = [];
    const senden = s1.senden;
    st.setState({ senden: async (t?: string) => { gesendet.push(t ?? ''); } });
    await st.getState().erneut();
    assert.deepEqual(gesendet, ['Wie hoch darf ich bauen?']);
    assert.deepEqual(st.getState().verlauf, []);
    assert.equal(st.getState().fehler, null);
    st.setState({ senden });
  } finally { globalThis.fetch = alt; }
});

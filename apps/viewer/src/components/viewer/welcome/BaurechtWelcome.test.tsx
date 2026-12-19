/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { BaurechtErklaerung, BaurechtNeuHier } from './BaurechtWelcome';

test('ST.1: Erklärung nennt Geltung, KI-Prüfung mit Atlas, Verifizieren, Datenschutz und Herkunft', () => {
  const html = renderToStaticMarkup(<BaurechtErklaerung />);
  assert.match(html, /aktuell nur im Kanton Zürich und nur für <a[^>]*href="https:\/\/maps\.zh\.ch\/\?topic=AreIVHBZH"[^>]*>Gemeinden, deren BZO nach der IVHB harmonisiert ist<\/a>/);
  assert.match(html, /KI-generierte Prüfung: Die Werte sind ein Vorschlag, kein Urteil/);
  assert.match(html, /Zonen-Validator \(Register <button[^>]*>Baurecht validieren<\/button>\) und kann verifizierte Zonen/);
  assert.doesNotMatch(html, /href="\/zone"/);
  assert.match(html, /Baurechts-Chatbot von Squaretech/);
  assert.match(html, /Die IFC-Datei und die 3D-Geometrie bleiben in Ihrem Browser/);
  assert.match(html, /href="https:\/\/www\.fhnw\.ch\/de\/architektur-bau-geomatik\/studium\/angebot\/studiengaenge\/master-in-virtual-design-and-construction-vdc"/);
  assert.match(html, /Neu hier\? <button[^>]*>Rundgang starten<\/button>/);
  assert.match(html, /Mit KI verwenden/);
  assert.match(html, /<a[^>]*href="\/mcp\/"[^>]*>Anleitung MCP \/ CLI<\/a>/);
  assert.doesNotMatch(html, /IVHB-IFC-Checker/);
  // ST.5: Herkunft ausgeschrieben, Anleitung mit Namen, Rundgang nur noch in «So gehen Sie vor», keine Linkzeile am Ende
  assert.match(html, /MSc VDC<\/a>, Fachhochschule Nordwestschweiz \(FHNW\)/);
  assert.match(html, />Anleitung MCP \/ CLI<\/a>/);
  assert.equal(html.match(/Rundgang starten/g)?.length, 1);
  assert.doesNotMatch(html, /CLI und MCP/);
  assert.match(html, /<h2 class="[^"]*\[column-span:all\][^"]*">Baurechtsvorprüfung<\/h2>/);
  assert.match(html, /Praxispartner: <a[^>]*href="https:\/\/squaretech\.ch\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Squaretech<\/a>/);
});

test('ST.5: «Neu hier?» nur mit Rundgang, ohne Link auf /zone', () => {
  const html = renderToStaticMarkup(<BaurechtNeuHier />);
  assert.match(html, /Rundgang starten/);
  assert.doesNotMatch(html, /\/zone|Baurecht validieren/);
});

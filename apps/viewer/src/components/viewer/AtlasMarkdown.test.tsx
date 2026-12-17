/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { AtlasMarkdown } from './AtlasMarkdown';

test('AtlasMarkdown: Überschrift, Tabelle, fett; rohes HTML wird nicht übernommen', () => {
  const html = renderToStaticMarkup(
    <AtlasMarkdown text={'## Gebäude\n\n**fett** (Ziff. 2.8, BG-09)\n\n| Merkmal | Anforderung |\n| --- | --- |\n| A | B |\n\n<script>alert(1)</script><img src=x onerror=alert(1)>'} />,
  );
  assert.match(html, /<h4[^>]*>Gebäude<\/h4>/);
  assert.match(html, /<th[^>]*>Merkmal<\/th>/);
  assert.match(html, /<strong[^>]*>fett<\/strong>/);
  assert.match(html, /Ziff\. 2\.8, BG-09/);
  assert.doesNotMatch(html, /<script|<img|\| ---/);
});

test('AtlasMarkdown: Links öffnen in neuem Tab, Listen als Liste', () => {
  const html = renderToStaticMarkup(<AtlasMarkdown text={'- [PBG](https://example.org/pbg)\n- zwei'} />);
  assert.match(html, /<ul[^>]*>/);
  assert.match(html, /<a[^>]*underline[^>]*target="_blank"[^>]*href="https:\/\/example\.org\/pbg"|<a[^>]*href="https:\/\/example\.org\/pbg"[^>]*>|<a[^>]*target="_blank"[^>]*>/);
  assert.match(html, /target="_blank"/);
});

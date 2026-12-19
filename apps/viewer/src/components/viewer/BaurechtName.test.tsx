/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { BaurechtName } from './BaurechtName';

test('Kopfzeile nur mit Logo (David 19.12.), Tab-Titel «IVHB - CHECK: Vorprüfung mit IFC»', () => {
  const html = renderToStaticMarkup(<BaurechtName />);
  assert.match(html, /<img[^>]*alt="IVHB - CHECK"/);
  assert.match(html, /<img[^>]*src="\/ivhb-check-logo\.svg"/);
  assert.doesNotMatch(html, />IVHB - CHECK: Vorprüfung mit IFC</);
  assert.match(html, /basiert auf/);
  const index = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
  assert.match(index, /<title>IVHB - CHECK: Vorprüfung mit IFC<\/title>/);
});

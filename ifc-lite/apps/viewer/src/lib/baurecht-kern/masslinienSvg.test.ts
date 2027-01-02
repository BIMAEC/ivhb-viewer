/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MasslinienSvg, type Bildlinie } from './masslinienSvg';
import { schildBreite, schildRahmen, SCHILD_HOEHE } from './masslinienBild';

const linie = (key: string, x: number, text: string, mehr: Partial<Bildlinie> = {}): Bildlinie => ({
  key, x1: x, y1: 0, x2: x + 100, y2: 0, text, farbe: 'red', textFarbe: 'white', sx: x + 50, sy: 0, lx: x + 50, ly: 0, ...mehr,
});
const bild = (b: Bildlinie[]) => renderToStaticMarkup(createElement(MasslinienSvg, { bild: b }));

describe('DAR.5 Masslinien3D: Zeichnen (masslinienSvg)', () => {
  it('draws all lines and areas first, then all labels: no label lies under a later area', () => {
    const html = bild([
      linie('a', 0, 'Grundfläche 16,3 m², Volumen 126,9 m³', { nurText: true, pfad: 'M0 0L10 0L10 10Z' }),
      linie('b', 20, 'Grundfläche 27,8 m², Volumen 252,3 m³', { nurText: true, pfad: 'M5 5L15 5L15 15Z' }),
      linie('c', 40, '8,68 m (Soll 8,50 m)'),
    ]);
    const erstesSchild = html.indexOf('<rect');
    const letzteFlaeche = html.lastIndexOf('<path');
    assert.ok(erstesSchild > 0 && letzteFlaeche > 0);
    assert.ok(letzteFlaeche < erstesSchild, 'eine Fläche nach einem Schild');
    // three labels, two areas, one measuring line with two ticks
    assert.equal(html.match(/<rect/g)?.length, 3);
    assert.equal(html.match(/<path/g)?.length, 2);
    assert.equal(html.match(/<line/g)?.length, 3);
  });

  it('draws each label as wide as the frame of its place reckons it (schildBreite), and high SCHILD_HOEHE', () => {
    const text = 'Überschreitung 0, Abstand 31,97 m';
    const html = bild([linie('w', 0, text)]);
    const breite = Number(/<rect[^>]* width="([\d.]+)"/.exec(html)?.[1]);
    const hoehe = Number(/<rect[^>]* height="([\d.]+)"/.exec(html)?.[1]);
    assert.equal(breite, schildBreite(text));
    assert.equal(hoehe, SCHILD_HOEHE);
    // the frame of Masslinien3D keeps half that width from the edges: a label placed in it stays whole in a canvas of 1000 × 600
    const r = schildRahmen(text, 1000, 600);
    assert.equal(r.x0, breite / 2);
    assert.equal(1000 - r.x1, breite / 2);
    assert.deepEqual([r.y0, 600 - r.y1], [SCHILD_HOEHE / 2, SCHILD_HOEHE / 2]);
  });

  it('a label without text: no box, and no space in the frame', () => {
    const html = bild([linie('o', 0, '')]);
    assert.equal(html.includes('<rect'), false);
    assert.deepEqual(schildRahmen('', 1000, 600), { x0: 0, y0: SCHILD_HOEHE / 2, x1: 1000, y1: 600 - SCHILD_HOEHE / 2 });
  });

  it('a moved label keeps its thin line to its place; a hidden line is drawn faint', () => {
    const html = bild([linie('v', 0, 'Seite 1: 8,68 m (Soll 13,50 m)', { ly: 24, ganzVerdeckt: true, teile: [{ x1: 0, y1: 0, x2: 100, y2: 0, sichtbar: false }] })]);
    assert.match(html, /stroke-width="1"/);
    assert.match(html, /stroke-dasharray="4 4"/);
    assert.match(html, /<rect opacity="0.55"/);
  });

  it('an item with a click: line and label take the pointer, one without lets it through', () => {
    const html = bild([linie('a', 0, '5,00 m', { klick: () => {} })]);
    assert.match(html, /data-testid="messlinie-klick"[^>]*pointer-events:stroke/);
    assert.match(html, /pointer-events:auto/);
    assert.doesNotMatch(bild([linie('a', 0, '5,00 m')]), /pointer-events:(auto|stroke)/);
  });
});

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAlsSvg, planAusschnitt, type GrenzabstandPlanDaten } from './grenzabstandPlanSvg.js';

const plan: GrenzabstandPlanDaten = {
  gebaeude: [[2700010, 1250010], [2700020, 1250010], [2700020, 1250020], [2700010, 1250020]],
  eigene: [[2700000, 1250000], [2700030, 1250000], [2700030, 1250030], [2700000, 1250030]],
  nachbarn: [{ id: 'n1', label: 'Parzelle <1> & Co', ring: [[2700030, 1250000], [2700036, 1250000], [2700036, 1250030], [2700030, 1250030]] }],
  linien: [
    { neighborId: 'n1', von: [2700020, 1250015], nach: [2700030, 1250015], laenge: 10, soll: 5, ok: true, haupt: true },
    { neighborId: 'n2', von: [2700010, 1250015], nach: [2700000, 1250015], laenge: 3.33, soll: 5, ok: false, haupt: false },
  ],
  baulinien: [{ punkte: [[2700005, 1250005], [2700025, 1250005]], verletzt: true, abstand: 1 }],
};

test('stand-alone drawing: fixed colours, no theme classes, no variables', () => {
  const svg = planAlsSvg(plan, { darstellung: 'fest', clipId: 'plan-A-G1' });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.endsWith('</svg>'));
  assert.ok(!/class=/.test(svg), 'no Tailwind classes');
  assert.ok(!/var\(--/.test(svg), 'no CSS variables');
  assert.ok(svg.includes('stroke="#22c55e"') && svg.includes('stroke="#ef4444"'), 'green line where kept, red where not');
  assert.ok(svg.includes('Hauptwohnseite 10.00 m (≥ 5.00)'));
  assert.ok(svg.includes('3.33 m ✗ (&lt; 5.00)'));
  assert.ok(svg.includes('id="plan-A-G1"') && svg.includes('url(#plan-A-G1)'));
});

test('app drawing keeps the theme classes of the viewer', () => {
  const svg = planAlsSvg(plan, { darstellung: 'app', clipId: 'x' });
  for (const k of ['fill-muted', 'stroke-muted-foreground', 'stroke-foreground', 'w-full']) assert.ok(svg.includes(k), k);
  assert.ok(svg.includes('var(--background'));
});

test('labels are escaped; the markup stays well-formed', () => {
  const svg = planAlsSvg(plan, { darstellung: 'fest' });
  assert.ok(svg.includes('Parzelle &lt;1&gt; &amp; Co'));
  assert.ok(!svg.includes('<1>'));
  const opens = (svg.match(/<[a-zA-Z]/g) ?? []).length;
  const closes = (svg.match(/<\/[a-zA-Z]+>/g) ?? []).length + (svg.match(/\/>/g) ?? []).length;
  assert.equal(opens, closes, 'every element is closed');
});

test('no footprint, no drawing; same input, same drawing; the clip id can differ', () => {
  assert.equal(planAlsSvg({ ...plan, gebaeude: [[0, 0], [1, 1]] }), '');
  assert.equal(planAlsSvg(plan, { darstellung: 'fest', clipId: 'a' }), planAlsSvg(plan, { darstellung: 'fest', clipId: 'a' }));
  assert.notEqual(planAlsSvg(plan, { clipId: 'a' }), planAlsSvg(plan, { clipId: 'b' }));
});

test('the map spans the parcel with a margin', () => {
  const a = planAusschnitt(plan);
  assert.ok(a.minE < 2700000 && a.maxE > 2700030 && a.minN < 1250000 && a.maxN > 1250030);
});

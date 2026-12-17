/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { umgebung3dSetzen, useUmgebung3d } from '../baurecht-kern/overlay3d.js';
import { pruefmodusAufraeumen, pruefmodusStart, sichtbarerTab, tasteGesperrt } from './pruefmodus.js';

describe('Prüfmodus (VW.P)', () => {
  it('is off by default, so existing behaviour is unchanged', () => {
    assert.strictEqual(pruefmodusStart(''), true);
  });
  it('is on unless ?pruefmodus=0, nothing remembered between starts (ZB.5, UI.1)', () => {
    assert.strictEqual(pruefmodusStart('?pruefmodus=1'), true);
    assert.strictEqual(pruefmodusStart('?pruefmodus=0'), false);
    assert.strictEqual(pruefmodusStart('?model=x.ifc'), true);
  });
  it('does not touch localStorage (ZB.5)', () => {
    const quelle = readFileSync(new URL('./pruefmodus.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(quelle, /localStorage\./);
  });
  it('falls back to Home for a hidden tab, keeps allowed tabs', () => {
    assert.strictEqual(sichtbarerTab('author', true), 'home');
    assert.strictEqual(sichtbarerTab('file', true), 'file');
    assert.strictEqual(sichtbarerTab('analyze', true), 'home');
    assert.strictEqual(sichtbarerTab('author', false), 'author');
  });
});

describe('Prüfmodus räumt die Ansicht auf (ZB.2)', () => {
  it('clears colours and ghosting; the surroundings stay (UMG.6)', () => {
    const aufrufe: string[] = [];
    umgebung3dSetzen({ eigene: new Float32Array(6) });
    pruefmodusAufraeumen({
      setPendingColorUpdates: (m) => aufrufe.push(`farben ${m.size}`),
      setGhostExceptEntities: (ids) => aufrufe.push(`ghost ${ids}`),
    });
    assert.deepEqual(aufrufe, ['farben 0', 'ghost null']);
    assert.deepEqual(useUmgebung3d.getState().eigene, new Float32Array(6));
  });

  it('works before the viewport has registered its callbacks', () => {
    assert.doesNotThrow(() => pruefmodusAufraeumen({ setPendingColorUpdates: () => {}, setGhostExceptEntities: () => {} }));
  });
});

describe('Prüfmodus sperrt die Viewer-Messung und das Bearbeiten (ZB.5)', () => {
  it('blocks the keys that edit the model, keeps navigation and hiding', () => {
    for (const [k, c] of [['z', true], ['y', true], ['d', true], ['k', true], ['m', false], ['e', false], ['k', false], ['r', false]] as const) assert.strictEqual(tasteGesperrt(k, c), true, k);
    for (const [k, c] of [['delete', false], ['backspace', false], [' ', false], ['v', false], ['x', false], ['a', false], ['escape', false], ['c', true]] as const) assert.strictEqual(tasteGesperrt(k, c), false, k);
  });

  it('turns edit mode off and an editing tool back to select', () => {
    const aufrufe: string[] = [];
    const basis = { setPendingColorUpdates: () => {}, setGhostExceptEntities: () => {} };
    pruefmodusAufraeumen({ ...basis, setEditEnabled: (a) => aufrufe.push(`edit ${a}`), activeTool: 'split', setActiveTool: ((t: string) => aufrufe.push(`tool ${t}`)) as never });
    pruefmodusAufraeumen({ ...basis, activeTool: 'measure', setActiveTool: ((t: string) => aufrufe.push(`tool ${t}`)) as never });
    assert.deepEqual(aufrufe, ['edit false', 'tool select']);
  });
});

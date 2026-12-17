/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { indexTerrain } from '@/lib/geo/drape-lines';
import { gelaendeY, kernGelaende, kernGelaendeAbonnieren, kernGelaendeSetzen } from './kernGelaende';

/** A slope over 0..10 × 0..10 (plan x, z of the viewer): height = 400 + 0.1·x. drape-lines: x, plan, height. */
const hang = indexTerrain(Float64Array.from([0, 0, 400, 10, 0, 401, 10, 10, 401, 0, 0, 400, 10, 10, 401, 0, 10, 400]));
/** The model's terrain: a flat plate at 400.5 over 0..5 × 0..10 */
const platte = indexTerrain(Float64Array.from([0, 0, 400.5, 5, 0, 400.5, 5, 10, 400.5, 0, 0, 400.5, 5, 10, 400.5, 0, 10, 400.5]));

describe('DAR.2 kernGelaende: lines of the kern without a height on the terrain', () => {
  it('gives the height of the TIN at the point, lifted 5 cm', () => {
    assert.ok(Math.abs(gelaendeY({ tin: hang }, 8, 3)! - 400.85) < 1e-9);
    assert.ok(Math.abs(gelaendeY({ tin: hang }, 2, 7, 0)! - 400.2) < 1e-9);
  });
  it('is undefined outside the TIN and without terrain (the caller keeps ±0.00)', () => {
    assert.equal(gelaendeY({ tin: hang }, 12, 3), undefined);
    assert.equal(gelaendeY(undefined, 2, 3), undefined);
  });
  it('lies on the model terrain where it is higher, never below the TIN', () => {
    assert.ok(Math.abs(gelaendeY({ tin: hang, modell: platte }, 2, 3, 0)! - 400.5) < 1e-9);   // TIN 400.2 below the plate
    assert.ok(Math.abs(gelaendeY({ tin: hang, modell: platte }, 8, 3, 0)! - 400.8) < 1e-9);   // beyond the plate: the TIN
  });
  it('is set and cleared by the display of the surroundings', () => {
    kernGelaendeSetzen({ tin: hang });
    assert.equal(kernGelaende()?.tin, hang);
    kernGelaendeSetzen(undefined);
    assert.equal(kernGelaende(), undefined);
  });
  it('DAR.2b: one terrain per model; one set without a model stands for the others', () => {
    kernGelaendeSetzen({ tin: hang }, 'a');
    assert.equal(kernGelaende('c')?.tin, hang);   // the only one: the checked model need not be the first in the scene
    kernGelaendeSetzen({ tin: platte }, 'b');
    assert.equal(kernGelaende('a')?.tin, hang);
    assert.equal(kernGelaende('b')?.tin, platte);
    assert.equal(kernGelaende('c'), undefined);   // two: none is taken for another model
    kernGelaendeSetzen({ tin: hang });
    assert.equal(kernGelaende('c')?.tin, hang);
    kernGelaendeSetzen(undefined, 'b');
    assert.equal(kernGelaende('b')?.tin, hang);   // b removed: the one without a model
    kernGelaendeSetzen(undefined);
    assert.equal(kernGelaende('a'), undefined);
  });
  it('DAR.2b: announces every change with its model, until unsubscribed', () => {
    const gehoert: Array<string | undefined> = [];
    const ab = kernGelaendeAbonnieren((m) => gehoert.push(m));
    kernGelaendeSetzen({ tin: hang }, 'a');
    kernGelaendeSetzen(undefined);
    ab();
    kernGelaendeSetzen({ tin: hang }, 'a');
    assert.deepEqual(gehoert, ['a', undefined]);
    kernGelaendeSetzen(undefined);
  });
});

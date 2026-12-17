/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// EFH_M4_split.ifc (tools/ifc-split): the viewer lists two IfcBuildings; Garage 1 is under its own, the house keeps the rest.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { IfcParser } from '@ifc-lite/parser';
import { listBuildings } from './baurechtBuildings.js';

const SPLIT = fileURLToPath(new URL('../../../../../../experiments/testmodelle/it2-split/EFH_M4_split.ifc', import.meta.url));
const ORIGINAL = fileURLToPath(new URL('../../../../../../../Beispielmodelle/Testmodelle_IT2/EFH_M4.ifc', import.meta.url));

async function gebaeude(pfad: string) {
  const bytes = readFileSync(pfad);
  const store = await new IfcParser().parseColumnar(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  assert.ok(store.spatialHierarchy, 'spatialHierarchy');
  return { store, liste: listBuildings(store.spatialHierarchy.project as never) };
}

test('EFH M4 split: two buildings, Garage 1 with its own storey and 5 elements, house keeps the rest', { skip: !existsSync(SPLIT) || !existsSync(ORIGINAL) }, async () => {
  const alt = await gebaeude(ORIGINAL);
  const neu = await gebaeude(SPLIT);
  console.log('original:', alt.liste.map((b) => `${b.name} (${b.storeyIds.size} storeys, ${b.elementIds.size} ids)`).join(' | '));
  console.log('split:   ', neu.liste.map((b) => `${b.name} (${b.storeyIds.size} storeys, ${b.elementIds.size} ids)`).join(' | '));
  assert.equal(alt.liste.length, 1);
  assert.equal(neu.liste.length, 2);
  const garage = neu.liste.find((b) => /Garage 1/.test(b.name));
  const haus = neu.liste.find((b) => !/Garage 1/.test(b.name));
  assert.ok(garage && haus);
  assert.equal(garage.storeyIds.size, 1);
  assert.equal(haus.storeyIds.size, alt.liste[0].storeyIds.size);
  // building + storey + 5 elements; the house lost exactly the 5 elements
  assert.equal(garage.elementIds.size, 7);
  assert.equal(haus.elementIds.size, alt.liste[0].elementIds.size - 5);
  for (const id of [29066, 29104, 29124, 29155, 29314]) {
    assert.ok(garage.elementIds.has(id) && !haus.elementIds.has(id), `#${id}`);
  }
});

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IfcTypeEnum } from '@ifc-lite/data';
import { gebaeudeAufZielparzelle, listBuildings, type SpatialNodeLike } from './baurechtBuildings.js';

const node = (expressId: number, type: number, children: SpatialNodeLike[] = [], elements: number[] = [], name?: string): SpatialNodeLike => ({
  expressId,
  type,
  name,
  children,
  elements,
});

// Project > Site > [Building A > Storey > Space; Building B > Storey]
const TREE = node(1, IfcTypeEnum.IfcProject, [
  node(2, IfcTypeEnum.IfcSite, [
    node(10, IfcTypeEnum.IfcBuilding, [node(11, IfcTypeEnum.IfcBuildingStorey, [node(12, IfcTypeEnum.IfcSpace, [], [], 'Raum')], [100, 101])], [], 'Haus A'),
    node(20, IfcTypeEnum.IfcBuilding, [node(21, IfcTypeEnum.IfcBuildingStorey, [], [200])], [], 'Haus B'),
  ]),
]);

test('every IfcBuilding is listed with its storeys and everything that belongs to it', () => {
  const [a, b] = listBuildings(TREE);
  assert.equal(a.name, 'Haus A');
  assert.deepEqual([...a.storeyIds], [11]);
  assert.deepEqual([...a.elementIds].sort((x, y) => x - y), [10, 11, 12, 100, 101]);
  assert.deepEqual([...b.storeyIds], [21]);
  assert.ok(b.elementIds.has(200) && !b.elementIds.has(100));
});

test('a model without a building lists none', () => {
  assert.deepEqual(listBuildings(node(1, IfcTypeEnum.IfcProject, [node(2, IfcTypeEnum.IfcSite)])), []);
});

test('the buildings on the target parcel are the ones checked; without any assignment all of them', () => {
  const [a, b] = listBuildings(TREE);
  assert.deepEqual(gebaeudeAufZielparzelle([{ building: a, parzelle: 'ziel' }, { building: b, parzelle: { nachbar: 'n1' } }]), [a]);
  assert.deepEqual(gebaeudeAufZielparzelle([{ building: a, parzelle: 'unbekannt' }, { building: b, parzelle: { nachbar: 'n1' } }]), [a, b]);
});

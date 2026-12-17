/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Extension point of "Site context": a registered layer shows as a checkbox
 * with its status line, and the same Load click hands it the anchor, centre,
 * radius and the built-in categories. With only extension layers checked the
 * built-in run is not started.
 */

import '@/test/setup-dom.js';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { act } from 'react';
import type { CoordinateInfo } from '@ifc-lite/geometry';
import type { MapConversion } from '@ifc-lite/parser';
import { useViewerStore, type FederatedModel } from '@/store';
import { fixtureModel } from '@/test/store-fixture';
import { render, cleanup, waitFor, click } from '@/test/render';
import { spatialReferenceFromIfc } from '@/lib/geo/ifc-spatial-reference';
import { registerSiteContextExtension, setSiteContextExtensionStatus, siteContextExtensions, type SiteContextExtensionRequest } from '@/lib/site-context/site-context-extensions';
import { SiteContextSection } from './SiteContextSection';

const FRAME: CoordinateInfo = {
  originShift: { x: 0, y: 0, z: 0 },
  originalBounds: { min: { x: -5, y: 0, z: -5 }, max: { x: 5, y: 10, z: 5 } },
  shiftedBounds: { min: { x: -5, y: 0, z: -5 }, max: { x: 5, y: 10, z: 5 } },
  hasLargeCoordinates: false,
};
function swissModel(id: string): FederatedModel {
  const mapConversion: MapConversion = { id: 1, sourceCRS: 2, targetCRS: 3, eastings: 2_600_000, northings: 1_200_000, orthogonalHeight: 500 };
  const spatialReference = spatialReferenceFromIfc({ mapConversion, projectedCRS: { id: 3, name: 'EPSG:2056', mapUnitScale: 1, verticalDatum: 'LN02' }, lengthUnitScale: 1, coordinateInfo: FRAME });
  return { ...fixtureModel(id), ifcDataStore: undefined, loadedAt: 1, spatialReference, geometryResult: { meshes: [], coordinateInfo: FRAME } } as unknown as FederatedModel;
}

const requests: SiteContextExtensionRequest[] = [];
registerSiteContextExtension({ id: 'test-layer', label: 'Test layer', defaultOn: true, load: async (r) => { requests.push(r); } });
registerSiteContextExtension({ id: 'test-layer', label: 'Duplicate', load: async () => { throw new Error('never'); } });

const initial = useViewerStore.getState();
afterEach(() => { cleanup(); useViewerStore.setState(initial, true); requests.length = 0; setSiteContextExtensionStatus('test-layer', undefined); });

function mount(loadContext?: () => Promise<never>) {
  useViewerStore.setState({ models: new Map([['selected', swissModel('selected')]]), activeModelId: 'selected', anchorModelIdOverride: null });
  const host = render(<SiteContextSection modelId="selected" {...(loadContext ? { loadContext } : {})} />);
  const button = () => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Load site context'));
  const row = () => host.querySelector('[data-testid="site-context-extension-test-layer"]');
  return { host, button, row };
}

test('a registered layer is listed once, checked by default, and shows its status line', async () => {
  assert.equal(siteContextExtensions().filter((e) => e.id === 'test-layer').length, 1);
  const { row, button } = mount();
  await waitFor(() => !!button() && !!row(), 'load button and extension row');
  assert.ok(row()!.textContent?.includes('Test layer'));
  assert.equal((row()!.querySelector('input[type="checkbox"]') as HTMLInputElement).checked, true);
  act(() => setSiteContextExtensionStatus('test-layer', '12 Parzellen'));
  assert.ok(row()!.textContent?.includes('12 Parzellen'));
});

test('Load hands the layer the anchor, LV95 centre, radius and the built-in categories', async () => {
  const { button } = mount(async () => new Promise<never>(() => {}));
  await waitFor(() => !!button(), 'load button');
  click(button()!);
  await waitFor(() => requests.length === 1, 'extension load');
  const [r] = requests;
  assert.equal(r.anchorModelId, 'selected');
  assert.equal(Math.round(r.centre.x), 2_600_000);
  assert.equal(Math.round(r.centre.y), 1_200_000);
  assert.ok(r.radius > 0);
  assert.deepEqual([...r.categories].sort(), ['buildings', 'parcel', 'terrain']);
});

test('with only the extension checked, Load stays available and the built-in run is not started', async () => {
  let builtIn = 0;
  const { host, button } = mount(async () => { builtIn++; return new Promise<never>(() => {}); });
  await waitFor(() => !!button(), 'load button');
  for (const label of ['Terrain', 'Parcel', 'Buildings']) {
    const box = [...host.querySelectorAll('label')].find((l) => l.textContent?.trim().startsWith(label))?.querySelector('input');
    assert.ok(box, `checkbox ${label}`);
    click(box!);
  }
  await waitFor(() => button()!.disabled === false, 'load enabled by the extension alone');
  click(button()!);
  await waitFor(() => requests.length === 1, 'extension load');
  assert.deepEqual(requests[0].categories, []);
  assert.equal(builtIn, 0);
});

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * GXR.1 Schalter «Gelände durchsichtig» (Standard aus): das Gelände der Umgebung (UMG.3) bekommt Alpha, das des Modells (IfcSite) wird
 * ausgeblendet; an, aus, an mit «… im 3D», aus: die Ansicht blendet es nicht wieder ein, beim Ausschalten gilt genau der Zustand davor.
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MeshData } from '@ifc-lite/geometry';
import { useViewerStore } from '@/store';
import { gelaendeInLv95 } from './luftbild';
import { durchsichtig } from './overlay3d';
import { sitesQuelle } from './gelaendeIfcAusblenden';

const SITE = 7, SITE2 = 8;
const echt = sitesQuelle.holen;
const st = useViewerStore.getState;
const versteckt = () => [...st().hiddenEntities].sort();

beforeEach(() => {
  useViewerStore.setState({ groundXrayEnabled: false });
  st().showAll();
  st().setGroundOpacity(35);
  sitesQuelle.holen = () => [SITE, SITE2];
});
afterEach(() => { useViewerStore.setState({ groundXrayEnabled: false }); st().showAll(); sitesQuelle.holen = echt; });

describe('GXR.1 Gelände durchsichtig', () => {
  it('UMG.3: bei «an» nur die Geländenetze mit Alpha, Gebäude und Linien deckend', () => {
    const netz = (gelaende: boolean): MeshData => {
      const m: MeshData = { expressId: 1, positions: new Float32Array(9), normals: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), color: [0.5, 0.4, 0.3, 1] };
      if (gelaende) gelaendeInLv95(m, new Float64Array(6));
      return m;
    };
    const g = netz(true), l = netz(false);
    assert.deepEqual(durchsichtig([g, l], [true, false]), [g, l]);
    st().setGroundXrayEnabled(true);
    const [g2, l2] = durchsichtig([g, l], [true, false]);
    assert.deepEqual(g2.color, [0.5, 0.4, 0.3, 0.35]);
    assert.equal(l2, l);
  });

  it('IfcSite: an, aus, an mit «… im 3D», aus; vorher Ausgeblendetes bleibt aus', () => {
    st().hideEntities([SITE2, 99]);   // vom Nutzer schon ausgeblendet
    st().setGroundXrayEnabled(true);
    assert.deepEqual(versteckt(), [7, 8, 99]);
    st().setGroundXrayEnabled(false);
    assert.deepEqual(versteckt(), [8, 99], 'genau der Zustand davor');
    st().setGroundXrayEnabled(true);
    st().showAll();   // eine Ansicht blendet alles ein
    assert.deepEqual(versteckt(), [7, 8]);
    st().setGroundXrayEnabled(false);
    assert.deepEqual(versteckt(), [], 'nach der Ansicht: deren Zustand (alles sichtbar)');
  });
});

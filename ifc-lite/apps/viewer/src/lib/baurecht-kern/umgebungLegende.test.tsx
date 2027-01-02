/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UMG.10: Schalter «IFC-Annotationen» in der Umgebungsleiste: aus, an, und weg mit der Umgebung. */

import '@/test/setup-dom.js';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { act } from 'react';
import { cleanup, click, render } from '@/test/render';
import { useViewerStore } from '@/store';
import { UmgebungLegende, useUmgebungLegende } from './umgebungLegende';
import { umgebung3dLeeren, umgebung3dSetzen, umgebungSchalten, useUmgebung3d } from './overlay3d';
import { annotationenVerborgen, annotationenZahlSetzen, useAnnotationenUmgebung } from './annotationenAus';

afterEach(() => {
  cleanup();
  act(() => { umgebung3dLeeren(); useUmgebungLegende.getState().setze([]); useAnnotationenUmgebung.setState({ aus: true, zahl: 0 }); });
});

const knopf = (c: HTMLElement) => c.querySelector<HTMLButtonElement>('[data-testid=umgebung-annotationen]');
const verborgen = () => annotationenVerborgen(useUmgebung3d.getState().eigene !== null, useAnnotationenUmgebung.getState());

test('Schalter «IFC-Annotationen»: aus, an, aus; mit der Umgebung weg und die Zahl auf 0', () => {
  const gespeichert = useViewerStore.getState().typeVisibility.ifcAnnotations;
  act(() => {
    umgebung3dSetzen({ eigene: new Float32Array(6) });
    useUmgebungLegende.getState().setze([{ text: 'Verkehrsbaulinie' }]);
    annotationenZahlSetzen(1);
  });
  const c = render(<UmgebungLegende />);
  const k = knopf(c);
  assert.ok(k, 'Schalter da, weil das Modell eine Annotation hat');
  assert.equal(k.getAttribute('aria-pressed'), 'false', 'Standard: ausgeblendet');
  assert.equal(verborgen(), true);

  click(k);
  assert.equal(knopf(c)!.getAttribute('aria-pressed'), 'true');
  assert.equal(useAnnotationenUmgebung.getState().aus, false);
  assert.equal(verborgen(), false, 'an: die Annotationen sind zu sehen');

  click(knopf(c)!);
  assert.equal(useAnnotationenUmgebung.getState().aus, true);
  assert.equal(verborgen(), true);

  // Umgebung entfernt (neuer Lauf, Modell entfernt): Schalter weg, Zahl 0, nichts mehr ausgeblendet
  act(() => umgebung3dLeeren());
  assert.equal(knopf(c), null);
  assert.equal(useAnnotationenUmgebung.getState().zahl, 0);
  assert.equal(verborgen(), false);
  assert.equal(useViewerStore.getState().typeVisibility.ifcAnnotations, gespeichert, 'gespeicherte Einstellung unverändert');
});

test('ohne Annotationen im Modell kein Schalter', () => {
  act(() => {
    umgebung3dSetzen({ eigene: new Float32Array(6) });
    useUmgebungLegende.getState().setze([{ text: 'Verkehrsbaulinie' }]);
  });
  const c = render(<UmgebungLegende />);
  assert.ok(c.querySelector('[data-testid=umgebung-legende]'), 'Leiste da');
  assert.equal(knopf(c), null);
});

test('Schalter «Umgebung»: aus nimmt Gelände, Linien und Gebäude aus dem Bild, an zeichnet sie wieder; die Daten bleiben', () => {
  const alt = useViewerStore.getState().cameraCallbacks;
  let gezeichnet = -1;
  act(() => useViewerStore.setState({ cameraCallbacks: { ...alt, setAuthoringOverlayMeshes: (_k, m) => { gezeichnet = m.length; }, clearAuthoringOverlayMeshes: () => { gezeichnet = 0; } } }));
  try {
    act(() => {
      umgebung3dSetzen({ eigene: new Float32Array([0, 0, 0, 1, 0, 0]), nachbarn: new Float32Array([0, 0, 1, 1, 0, 1]) });
      useUmgebungLegende.getState().setze([{ text: 'Verkehrsbaulinie' }]);
    });
    assert.equal(gezeichnet, 2);
    const c = render(<UmgebungLegende />);
    const k = () => c.querySelector<HTMLButtonElement>('[data-testid=umgebung-schalter]')!;
    assert.equal(k().getAttribute('aria-pressed'), 'true');
    click(k());
    assert.equal(gezeichnet, 0);
    assert.equal(k().getAttribute('aria-pressed'), 'false', 'der Schalter bleibt, zum Wiedereinblenden');
    assert.ok(useUmgebung3d.getState().eigene, 'die Daten bleiben');
    click(k());
    assert.equal(gezeichnet, 2);
  } finally {
    act(() => { umgebungSchalten(true); useViewerStore.setState({ cameraCallbacks: alt }); });
  }
});

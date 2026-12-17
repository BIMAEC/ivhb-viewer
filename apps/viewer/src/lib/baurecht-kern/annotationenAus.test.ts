/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UMG.9 (A4): IfcAnnotation nur in der Anzeige aus, solange die Umgebung gezeichnet ist. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useViewerStore } from '@/store';
import { annotationenSchalten, annotationenVerborgen, annotationenZahlSetzen, useAnnotationenUmgebung } from './annotationenAus';

describe('IFC-Annotationen bei gezeichneter Umgebung (UMG.9)', () => {
  it('aus nur mit Umgebung, mit Annotationen im Modell und solange der Schalter es will', () => {
    assert.equal(annotationenVerborgen(true, { aus: true, zahl: 1 }), true);
    assert.equal(annotationenVerborgen(false, { aus: true, zahl: 1 }), false, 'ohne Umgebung wie eingestellt');
    assert.equal(annotationenVerborgen(true, { aus: true, zahl: 0 }), false, 'Modell ohne Annotationen');
    assert.equal(annotationenVerborgen(true, { aus: false, zahl: 1 }), false, 'Schalter an');
  });

  it('der Schalter ändert die gespeicherte Einstellung nicht', () => {
    const vorher = useViewerStore.getState().typeVisibility.ifcAnnotations;
    annotationenZahlSetzen(3);
    annotationenSchalten(false);
    assert.deepEqual(useAnnotationenUmgebung.getState(), { aus: false, zahl: 3 });
    annotationenSchalten(true);
    assert.equal(useViewerStore.getState().typeVisibility.ifcAnnotations, vorher);
    annotationenZahlSetzen(0);
  });
});

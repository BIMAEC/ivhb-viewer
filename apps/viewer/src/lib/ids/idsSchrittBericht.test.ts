/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** pruefung IDS.2: Auswertung des Schritts «Modell prüfen (IDS)» (reine IDS-Auswertung, Weg c). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { IDSValidationReport } from '@ifc-lite/ids';
import { elementName, fehlendeAngaben, zahlen, zeile } from './idsSchrittBericht';

const req = (label: string, status: 'pass' | 'fail', grund?: string, optionality: 'required' | 'optional' = 'required') => ({
  requirement: { id: label, label, optionality }, status, facetType: 'classification', checkedDescription: `prüft ${label}`,
  ...(grund ? { failureReason: grund } : {}),
});

const bericht = {
  modelInfo: [{ modelId: 'm' }], timestamp: new Date(0),
  summary: { totalSpecifications: 3, passedSpecifications: 1, failedSpecifications: 2, totalEntitiesChecked: 3, totalEntitiesPassed: 1, totalEntitiesFailed: 2, overallPassRate: 33 },
  specificationResults: [
    { specification: { identifier: '05', name: '05 Räume im Geschoss' }, status: 'fail', applicableCount: 2, passedCount: 1, failedCount: 1, passRate: 50,
      entityResults: [
        { expressId: 7, modelId: 'm', entityType: 'IfcSpace', entityName: 'UG02', passed: false, requirementResults: [req('Klassifikation SIA 416', 'fail', 'Klassifikation fehlt')] },
        { expressId: 8, modelId: 'm', entityType: 'IfcSpace', entityName: 'EG01', passed: true, requirementResults: [req('Klassifikation SIA 416', 'pass')] },
      ] },
    { specification: { identifier: '03', name: '03 Gebäude' }, status: 'fail', applicableCount: 0, passedCount: 0, failedCount: 0, passRate: 0,
      cardinalityResult: { passed: false, actualCount: 0, minExpected: 1, message: '0 statt mindestens 1' }, entityResults: [] },
    { specification: { identifier: '07', name: '07 Aussenwände gekennzeichnet' }, status: 'pass', applicableCount: 1, passedCount: 0, failedCount: 1, passRate: 0,
      entityResults: [{ expressId: 9, modelId: 'm', entityType: 'IFCWALL', passed: false, requirementResults: [req('IsExternal', 'fail', 'Wert fehlt'), req('Name', 'pass')] }] },
  ],
} as unknown as IDSValidationReport;

describe('IDS.2 Schritt «Modell prüfen (IDS)»', () => {
  it('eine Zeile je Element und nicht erfüllter Anforderung, dazu «Modell» bei falscher Anzahl', () => {
    const f = fehlendeAngaben(bericht);
    assert.deepEqual(f.map(zeile), [
      'Raum UG02: Klassifikation SIA 416 – Klassifikation fehlt (05 Räume im Geschoss)',
      'Modell: Anzahl der Elemente – 0 statt mindestens 1 (03 Gebäude)',
      'Wand #9: IsExternal – Wert fehlt (07 Aussenwände gekennzeichnet)',
    ]);
    assert.equal(f[0].expressId, 7);
  });
  it('Zahlen je Spezifikation aus dem Bericht', () => {
    assert.deepEqual(zahlen(bericht), { spezifikationen: 3, erfuellt: 1, nichtErfuellt: 2, nichtAnwendbar: 0, elementeGeprueft: 3, elementeNichtErfuellt: 2 });
  });
  it('unbekannte Klasse bleibt stehen', () => {
    assert.equal(elementName('IfcFooting', undefined, 3), 'IfcFooting #3');
  });
});

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung IDS.2 (David 04.12.2026): Auswertung des Schritts «Modell prüfen (IDS)», ohne Viewer-Zustand (testbar).
 * Reine IDS-Auswertung (Weg c): was die IDS als nicht erfüllt meldet, je Element, Anforderung und Begriff. Eine optionale Anforderung
 * ohne Wert gilt nach IDS 1.0 als erfüllt und erscheint hier nicht. David 04.12.: (a), IDS 05 ist required (Ontologie);
 * darum erscheint eine fehlende Flächenart je Raum jetzt hier als nicht erfüllt. Die Baurecht-Urteile berührt der Schritt nicht.
 */
import type { IDSValidationReport } from '@ifc-lite/ids';

/** Deutsche Namen der IFC-Klassen, die die IDS der Prüfung nennt; sonst bleibt die IFC-Klasse stehen. */
const KLASSE: Record<string, string> = {
  IFCSPACE: 'Raum', IFCBUILDINGSTOREY: 'Geschoss', IFCBUILDING: 'Gebäude', IFCSITE: 'Grundstück', IFCPROJECT: 'Projekt',
  IFCWALL: 'Wand', IFCWALLSTANDARDCASE: 'Wand', IFCCURTAINWALL: 'Vorhangfassade', IFCWINDOW: 'Fenster', IFCDOOR: 'Tür',
  IFCROOF: 'Dach', IFCSLAB: 'Decke', IFCBEAM: 'Träger', IFCCOLUMN: 'Stütze', IFCMAPCONVERSION: 'Kartenumrechnung',
  IFCPROJECTEDCRS: 'Koordinatensystem',
};

export interface FehlendeAngabe {
  /** «Raum UG02», «Wand #123» oder «Modell» (Anzahl der Elemente stimmt nicht) */
  element: string;
  /** Spezifikation der IDS, z. B. «05 Räume im Geschoss» */
  anforderung: string;
  /** Was verlangt ist (Begriff der Anforderung), z. B. «Klassifikation SIA 416» */
  begriff: string;
  /** Grund laut IDS-Prüfung, z. B. «Klassifikation fehlt» */
  grund: string;
  expressId?: number;
  modelId?: string;
}

export interface IdsSchrittZahlen {
  spezifikationen: number;
  erfuellt: number;
  nichtErfuellt: number;
  nichtAnwendbar: number;
  elementeGeprueft: number;
  elementeNichtErfuellt: number;
}

export function elementName(entityType: string, entityName: string | undefined, expressId: number): string {
  return `${KLASSE[entityType.toUpperCase()] ?? entityType} ${entityName || `#${expressId}`}`;
}

/** Je Element und nicht erfüllter Anforderung eine Zeile; dazu eine Zeile «Modell», wenn die Anzahl der Elemente nicht passt. */
export function fehlendeAngaben(r: IDSValidationReport): FehlendeAngabe[] {
  const aus: FehlendeAngabe[] = [];
  for (const s of r.specificationResults) {
    const anforderung = s.specification.name || s.specification.identifier || '';
    if (s.cardinalityResult && !s.cardinalityResult.passed) {
      aus.push({ element: 'Modell', anforderung, begriff: 'Anzahl der Elemente', grund: s.cardinalityResult.message });
    }
    for (const e of s.entityResults) {
      if (e.passed) continue;
      for (const q of e.requirementResults) {
        if (q.status !== 'fail') continue;
        aus.push({
          element: elementName(e.entityType, e.entityName, e.expressId), anforderung,
          begriff: q.requirement.label || q.checkedDescription, grund: q.failureReason || q.checkedDescription,
          expressId: e.expressId, modelId: e.modelId,
        });
      }
    }
  }
  return aus;
}

export function zahlen(r: IDSValidationReport): IdsSchrittZahlen {
  const s = r.specificationResults;
  return {
    spezifikationen: s.length,
    erfuellt: s.filter((x) => x.status === 'pass').length,
    nichtErfuellt: s.filter((x) => x.status === 'fail').length,
    nichtAnwendbar: s.filter((x) => x.status === 'not_applicable').length,
    elementeGeprueft: r.summary.totalEntitiesChecked,
    elementeNichtErfuellt: r.summary.totalEntitiesFailed,
  };
}

/** Eine Zeile für die Anzeige: «Raum UG02: Klassifikation SIA 416 – Klassifikation fehlt (05 Räume im Geschoss)». */
export function zeile(f: FehlendeAngabe): string {
  return `${f.element}: ${f.begriff} – ${f.grund} (${f.anforderung})`;
}

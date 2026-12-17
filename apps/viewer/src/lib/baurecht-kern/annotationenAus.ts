/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.9 (CHK.3 A4, Entscheid Orchestrator 3.12.): Die Linien der IfcAnnotation (z. B. «Modelllinien» aus Revit) liegen auf ihrer
 * Ebene im Modell, nicht auf dem Gelände; wo das Gelände abfällt, schweben sie. Solange die Umgebung gezeichnet ist, sind sie darum
 * nur in der Anzeige ausgeblendet. Schalter «IFC-Annotationen» in der Umgebungsleiste. Die gespeicherte Einstellung
 * (typeVisibility.ifcAnnotations) und der Modellinhalt bleiben, wie sie sind.
 * UMG.10: `zahl` zählt die IfcAnnotation aller geladenen Modelle (ausgeblendet werden auch alle); mit der Umgebung geht sie auf 0.
 */

import { create } from 'zustand';
import { useUmgebung3d } from './overlay3d';

/** `aus`: ausblenden, solange die Umgebung gezeichnet ist (Standard); `zahl`: IfcAnnotation in allen geladenen Modellen beim Zeichnen. */
export const useAnnotationenUmgebung = create<{ aus: boolean; zahl: number }>(() => ({ aus: true, zahl: 0 }));
export const annotationenSchalten = (aus: boolean): void => useAnnotationenUmgebung.setState({ aus });
export const annotationenZahlSetzen = (zahl: number): void => useAnnotationenUmgebung.setState({ zahl });

// UMG.10: mit der Umgebung (neuer Lauf, Modell entfernt) geht auch die Zahl
useUmgebung3d.subscribe((s, alt) => { if (alt.eigene !== null && s.eigene === null) annotationenZahlSetzen(0); });

/** Ob die Umgebung die IfcAnnotation gerade ausblendet. */
export function annotationenVerborgen(gezeichnet: boolean, s: { aus: boolean; zahl: number }): boolean {
  return gezeichnet && s.aus && s.zahl > 0;
}
export function useAnnotationenVerborgen(): boolean {
  const gezeichnet = useUmgebung3d((s) => s.eigene !== null);
  const s = useAnnotationenUmgebung();
  return annotationenVerborgen(gezeichnet, s);
}

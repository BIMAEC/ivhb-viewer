/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.H2 (Vorschlag A aus docs/vorschlaege/H1-hoehenbezug.md): Hinweis zum Höhenbezug. Das Terrain (swissALTI3D) ist LV95/LN02
 * (EPSG 2056/5728); das Modell nennt seinen Höhenbezug in IfcProjectedCRS.VerticalDatum oder gar nicht. Nur ein Hinweis, keine
 * Umrechnung (nicht umgesetzt): die Urteile bleiben gleich. LHN95 − LN02 an den 6 M0: −7.7 bis −13.3 cm.
 */
import type { Hinweis } from './za.ts';

export const HOEHENBEZUG_LEER = 'Höhenbezug angenommen LN02 (IFC nennt keinen)';
export const HOEHENBEZUG_LHN95 = 'Modell in LHN95, Terrain LN02: Höhen 8–13 cm unsicher';

/** Hinweis je Höhenbezug des Modells; undefined bei LN02 und ohne IfcProjectedCRS (dann gibt es keine Lage und kein Terrain). */
export function hoehenbezugHinweis(h: { vertikal: string; fokus: string } | undefined): Hinweis | undefined {
  if (!h) return undefined;
  const v = h.vertikal;
  if (v === '') return { fokus: h.fokus, text: HOEHENBEZUG_LEER };
  if (/5729|LHN\s*95/i.test(v)) return { fokus: h.fokus, text: HOEHENBEZUG_LHN95 };
  if (/5728|\bLN\s*0?2\b/i.test(v)) return undefined;
  return { fokus: h.fokus, text: `Höhenbezug «${v}» unbekannt, angenommen LN02 wie das Terrain` };
}

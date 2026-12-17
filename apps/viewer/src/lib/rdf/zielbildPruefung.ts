/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Regeldatei (Zielbild form) of a zone for the Prüfkern (Prüfen A). ALT.1/D42: the viewer's own Zielbild check over the
 * Ist-Graph of `buildGraphs` (`pruefeZielbild`, `azAusZielbild`) is gone with that path; the Prüfkern runs R0–R3 itself.
 */

import { geladeneZonen } from './ontologieOnline';
import { zonendateiFuer } from '@pruefung/baurecht';

/** The Regeldatei (Zielbild form) of a municipality and zone code, or undefined. */
export function zielbildZonendatei(gemeinde: string | undefined, code: string | undefined): { gemeinde: string; code: string; text: string } | undefined {
  // TS.K1 (D17): dieselbe Suche wie die CLI (zonendateiFuer im Prüfkern)
  return zonendateiFuer(Object.entries(geladeneZonen()).map(([schluessel, text]) => { const [g, c] = schluessel.split('|'); return [g, c, text] as const; }), gemeinde, code);
}

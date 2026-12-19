/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ZV.17 (David 19.12.): Hinweis im Zonen-Validator, wenn die gefundene Gemeinde nicht in der Liste der Gemeinden mit IVHB-harmonisierter
 * BZO steht. Die Liste ist die des Viewers (lib/geo/ivhbHarmonisierung, GIS-ZH); gelesen wird nur. «Nicht in der Liste» heisst nicht
 * «sicher nicht harmonisiert»: die Liste kann veraltet sein oder die Gemeinde fehlen.
 */
import { IVHB_IN_KRAFT, IVHB_HARMONISIERUNG_STAND } from '@/lib/geo/ivhbHarmonisierung.generated';
import { istHarmonisiert } from '@/lib/geo/ivhbHarmonisierung';

const norm = (t: string) => t.trim().toLowerCase();

/** Ist die Gemeinde (nach Name) in der Liste, mit in Kraft stehender harmonisierter BZO? */
export function gemeindeHarmonisiert(gemeinde: string, datum: Date = new Date()): boolean {
  const g = IVHB_IN_KRAFT.find((x) => norm(x.gemeinde) === norm(gemeinde));
  return !!g && istHarmonisiert(g.bfs, datum);
}

/** Der Hinweis, oder undefined, wenn die Gemeinde in der Liste steht (oder keine genannt ist). */
export function harmonisierungsHinweis(gemeinde: string, datum: Date = new Date()): string | undefined {
  if (!gemeinde.trim() || gemeindeHarmonisiert(gemeinde, datum)) return undefined;
  return `${gemeinde} steht nicht in der Liste der Gemeinden mit IVHB-harmonisierter BZO (Stand ${IVHB_HARMONISIERUNG_STAND}, GIS-ZH); wahrscheinlich gilt dort noch die frühere BZO. Die Checkliste fragt nach IVHB-Begriffen; Atlas findet viele davon nicht, es bleiben viele Punkte unklar. Atlas abfragen ist trotzdem möglich.`;
}

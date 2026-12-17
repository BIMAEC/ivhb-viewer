/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Stand der IVHB-Harmonisierung einer Zürcher Gemeinde. In Gemeinden mit harmonisierter BZO gilt das
 * neue PBG (z. B. § 275: Dachgeschoss bis Kniestockhöhe 1.5 m); in den übrigen gelten nach § ÜB1 Abs. 2 PBG
 * bis zur Anpassung bestimmte Bestimmungen in der früheren Fassung. Kantonale Normen, die nur für das neue
 * Recht gelten, dürfen deshalb nur für harmonisierte Gemeinden angewendet werden.
 */

import { IVHB_IN_KRAFT, IVHB_HARMONISIERUNG_STAND } from './ivhbHarmonisierung.generated';

export { IVHB_HARMONISIERUNG_STAND };

const BY_BFS = new Map(IVHB_IN_KRAFT.map((g) => [g.bfs, g]));

/**
 * Whether the harmonised BZO of the municipality (BFS number) is in force on `datum`.
 * `false` for unknown municipalities and those not (yet) harmonised: no new-law norm applies there.
 */
export function istHarmonisiert(bfs: number | undefined, datum: Date = new Date()): boolean {
  if (bfs === undefined) return false;
  const g = BY_BFS.get(bfs);
  return g !== undefined && new Date(g.inkraft).getTime() <= datum.getTime();
}

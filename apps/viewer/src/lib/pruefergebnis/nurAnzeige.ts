/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * VA.1c switch «nur Anzeige» (Variante A, David 25.11.2026): on by default, the viewer offers only «Prüfergebnis» and not its
 * own check («Baurecht prüfen»: measuring, Atlas Soll-Graph, Zielbild in the browser). The own check stays in the code until
 * David decides to remove it; `?pruefen=1` or VITE_NUR_ANZEIGE=false brings it back (comparison runs, mwlauf.js).
 */
export function nurAnzeige(suche: string = typeof window === 'undefined' ? '' : window.location.search, env: string | undefined = import.meta.env?.VITE_NUR_ANZEIGE): boolean {
  if (new URLSearchParams(suche).get('pruefen') === '1') return false;
  return env !== 'false';
}

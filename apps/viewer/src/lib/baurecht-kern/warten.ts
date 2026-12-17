/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * API.1 Nachtrag (David 17.12.): auf welche Quelle ein Lauf gerade wartet, für die Anzeige «warte auf maps.zh.ch (Baulinien) … 12 s»
 * und für das Band nach 90 s. Jede Anfrage hat ihre eigene Frist im Kern (20 s, dann einmal wiederholt); hier wird nur gezählt.
 */

import { create } from 'zustand';

export interface Offen { id: number; name: string; dienst: string; seit: number }

/** Ab dieser Dauer eines Laufs das Band mit den offenen Quellen und «Erneut versuchen». */
export const LAUF_LANG_MS = 90_000;

export const useWarten = create<{ offen: Offen[] }>(() => ({ offen: [] }));
let naechste = 1;

/** `f` ausführen und dabei als offene Quelle `name` (`dienst`) führen. */
export async function beobachte<T>(name: string, dienst: string, f: () => Promise<T>, jetzt: () => number = Date.now): Promise<T> {
  const id = naechste++;
  useWarten.setState((s) => ({ offen: [...s.offen, { id, name, dienst, seit: jetzt() }] }));
  try { return await f(); } finally { useWarten.setState((s) => ({ offen: s.offen.filter((o) => o.id !== id) })); }
}

/** «maps.zh.ch (Baulinien) … 12 s», je offene Quelle; gleiche Quellen einmal (die älteste). */
export function warteText(offen: readonly Offen[], jetzt: number): string[] {
  const je = new Map<string, Offen>();
  for (const o of offen) { const k = `${o.dienst}|${o.name}`; const a = je.get(k); if (!a || o.seit < a.seit) je.set(k, o); }
  return [...je.values()].sort((a, b) => a.seit - b.seit).map((o) => `${o.dienst} (${o.name}) … ${Math.max(0, Math.round((jetzt - o.seit) / 1000))} s`);
}

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Rooms and storeys for the 3D views of the feedback. Nothing is computed here on its own (TS.V10).
 * - `AzRaum`: a room as the views show it; the rooms come from the Prüfpaket (`IvhbRueckmeldung.tsx`, RAUM.2, D45).
 * - `azGeschosseAusPruefpaket`: for the Ausnützungsziffer the values of the kern run (Prüfpaket, its rule graph), or
 *   «nicht im Prüfpaket».
 */

import type { KernGeschoss } from '@/lib/baurecht-kern/darstellung';

export interface AzRaum {
  expressId: number;
  guid: string;
  name: string;
  /** m²; `null` where no area could be read. */
  flaecheM2: number | null;
  /** ivhba:azAnrechenbar; `undefined` where the Prüfpaket does not say (room without SIA 416 classification). */
  anrechenbar: boolean | undefined;
  /** GUID of the storey as the kern has it (bot:hasSpace), `''` without one. */
  geschoss: string;
}

/**
 * How a storey enters the Ausnützungsziffer, as the Prüfpaket says (TS.V10: the kern leads, nothing is computed here):
 * `fehlt` where the kern run has no value for it.
 */
export type AzStatus = 'voll' | 'teilweise' | 'nicht' | 'fehlt';

export interface AzGeschoss {
  guid: string;
  name: string;
  art: string;
  /** ivhb:azGeschossflaeche of the kern, m² */
  flaecheM2?: number;
  /** ivhb:azGeschossflaecheAngerechnet of the kern (R1n1), m² */
  zaehltM2?: number;
  status: AzStatus;
  /** Why, in a short German sentence. */
  grund: string;
}

/** How a room is coloured: as the Prüfpaket says for the room (anrechenbar) and for its storey; nothing is assumed (D60). */
export const azStatusVonRaum = (r: Pick<AzRaum, 'anrechenbar'>, geschoss: AzGeschoss | undefined): AzStatus =>
  r.anrechenbar === undefined ? 'fehlt' : r.anrechenbar ? (geschoss?.status ?? 'fehlt') : 'nicht';

/** Text «nicht im Prüfpaket», for a storey or room the kern run has no value for. */
export const NICHT_IM_PRUEFPAKET = 'nicht im Prüfpaket';

const m2 = (v: number) => `${v.toFixed(1).replace('.', ',')} m²`;

/**
 * Per storey the values of the kern run (`lib/baurecht-kern/darstellung.ts`): its area, the part that counts and its
 * Geschossart. `geschosse` gives the order and the names to show (storeys only the kern knows come after them). Without a
 * value in the Prüfpaket a storey is `fehlt`, «nicht im Prüfpaket».
 */
export function azGeschosseAusPruefpaket(
  geschosse: ReadonlyArray<{ guid: string; name: string; art?: string }>,
  kern: { geschosse: ReadonlyArray<KernGeschoss> } | undefined,
): AzGeschoss[] {
  const nachGuid = new Map((kern?.geschosse ?? []).map((k) => [k.guid, k]));
  const bekannt = new Set(geschosse.map((g) => g.guid));
  const alle = [...geschosse, ...(kern?.geschosse ?? []).filter((k) => !bekannt.has(k.guid)).map((k) => ({ guid: k.guid, name: k.name ?? k.guid, art: k.art }))];
  return alle.map((g) => {
    const k = nachGuid.get(g.guid);
    const art = k?.art ?? g.art ?? 'Geschoss';
    const name = g.name || k?.name || g.guid;
    if (!k || k.angerechnetM2 === undefined) return { guid: g.guid, name, art, status: 'fehlt', grund: `${art}: ${NICHT_IM_PRUEFPAKET}.` };
    const f = k.flaecheM2;
    const a = k.angerechnetM2;
    const base = { guid: g.guid, name, art, flaecheM2: f, zaehltM2: a };
    // TXT1: Normalgeschossfläche mit Zahl (Z2) und der Grund der Einstufung (G4, z. B. § 275 Abs. 3 PBG), beides als Satz des Kerns
    const dazu = k.anzeige ? ` ${k.anzeige.charAt(0).toUpperCase()}${k.anzeige.slice(1)}.` : '';
    if (a <= 0) {
      return { ...base, status: 'nicht', grund: (f !== undefined && f > 0 ? (k.normalgeschoss ? `${art}: ${k.normalgeschoss} (Prüfpaket).` : `${art}: ${m2(f)} liegen innerhalb der Normalgeschossfläche, nicht anrechenbar (Prüfpaket).`) : `${art}: keine anrechenbare Fläche (Prüfpaket).`) + dazu };
    }
    if (f !== undefined && a < f) return { ...base, status: 'teilweise', grund: (k.normalgeschoss ? `${art}: ${k.normalgeschoss} (Prüfpaket).` : `${art}: nur ${m2(a)} von ${m2(f)} über der Normalgeschossfläche zählen (Prüfpaket).`) + dazu };
    return { ...base, status: 'voll', grund: `${art}: ${m2(a)} zählen ganz (Prüfpaket).` + dazu };
  });
}

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Baurecht fork (David 12.12.2026): the Modellierungsrichtlinie (static page `public/richtlinie/3d`) as a panel over the viewer, and the
 * link «So modellieren» from a Hinweis or an IDS specification to the matching chapter (anchor = id of the chapter in the page, #BG-03).
 * The tables below only say which chapter of the existing Richtlinie a Hinweis or IDS specification belongs to; they add no rule and no text.
 */
import { create } from 'zustand';

export const RICHTLINIE_SEITE = '/richtlinie/3d/index.html';

/** The chapters of the Richtlinie (data.js: specs[].id, titel), one per specification of the IDS (Liane 13.12.2026, IDS 01 bis 10). */
export const KAPITEL = ['IVHB-01', 'IVHB-02', 'IVHB-03', 'IVHB-04', 'IVHB-05', 'IVHB-06', 'IVHB-07', 'IVHB-08', 'IVHB-09', 'IVHB-10'] as const;
export type Kapitel = (typeof KAPITEL)[number];

/** IDS-Validierung: Kennung der Spezifikation in `docs/ids/erzeugt/ivhb-pruefung-erzeugt.ids` → Kapitel der Richtlinie (gleiche Nummer). */
const IDS_ZU_KAPITEL: Readonly<Record<string, Kapitel>> = Object.fromEntries(KAPITEL.map((k) => [k.slice(-2), k]));
export const kapitelFuerIds = (kennung: string | undefined): Kapitel | undefined => (kennung ? IDS_ZU_KAPITEL[kennung] : undefined);

/** Hinweis der Baurechtsprüfung → Kapitel: nur, wo der Text das Merkmal der Richtlinie nennt (die erste passende gewinnt). */
const HINWEIS_ZU_KAPITEL: ReadonlyArray<readonly [RegExp, Kapitel]> = [
  [/Georeferenz|IfcMapConversion/i, 'IVHB-01'],
  [/Koordinatensystem|IfcProjectedCRS/i, 'IVHB-02'],
  [/Geschosstyp/i, 'IVHB-04'],
  [/Nutzung je Raum|OccupancyType|Raumtyp/i, 'IVHB-06'],
  [/LoadBearing|Dach[^.]*tragend|tragende[sn]? Dach/i, 'IVHB-08'],
  [/IsExternal|Aussenwand (ja|nein)|Vorhangfassade|CurtainWall/i, 'IVHB-07'],
  [/OverallWidth|OverallHeight|Fenster(breite|höhe)/i, 'IVHB-09'],
];
export const kapitelFuerHinweis = (text: string): Kapitel | undefined => HINWEIS_ZU_KAPITEL.find(([re]) => re.test(text))?.[1];

interface RichtlinieState {
  offen: boolean;
  /** Kapitel, an dem die Seite geöffnet wird */
  kapitel: Kapitel | null;
  /** Zähler, damit die Seite bei jedem Öffnen neu geladen wird */
  nr: number;
}
export const useRichtlinie = create<RichtlinieState>(() => ({ offen: false, kapitel: null, nr: 0 }));
export const oeffneRichtlinie = (kapitel?: Kapitel): void => useRichtlinie.setState((s) => ({ offen: true, kapitel: kapitel ?? null, nr: s.nr + 1 }));
export const schliesseRichtlinie = (): void => useRichtlinie.setState({ offen: false });

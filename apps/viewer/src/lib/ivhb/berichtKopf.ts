/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * PDF.1 (David 16.12.2026): was der Prüfbericht (PDF) neben den Kapiteln braucht: Datum der Prüfung, Logo, Lageplan (aus dem
 * Prüfpaket, `berichtLageplan.ts`) und «nicht anwendbar» je Abschnitt. Die 3D-Ansichten je Prüfgrösse holt der Viewer (`IvhbRueckmeldung.tsx`).
 */

import type { IvhbKapitel } from './ivhbGliederung';
import type { KernLauf } from '@/lib/baurecht-kern/paket';
import { lageDaten, lageplanAlsSvg } from './berichtLageplan';
import { nichtAnwendbarZeilen } from '@/lib/pruefergebnis/nichtAnwendbar';
import { zaehle } from '@/lib/pruefergebnis/pruefergebnis';
import { HINWEIS_WEG } from '@/lib/pruefergebnis/hinweise';
import type { RueckmeldungKopf } from './rueckmeldungExport';

export const LOGO_PFAD = '/ivhb-check-logo.svg';

/** Das Datum der Prüfung (Zeit im Ergebnis des Kerns), sonst jetzt; z. B. «16.12.2026, 11:33». */
export function pruefDatum(lauf: KernLauf | undefined, jetzt = new Date()): string {
  const z = lauf?.ergebnis?.kopf?.zeit;
  const d = z && !Number.isNaN(Date.parse(z)) ? new Date(z) : jetzt;
  return d.toLocaleString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Der Kopf des Berichts ohne Logo und 3D-Ansichten (die holt der Aufrufer im Browser). */
export function berichtKopf(kapitel: readonly IvhbKapitel[], lauf: KernLauf | undefined, adresse: string, zone?: string): RueckmeldungKopf {
  const lage = lageDaten(kapitel, lauf);
  return {
    adresse,
    ...(zone ? { zone } : {}),
    erstellt: pruefDatum(lauf),
    ...(lage ? { lageplan: lageplanAlsSvg(lage) } : {}),
    // UI.2 (David 16.12.): der Ergebniskopf mit denselben Zahlen wie im Panel (`PaketUebersicht`)
    ...(lauf?.ergebnis ? { zahlen: zahlenVon(lauf.ergebnis) } : {}),
    // UI.2: «nicht anwendbar» je Abschnitt, wie im Panel
    ...(lauf?.ergebnis ? { nichtAnwendbar: nichtAnwendbarZeilen(lauf.ergebnis).map((z) => ({ abschnitt: z.abschnitt, text: z.text })) } : {}),
  };
}

/** Die Zahlen des Ergebniskopfs wie im Panel: Urteile, nicht prüfbar, allgemeine Hinweise (ohne die bei ihrer Prüfung), nicht relevant. */
export function zahlenVon(ergebnis: NonNullable<KernLauf['ergebnis']>): NonNullable<RueckmeldungKopf['zahlen']> {
  const z = zaehle(ergebnis);
  // HZU.1 (UI.2 f3e29d74c): die Kachel zählt alle Hinweise, wie im Panel
  const hinweise = ergebnis.hinweise.filter((h) => !HINWEIS_WEG.test(h.text)).length;
  return { verletzt: z.verletzt, erfuellt: z.erfuellt, nichtPruefbar: z.nichtPruefbar, hinweise, nichtGeregelt: z.nichtGeregelt, nichtAnwendbar: z.nichtAnwendbar, keineLinie: z.keineLinie };
}

/** Das Logo als SVG-Text (Browser), sonst `undefined`. */
export async function ladeLogo(): Promise<string | undefined> {
  try {
    const r = await fetch(LOGO_PFAD);
    return r.ok ? await r.text() : undefined;
  } catch {
    return undefined;
  }
}

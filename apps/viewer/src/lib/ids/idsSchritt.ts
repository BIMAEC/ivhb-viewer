/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung IDS.2 (David 04.12.2026): Schritt «Modell prüfen (IDS)» vor «Prüfen A/B». Prüft das aktive Modell gegen die IDS der Prüfung
 * (IDS_PRUEFUNG, aus der Ontologie erzeugt) mit derselben Host-Funktion, die Erweiterungen als ctx.bim.ids.validate aufrufen
 * (LTplus aec289770: bridge-ids → sdk.ids.validateModel → local-backend-core → validateActiveModelIds). Kein Sandbox-Weg, keine
 * Berechtigung nötig, weil der Prüfmodus Viewer-Code ist. Nur Hinweis: blockiert die Prüfung nicht, ändert kein Urteil, färbt nichts ein
 * und schreibt nichts ins IDS-Fenster von LTplus.
 */
import { create } from 'zustand';
import { useViewerStore } from '@/store';
import { IDS_PRUEFUNG } from './idsPruefung';
import { fehlendeAngaben, zahlen, type FehlendeAngabe, type IdsSchrittZahlen } from './idsSchrittBericht';

interface IdsSchrittZustand {
  laeuft: boolean;
  ergebnis?: { zahlen: IdsSchrittZahlen; fehlend: FehlendeAngabe[]; modell: string; ms: number };
  fehler?: string;
}

export const useIdsSchritt = create<IdsSchrittZustand>(() => ({ laeuft: false }));

/** Prüft das aktive Modell gegen die IDS der Prüfung; das Ergebnis steht danach in useIdsSchritt. */
export async function pruefeModellIds(): Promise<void> {
  if (useIdsSchritt.getState().laeuft) return;
  useIdsSchritt.setState({ laeuft: true, fehler: undefined });
  const t0 = performance.now();
  try {
    const { loadIdsAdapter } = await import('@/sdk/adapters/ids-adapter-load');
    const { validateActiveModelIds } = await loadIdsAdapter();
    const bericht = await validateActiveModelIds(useViewerStore, IDS_PRUEFUNG.xml);
    useIdsSchritt.setState({
      laeuft: false,
      ergebnis: { zahlen: zahlen(bericht), fehlend: fehlendeAngaben(bericht), modell: bericht.modelInfo[0]?.modelId ?? '', ms: performance.now() - t0 },
    });
  } catch (err) {
    useIdsSchritt.setState({ laeuft: false, fehler: err instanceof Error ? err.message : String(err) });
  }
}

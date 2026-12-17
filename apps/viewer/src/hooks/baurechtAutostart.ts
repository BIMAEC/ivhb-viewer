/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/* Automatischer Start der Baurechtsprüfung aus dem Revit-Add-in:
 *   ?model=/revit/modell.ifc&baurecht=1&egrid=CH…
 * Das Modell wird wie bisher über ?model= geladen. Sobald es ganz gelesen ist (mit Geometrie), öffnet der Viewer «Analyze» und das
 * Baurecht-Panel (UI.1, vorher das Fenster «Baurecht prüfen») und startet «Prüfen A» (ALT.1/D42: der Prüfweg des Kerns, KernPruefung.tsx pruefeEinKlick; vorher der
 * alte Dialog mit Atlas). Die EGRID dient als Abgleich: weicht die Parzelle aus der Georeferenz ab, bricht die Prüfung mit Grund ab.
 * Keine eigene Prüflogik, nur der Auslöser. */
import { useEffect, useRef } from 'react';
import { useViewerStore } from '@/store';
import { pruefeEinKlick } from '@/components/viewer/KernPruefung';

/** EGRID: «CH» and twelve digits (TS.V10); anything else from the URL is dropped (then no comparison with the parcel). */
export const EGRID_MUSTER = /^CH\d{12}$/;
export function egridAusUrl(wert: string | null): string {
  const e = (wert ?? '').trim();
  return EGRID_MUSTER.test(e) ? e : '';
}

type Modelle = ReturnType<typeof useViewerStore.getState>['models'];
/** A model is fully loaded: data, geometry with meshes, nothing loading any more (the Kern measures on the meshes). */
export function ganzGeladen(models: Modelle, loading: boolean): boolean {
  return !loading && Array.from(models.values()).some((m) => m.ifcDataStore != null && (m.geometryResult?.meshes?.length ?? 0) > 0);
}

export function useBaurechtAutostartFromUrl(): void {
  const models = useViewerStore((s) => s.models);
  const loading = useViewerStore((s) => s.loading);
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    const p = new URLSearchParams(window.location.search);
    if (p.get('baurecht') !== '1') return;
    if (!ganzGeladen(models, loading)) return;
    done.current = true;
    useViewerStore.getState().setRibbonTab('analyze');
    void pruefeEinKlick('A', { egrid: egridAusUrl(p.get('egrid')) || undefined });
  }, [models, loading]);
}

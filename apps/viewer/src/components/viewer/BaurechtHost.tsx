/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Baurecht fork (UPD.2): everything the fork mounts once in ViewerLayout, so that LTplus's layout carries one element for it. */
import { useEffect } from 'react';
import '@/baurecht.css';
import { useBaurechtAutostartFromUrl } from '@/hooks/baurechtAutostart';
import { atlasApiKeyAltlastLoeschen } from '@/lib/atlas/ivhbApi';
import { pruefmodusAufraeumen, pruefmodusSperren, usePruefmodus } from '@/lib/pruefergebnis/pruefmodus';
import { useViewerStore } from '@/store';
import { BaurechtCheckGraphPanel } from './BaurechtCheckGraphPanel';
import { PruefergebnisLader } from './PruefergebnisAnsicht';
import { BaurechtRegister } from './BaurechtRegister';

export function BaurechtHost() {
  const pruefmodus = usePruefmodus((s) => s.an);
  // ZB.2: switching Prüfmodus on clears what a run of the own check left in the view (also on mount with ?pruefmodus=1);
  // ZB.5: edit mode off, an editing tool back to select, editing keys and the palette locked while it is on
  useEffect(() => {
    if (!pruefmodus) return undefined;
    pruefmodusAufraeumen(useViewerStore.getState());
    return pruefmodusSperren();
  }, [pruefmodus]);
  // SF.1: an Atlas key that an earlier version saved in localStorage is deleted at every start, in every mode
  useEffect(() => { atlasApiKeyAltlastLoeschen(); }, []);
  useBaurechtAutostartFromUrl();
  return (
    <>
      {/* UI.1: the Baurecht panel is the one place for the result (Prüfkern, ?ergebnis=, packages of the Prüfdienst), in Prüfmodus
          too; it opens when a result arrives. ZB.2: it shows nothing of the viewer's own measurement (gone since ALT.1). */}
      <BaurechtRegister />
      <BaurechtCheckGraphPanel />
      <PruefergebnisLader />
    </>
  );
}

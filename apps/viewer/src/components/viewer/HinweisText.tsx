/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** HZU.1-Nachtrag: ein Hinweistext, die Namen seiner Bauteile als Links (Klick hebt das Bauteil im 3D hervor). */

import { textTeile, type HinweisElement } from '@/lib/pruefergebnis/elementLinks';
import { raumNamenAusStruktur } from '@/lib/ivhb/massNamen';
import { gatherModelStores } from '@/hooks/gatherModelStores';
import { useViewerStore } from '@/store';

function geschossVon(guid: string): string | undefined {
  for (const { store } of gatherModelStores(useViewerStore.getState())) {
    const id = store.entities.getExpressIdByGlobalId(guid);
    const sid = id < 0 ? undefined : store.spatialHierarchy?.elementToStorey.get(id);
    if (sid !== undefined) return raumNamenAusStruktur(store.spatialHierarchy?.project).get(sid)?.name || undefined;
  }
  return undefined;
}

/** RN.1: Name des Raums aus dem Modell, LongName vor Name (der Kern kennt ihn nur bei Räumen mit Fenster) */
function raumNameVon(guid: string): string | undefined {
  for (const { store } of gatherModelStores(useViewerStore.getState())) {
    const id = store.entities.getExpressIdByGlobalId(guid);
    if (id < 0) continue;
    const r = raumNamenAusStruktur(store.spatialHierarchy?.project).get(id);
    return r?.longName?.trim() || r?.name?.trim() || undefined;
  }
  return undefined;
}

export function HinweisText({ text, elemente, zeige }: { text: string; elemente?: readonly HinweisElement[]; zeige: (guids: string[]) => void }) {
  if (!elemente?.length) return <>{text}</>;
  return (
    <>
      {textTeile(text, elemente, geschossVon, raumNameVon).map((t, i) => (t.id
        ? <button type="button" key={i} className="inline text-left underline underline-offset-2" title="Im 3D hervorheben (nochmals klicken: aufheben)"
            onClick={(e) => { e.stopPropagation(); zeige([t.id!]); }}>{t.text}</button>
        : <span key={i}>{t.text}</span>))}
    </>
  );
}

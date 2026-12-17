/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * GXR.1 (David 4.12.: das UG sehen): mit dem Schalter «Gelände durchsichtig» wird das Gelände des geprüften Modells (IfcSite) ausgeblendet,
 * nur Anzeige. Eine Ansicht, die es wieder einblendet («… im 3D», Alle zeigen), wird übersteuert, solange der Schalter an ist.
 * Beim Ausschalten wird nur eingeblendet, was hier ausgeblendet wurde.
 */
import { useViewerStore } from '@/store';
import { gatherModelStores } from '@/hooks/gatherModelStores';
import { kernGelaendeAbonnieren, kernGelaendeModelle } from './kernGelaende';

type Zustand = ReturnType<typeof useViewerStore.getState>;

/** Globale IDs der IfcSite-Bauteile mit Geometrie der Modelle mit gezeichneter Umgebung (das geprüfte Modell) */
function siteIds(state: Zustand): number[] {
  return kernGelaendeModelle().flatMap((modelId) => {
    const store = gatherModelStores(state).find((s) => s.modelId === modelId)?.store;
    const netze = new Set((state.models.get(modelId)?.geometryResult?.meshes ?? []).filter((m) => m.ifcType === 'IfcSite').map((m) => m.expressId));
    return (store?.getEntitiesByType('IfcSite') ?? []).map((e) => [e.expressId, state.toGlobalId(modelId, e.expressId)])
      .filter(([lokal, id]) => netze.has(id) || netze.has(lokal)).map(([, id]) => id);
  });
}
/** Woher die IfcSite-Bauteile kommen (der Test ersetzt es) */
export const sitesQuelle = { holen: siteIds };

/** Hier ausgeblendet (nur diese kommen beim Ausschalten zurück) */
const ausgeblendet = new Set<number>();

function anwenden(): void {
  const state = useViewerStore.getState();
  if (state.groundXrayEnabled) {
    const neu = sitesQuelle.holen(state).filter((id) => !state.hiddenEntities.has(id));
    if (!neu.length) return;
    neu.forEach((id) => ausgeblendet.add(id));
    state.hideEntities(neu);
  } else if (ausgeblendet.size) {
    const zurueck = [...ausgeblendet];
    ausgeblendet.clear();
    state.showEntities(zurueck);
  }
}

useViewerStore.subscribe((s, vorher) => {
  if (s.groundXrayEnabled !== vorher.groundXrayEnabled || (s.groundXrayEnabled && s.hiddenEntities !== vorher.hiddenEntities)) anwenden();
});
kernGelaendeAbonnieren(() => { if (useViewerStore.getState().groundXrayEnabled) anwenden(); });

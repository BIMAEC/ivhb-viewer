/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** ATL.7: the names of the loaded model an Atlas answer can link to: storeys, rooms, and parts such as «Balkon» or «Garage». */
import type { useViewerStore } from '@/store';
import { gatherModelStores } from '@/hooks/gatherModelStores';
import { raumAnzeigeName, raumNamenAusStruktur } from '@/lib/ivhb/massNamen';
import type { FokusZiel } from '@/lib/pruefergebnis/atlasLinks';

const TEILE = ['Balkon', 'Garage', 'Wintergarten', 'Dachterrasse', 'Terrasse', 'Vordach', 'Carport', 'Anbau'];

export function modellZiele(state: ReturnType<typeof useViewerStore.getState>): Map<string, FokusZiel> {
  const ziele = new Map<string, FokusZiel>();
  const dazu = (name: string | undefined, guid: string | undefined) => {
    if (!name || name.length < 2 || !guid) return;
    const z = ziele.get(name) ?? ziele.set(name, { guids: [] }).get(name)!;
    if (!z.guids!.includes(guid)) z.guids!.push(guid);
  };
  for (const { modelId, store } of gatherModelStores(state)) {
    const guid = (id: number) => store.entities.getGlobalId(id);
    const raeume = raumNamenAusStruktur(store.spatialHierarchy?.project);
    for (const [id, n] of raeume) dazu(raumAnzeigeName(n.longName, store.entities.getName(id)) || undefined, guid(id));
    for (const id of store.spatialHierarchy?.byStorey.keys() ?? []) dazu(store.entities.getName(id), guid(id));
    for (const m of state.models.get(modelId)?.geometryResult?.meshes ?? []) {
      const name = store.entities.getName(m.expressId);
      for (const teil of TEILE) if (name && new RegExp(`(?<![\\p{L}])${teil}`, 'iu').test(name)) dazu(teil, guid(m.expressId));
    }
  }
  return ziele;
}

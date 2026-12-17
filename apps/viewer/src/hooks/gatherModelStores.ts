/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Every loaded (modelId, store) pair — federated models, or the legacy
 * single store. Used by `useBaurechtCheck` so it enumerates loaded models
 * consistently regardless of federation state.
 */

import type { IfcDataStore } from '@ifc-lite/parser';
import type { useViewerStore } from '@/store';

export function gatherModelStores(
  state: ReturnType<typeof useViewerStore.getState>,
): Array<{ modelId: string; store: IfcDataStore }> {
  if (state.models.size > 0) {
    const entries: Array<{ modelId: string; store: IfcDataStore }> = [];
    for (const [modelId, model] of state.models) {
      if (model.ifcDataStore) entries.push({ modelId, store: model.ifcDataStore });
    }
    return entries;
  }
  return state.ifcDataStore ? [{ modelId: 'legacy', store: state.ifcDataStore }] : [];
}

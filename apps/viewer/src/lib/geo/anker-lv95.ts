/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The model's georeferenced anchor in LV95 (ALT.1/D42: moved out of BaurechtCheckDialog). Used by «Prüfen A/B»
 * (lib/baurecht-kern/einKlick.ts) and the Atlas chat (lib/chat/parzelleAusGeoref.ts).
 */

import { useViewerStore } from '@/store';
import { selectAnchorGeoref } from '@/lib/geo/useAnchorGeoreference';
import { totalYupOffset } from '@/lib/geo/coordinate-frame';
import { viewerPointToProjected } from '@/lib/geo/pick-to-geo';
import { reprojectModelCenterToLv95, reprojectPointToLv95 } from '@/lib/geo/lv95';
import { isInSwitzerlandLv95 } from '@/lib/geo/swisstopo-height';

/** The anchor lies outside Switzerland (e.g. a map conversion of E 0 / N 0): no parcel, no address can be found there. */
export class GeorefAusserhalbError extends Error {
  constructor(lv95: { e: number; n: number }) {
    super(
      `Das Modell ist nicht in der Schweiz georeferenziert (LV95 E ${Math.round(lv95.e)} / N ${Math.round(lv95.n)}). ` +
        'Parzelle und Adresse lassen sich daraus nicht ermitteln: bitte Adresse oder EGRID eingeben oder im Modell die Georeferenz (IfcMapConversion) setzen.',
    );
  }
}

/** The anchor origin in LV95: the geometry centre, else the IFC origin. Throws German, user-facing messages. */
export async function resolveAnchorLv95(): Promise<{ e: number; n: number }> {
  const state = useViewerStore.getState();
  const anchor = selectAnchorGeoref({
    models: state.models,
    legacyDataStore: state.ifcDataStore,
    legacyCoordinateInfo: state.geometryResult?.coordinateInfo,
    anchorModelIdOverride: state.anchorModelIdOverride,
    georefMutations: state.georefMutations,
  });
  if (!anchor) throw new Error('Keine Georeferenzierung im Modell gefunden.');

  // The parcel is the one the BUILDING stands on: the geometry centre, not the IFC origin (which is often a survey
  // point or a project zero some metres or hundreds of metres away, on another parcel).
  const mitte = await reprojectModelCenterToLv95(
    anchor.eff.mapConversion,
    anchor.eff.projectedCRS,
    anchor.coordinateInfo,
    anchor.eff.lengthUnitScale,
  );
  if (mitte && isInSwitzerlandLv95(mitte)) return mitte;

  const off = totalYupOffset(anchor.coordinateInfo);
  const originViewer = { x: -off.x, y: -off.y, z: -off.z };
  const proj = viewerPointToProjected(originViewer, anchor.eff, originViewer);
  const lv95 = await reprojectPointToLv95(
    proj.eastings, proj.northings, anchor.eff.projectedCRS, anchor.eff.lengthUnitScale,
  );
  if (!lv95) throw new Error('Anker-Punkt konnte nicht nach LV95 (EPSG:2056) reprojiziert werden.');
  if (isInSwitzerlandLv95(lv95)) return lv95;
  throw new GeorefAusserhalbError(lv95);
}

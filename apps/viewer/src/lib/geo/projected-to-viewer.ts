/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Baurecht fork: inverse of viewerPointToProjected, kept apart from LTplus's pick-to-geo.ts (UPD.2).
import { getMapUnitScale, mapUnitsToMeters, projectedDeltaToViewerDelta } from './cesium-placement';
import { getEffectiveAxisScales } from './geo-scale';
import { effectiveMapConversionForGeometry } from './map-absolute';
import type { MapGeoreference, Vec3 } from './pick-to-geo';

/**
 * The exact inverse of {@link viewerPointToProjected}: given a point already
 * expressed in `eff`'s projected CRS (map unit), place it back in the model's
 * local viewer space. Used to draw external geo data (e.g. a Grenzabstand
 * parcel-boundary vertex, already reprojected from LV95 into this CRS via
 * `reprojectLv95ToPoint`) back into the 3D viewport. `height` is optional —
 * omit it to place the point at `originViewer`'s own height (e.g. a flat
 * ground-reference line where the caller supplies Y separately).
 */
export function projectedPointToViewer(
  proj: { eastings: number; northings: number; height?: number },
  eff: MapGeoreference,
  originViewer: Vec3,
): Vec3 {
  const { projectedCRS, lengthUnitScale } = eff;
  // Same map-absolute guard as the forward direction (#2526) — both
  // directions must route through the identical effective conversion or a
  // round trip through viewerPointToProjected/projectedPointToViewer would
  // not return the original point for a map-absolute file.
  const mapUnitScale = getMapUnitScale(projectedCRS, lengthUnitScale);
  const mapConversion = effectiveMapConversionForGeometry(
    eff.mapConversion,
    mapUnitScale,
    eff.coordinateInfo,
  );

  const eastingsDelta = proj.eastings - mapConversion.eastings;
  const northingsDelta = proj.northings - mapConversion.northings;
  const { x, z } = projectedDeltaToViewerDelta(
    eastingsDelta,
    northingsDelta,
    mapConversion,
    projectedCRS,
    lengthUnitScale,
  );

  const y = proj.height === undefined
    ? originViewer.y
    : originViewer.y + mapUnitsToMeters(proj.height - mapConversion.orthogonalHeight, projectedCRS, lengthUnitScale)
      / getEffectiveAxisScales(mapConversion, mapUnitScale, lengthUnitScale).z;

  return { x: originViewer.x + x, y, z: originViewer.z + z };
}

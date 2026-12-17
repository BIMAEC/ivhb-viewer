/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Baurecht fork: LV95 (EPSG:2056) for the check and its display, kept apart from LTplus's `reproject.ts` (UPD.2).
 */
import proj4 from 'proj4';
import type { MapConversion, ProjectedCRS } from '@ifc-lite/parser';
import type { CoordinateInfo } from '@ifc-lite/geometry';
import { isGeographicProj4 } from '@ifc-lite/geo/proj4';
import { getEffectiveAxisScales, resolveMapUnitToMetreScale } from './geo-scale';
import { computeModelCenterInIfcMeters, effectiveMapConversionForGeometry } from './map-absolute';
import { resolveMapAxisDirection } from './map-axis-direction';
import { reprojectToLatLon, resolveProjection, type LatLon } from './reproject';
import { isInSwitzerlandLv95, queryHeightsLv95, type Lv95Point } from './swisstopo-height';
import { TERRAIN_NUR_SCHWEIZ } from './swissalti3d';

/**
 * Reproject an explicit projected point (eastings/northings in `crs`'s map
 * unit) directly into Swiss LV95 (EPSG:2056) metres — the CRS the Grenzabstand
 * check's parcel GeoJSON is authored in (same convention as the standalone
 * ArchiCAD PoC's `SCENE_CRS`). A direct CRS→CRS `proj4()` call, not a WGS84
 * round-trip through {@link reprojectPointToLatLon} — unnecessary precision
 * loss and an extra async hop for a point that's about to be compared, in
 * metres, against another metre-space geometry (the parcel boundary).
 */
export async function reprojectPointToLv95(
  eastings: number,
  northings: number,
  crs: ProjectedCRS,
  lengthUnitScale = 1,
): Promise<{ e: number; n: number } | null> {
  const fromDef = await resolveProjection(crs);
  if (!fromDef) return null;
  const toDef = await resolveProjection({ name: 'EPSG:2056' });
  if (!toDef) return null;

  try {
    if (isGeographicProj4(fromDef)) {
      // eastings/northings are already lon/lat for a geographic source CRS.
      const [e, n] = proj4('WGS84', toDef, [eastings, northings]);
      return Number.isFinite(e) && Number.isFinite(n) ? { e, n } : null;
    }
    const mapScale = resolveMapUnitToMetreScale(crs.mapUnitScale, lengthUnitScale);
    const [e, n] = proj4(fromDef, toDef, [eastings * mapScale, northings * mapScale]);
    return Number.isFinite(e) && Number.isFinite(n) ? { e, n } : null;
  } catch {
    return null;
  }
}

/**
 * Where the model sits in Swiss LV95 (EPSG:2056) metres: the centre of its geometry (bounds + RTC offset) under
 * the map conversion — the same position the location minimap shows ({@link reprojectToLatLon}). Differs from
 * the IFC origin ({@link reprojectPointToLv95} of the conversion's E/N) when the conversion is the identity
 * (E 0 / N 0) and the geometry carries absolute coordinates in its placements: the origin then lies at 0/0, the
 * building where the minimap shows it.
 */
export async function reprojectModelCenterToLv95(
  conversion: MapConversion,
  crs: ProjectedCRS,
  coordinateInfo?: CoordinateInfo,
  lengthUnitScale = 1,
): Promise<{ e: number; n: number } | null> {
  const fromDef = await resolveProjection(crs);
  if (!fromDef) return null;
  const toDef = await resolveProjection({ name: 'EPSG:2056' });
  if (!toDef) return null;
  try {
    if (isGeographicProj4(fromDef)) {
      const ll = await reprojectToLatLon(conversion, crs, coordinateInfo, lengthUnitScale);
      if (!ll) return null;
      const [e, n] = proj4('WGS84', toDef, [ll.lon, ll.lat]);
      return Number.isFinite(e) && Number.isFinite(n) ? { e, n } : null;
    }
    const mapScale = resolveMapUnitToMetreScale(crs.mapUnitScale, lengthUnitScale);
    // same formula as computeProjectedCenter in LTplus's reproject.ts (not exported there)
    const conv = effectiveMapConversionForGeometry(conversion, mapScale, coordinateInfo);
    const { ifcX, ifcY } = computeModelCenterInIfcMeters(coordinateInfo);
    const { x: sx, y: sy } = getEffectiveAxisScales(conv, mapScale, lengthUnitScale);
    const axis = resolveMapAxisDirection(conv.xAxisAbscissa, conv.xAxisOrdinate);
    if (!axis) return null;
    const easting = conv.eastings * mapScale + axis.a * sx * ifcX - axis.b * sy * ifcY;
    const northing = conv.northings * mapScale + axis.b * sx * ifcX + axis.a * sy * ifcY;
    const [e, n] = proj4(fromDef, toDef, [easting, northing]);
    return Number.isFinite(e) && Number.isFinite(n) ? { e, n } : null;
  } catch {
    return null;
  }
}

/**
 * The inverse of {@link reprojectPointToLv95}: takes a point already in Swiss
 * LV95 (EPSG:2056) metres — e.g. a Grenzabstand parcel-boundary vertex, parsed
 * straight from the pasted GeoJSON — and reprojects it into `crs`'s own map
 * unit, ready to feed into `projectedPointToViewer` (`pick-to-geo.ts`) to place
 * it back in the model's local viewer space. Same direct CRS→CRS `proj4()`
 * call, no WGS84 round-trip, mirroring the forward function exactly with
 * source/target swapped.
 */
export async function reprojectLv95ToPoint(
  e: number,
  n: number,
  crs: ProjectedCRS,
  lengthUnitScale = 1,
): Promise<{ eastings: number; northings: number } | null> {
  const fromDef = await resolveProjection({ name: 'EPSG:2056' });
  if (!fromDef) return null;
  const toDef = await resolveProjection(crs);
  if (!toDef) return null;

  try {
    const [eastingsM, northingsM] = proj4(fromDef, toDef, [e, n]);
    if (!Number.isFinite(eastingsM) || !Number.isFinite(northingsM)) return null;
    // Geographic target CRS (e.g. EPSG:4326) — proj4 already returned lon/lat,
    // there is no map-unit scale to undo.
    if (isGeographicProj4(toDef)) return { eastings: eastingsM, northings: northingsM };
    const mapScale = resolveMapUnitToMetreScale(crs.mapUnitScale, lengthUnitScale);
    return { eastings: eastingsM / mapScale, northings: northingsM / mapScale };
  } catch {
    return null;
  }
}

/**
 * Batched {@link queryTerrainElevation}, same order as the input; `null` per point outside Switzerland or when the terrain does
 * not load (callers treat `null` as «skip this one»).
 */
export async function queryTerrainElevationBatch(latLons: LatLon[]): Promise<(number | null)[]> {
  if (latLons.length === 0) return [];
  const lv95 = await latLonsToLv95(latLons);
  if (!lv95) return latLons.map(() => null);
  if (!lv95.every(isInSwitzerlandLv95)) console.warn(`[reproject] ${TERRAIN_NUR_SCHWEIZ}`);
  return queryHeightsLv95(lv95);
}

/** WGS84 → LV95 (EPSG:2056) metres; `null` when the projection is unavailable or a point does not convert. */
async function latLonsToLv95(latLons: LatLon[]): Promise<Lv95Point[] | null> {
  const toDef = await resolveProjection({ name: 'EPSG:2056' });
  if (!toDef) return null;
  try {
    const out: Lv95Point[] = [];
    for (const { lat, lon } of latLons) {
      const [e, n] = proj4('WGS84', toDef, [lon, lat]);
      if (!Number.isFinite(e) || !Number.isFinite(n)) return null;
      out.push({ e, n });
    }
    return out;
  } catch {
    return null;
  }
}

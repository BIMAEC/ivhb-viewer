/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Parses the parcel GeoJSON pasted for the Grenzabstand check — the target
 * parcel plus its neighbors, in Swiss LV95 (EPSG:2056) metres, one
 * `Polygon`/`MultiPolygon` `Feature` per parcel. Same property convention as
 * the standalone ArchiCAD PoC's `load_parcels()`: `is_target_parcel` (bool)
 * marks the one parcel being built on, `egrid`/`EGRID`/`EGRIS_EGRID` and
 * `label`/`Nummer` are optional human-readable identifiers used only for
 * reporting.
 */

import { extractExteriorRing } from '@pruefung/baurecht';
import type { Pt } from './grenzabstand-geometry';

export interface ParcelFeature {
  ring: Pt[];
  isTargetParcel: boolean;
  egrid?: string;
  label?: string;
}

// TS.K1 (D17): extractExteriorRing liegt im Prüfkern (pakete/baurecht/src/kontext/parzelle.ts, unverändert), gleich für Viewer und CLI.

/** Parses a pasted parcel GeoJSON `FeatureCollection`. Throws with a clear,
 *  user-facing message on any structural problem — the caller (dialog) shows
 *  it inline without blocking the rest of the Baurecht check. */
export function parseParcelGeoJson(raw: string): ParcelFeature[] {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Ungültiges JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (typeof data !== 'object' || data === null) {
    throw new Error('Das Parzellen-GeoJSON muss ein Objekt sein.');
  }
  const features = (data as { features?: unknown }).features;
  if (!Array.isArray(features)) {
    throw new Error('Das Parzellen-GeoJSON muss ein "features"-Array enthalten.');
  }

  const parcels: ParcelFeature[] = [];
  for (const feature of features) {
    if (typeof feature !== 'object' || feature === null) continue;
    const f = feature as { properties?: unknown; geometry?: unknown };
    const ring = extractExteriorRing(f.geometry);
    if (!ring) continue;

    const props = (typeof f.properties === 'object' && f.properties !== null ? f.properties : {}) as Record<string, unknown>;
    const egridRaw = props.EGRIS_EGRID ?? props.EGRID ?? props.egrid;
    const labelRaw = props.Nummer ?? props.nummer ?? props.label;
    parcels.push({
      ring,
      isTargetParcel: props.is_target_parcel === true,
      egrid: typeof egridRaw === 'string' ? egridRaw : undefined,
      label: typeof labelRaw === 'string' || typeof labelRaw === 'number' ? String(labelRaw) : undefined,
    });
  }

  if (!parcels.some((p) => p.isTargetParcel)) {
    throw new Error('Keine Zielparzelle im GeoJSON gefunden (Feature-Property "is_target_parcel" fehlt).');
  }
  if (parcels.filter((p) => !p.isTargetParcel).length === 0) {
    throw new Error('Keine Nachbarparzellen im GeoJSON gefunden.');
  }

  return parcels;
}

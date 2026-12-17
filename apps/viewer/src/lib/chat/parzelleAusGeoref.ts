/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The parcel for the Atlas chat from the model's georeference: the EGRID of the parcel under the building (cadastre of
 * geo.admin.ch), else the address of the nearest building (GWR). Same point as «Prüfen A/B» (`lib/geo/anker-lv95.ts`,
 * `resolveAnchorLv95`): the geometry centre, else the IFC origin, in LV95.
 */

import { resolveAnchorLv95 } from '@/lib/geo/anker-lv95';
import { fetchParcelGeoJsonText } from '@/lib/geo/cadastral-fetch';
import { fetchAddressNearPoint } from '@/lib/geo/address-fetch';

export interface ParzelleAusGeoref {
  /** EGRID or address, as it goes into the chat's parcel field. */
  wert: string;
  /** Where it comes from, for the note under the field. */
  hinweis: string;
}

/** EGRID and number of the target parcel in the cadastre's FeatureCollection. */
function zielparzelle(text: string): { egrid?: string; nummer?: string } {
  try {
    const fc = JSON.parse(text) as { features?: { properties?: { is_target_parcel?: unknown; egrid?: unknown; label?: unknown } }[] };
    const t = fc.features?.find((f) => f.properties?.is_target_parcel === true)?.properties;
    return {
      egrid: typeof t?.egrid === 'string' ? t.egrid : undefined,
      nummer: typeof t?.label === 'string' ? t.label.replace(/^[A-Z]{2}\s+/, '') : undefined,
    };
  } catch {
    return {};
  }
}

/** Throws a German message when the model has no usable georeference. */
export async function parzelleAusGeoref(): Promise<ParzelleAusGeoref> {
  const lv95 = await resolveAnchorLv95();
  const ort = `LV95 E ${Math.round(lv95.e)} / N ${Math.round(lv95.n)}`;
  try {
    const { egrid, nummer } = zielparzelle(await fetchParcelGeoJsonText(lv95));
    if (egrid) return { wert: egrid, hinweis: `Parzelle${nummer ? ` ${nummer}` : ''} unter dem Gebäude, aus der Georeferenz (${ort}).` };
  } catch {
    // no parcel from the cadastre: the address instead
  }
  const a = await fetchAddressNearPoint(lv95);
  return { wert: a.address, hinweis: `Adresse des nächsten Gebäudes, aus der Georeferenz (${ort}).` };
}

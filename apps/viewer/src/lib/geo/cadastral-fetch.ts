/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.K1 (D17): identify, neighbours and GeoJSON text live in the Prüfkern (pakete/baurecht/src/kontext/parzelle.ts, unchanged), so
 * viewer and CLI find the parcel the same way; the EGRID parts stay here.
 *
 * Auto-fetches the Grenzabstand check's parcel GeoJSON (target parcel +
 * neighbors) from the public geo.admin.ch REST API, so the user no longer
 * has to paste it in by hand (`BaurechtCheckDialog.tsx`'s "automatisch
 * laden" button). Same live-verified endpoint the plan file documents:
 * `ch.kantone.cadastralwebmap-farbe`, a federal aggregation of every
 * canton's own cadastral WMS, reachable with plain CORS `fetch()` (no
 * server proxy needed, same as the swissALTI3D terrain calls).
 *
 * Geometry comes back already in LV95 (EPSG:2056) metres — no reprojection
 * needed for the parcel rings themselves. Only the search point (the
 * model's georeferenced anchor origin) needs a `reprojectPointToLv95` hop,
 * done by the caller (`BaurechtCheckDialog.tsx`) before calling in here.
 */

import { fetchParcelByEgrid, type EgridParcel } from './egrid-fetch';
import { buildParcelGeoJsonText, nurAngrenzende, queryParcelsInEnvelope, suchfeldUmParzelle } from '@pruefung/baurecht';

export {
  CADASTRAL_NEIGHBOR_BUFFER_M, ANGRENZEND_TOLERANZ_M, ringeGrenzenAn, nurAngrenzende, buildParcelGeoJsonText, fetchParcelGeoJsonText,
  suchfeldUmParzelle,
} from '@pruefung/baurecht';

export interface RawCadastralParcel {
  egrid?: string;
  label?: string;
  geometry: { type: string; coordinates: unknown };
}

/** The target parcel of an EGRID lookup in the shape of a cadastre result. */
export function rawParcelOfEgrid(p: EgridParcel): RawCadastralParcel {
  return {
    egrid: p.egrid,
    label: p.nummer ? (p.kanton ? `${p.kanton} ${p.nummer}` : p.nummer) : undefined,
    geometry: { type: 'Polygon', coordinates: [p.ring] },
  };
}

/**
 * The parcels for the check with the parcel of an EGRID as target (instead of the parcel under the model's
 * location): the EGRID names the parcel, the model's position is only compared with it afterwards (is the
 * building on it?). Throws German, user-facing messages.
 */
export async function fetchParcelGeoJsonTextForEgrid(egrid: string, bekannt?: EgridParcel): Promise<string> {
  const parcel = bekannt?.egrid === egrid ? bekannt : await fetchParcelByEgrid(egrid);
  const feld = suchfeldUmParzelle(parcel.ring);
  let candidates: RawCadastralParcel[];
  try {
    candidates = await queryParcelsInEnvelope(feld.e, feld.n, feld.halbM);
  } catch (err) {
    throw new Error(`geo.admin.ch nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`);
  }
  const neighbors = nurAngrenzende(rawParcelOfEgrid(parcel), candidates);
  if (neighbors.length === 0) {
    throw new Error(`Zur Parzelle ${egrid} wurden keine Nachbarparzellen gefunden (z. B. sehr grosse Parzelle, Strasse oder Gewässer). Grenzabstände können darum nicht geprüft werden.`);
  }
  return buildParcelGeoJsonText(rawParcelOfEgrid(parcel), neighbors);
}

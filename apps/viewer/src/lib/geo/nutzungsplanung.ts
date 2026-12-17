/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.K1 (D17): the code lives in the Prüfkern (pakete/baurecht/src/kontext/nutzungsplanung.ts, unchanged), so viewer and CLI
 * fetch the zone the same way; this module keeps the types and passes the functions on.
 *
 * Zones of a parcel from the cantonal land-use plan (GIS-ZH, ÖREB theme
 * «Grundnutzung», WFS `ogd-0156`): in which zone(s) the parcel lies, with what
 * share of its area, and the limits the zone carries as attributes (Vollgeschosse,
 * Ausnützungsziffer, Fassadenhöhe traufseitig) where the municipality has
 * entered them.
 *
 * Variants A/B/C take the zone from here: it tells the prompt which zone the
 * parcel is in, including the shares on a parcel that spans several zones. The
 * attributes are incomplete (no Grenzabstand, and not every municipality fills
 * every field), so they only add to the limits of the prompt where entered.
 *
 * Variant D takes zone, share and Grundbuchfläche from the ÖREB extract
 * (`oereb.ts`); this WFS result is then only the cross-check, and a difference
 * becomes a hint, never an abort.
 *
 * Only the Canton of Zurich is covered. Outside it the service returns nothing
 * and the result is `null`. The shares are computed by sampling the parcel on a
 * grid (about ±1.5 % of the area); geometry never enters the RDF graph.
 */

import type { Pt } from './grenzabstand-geometry';

export {
  NUTZUNGSPLAN_WFS_URL, NUTZUNGSPLAN_LAYER, NUTZUNGSPLAN_SOURCE_LABEL, ringArea, computeZoneShares, parseZoneFeatures, fetchZonesForRing,
  clearZoneCache, istBauzone, bauzonenAnteil, mainZone, zoneMatchesText,
} from '@pruefung/baurecht';

export interface ZoneLimits {
  /** Vollgeschosse (maximum). */
  vollgeschosse?: number;
  /** Ausnützungsziffer as a ratio (0.40 for 40 %). */
  ausnuetzungsziffer?: number;
  /** Fassadenhöhe traufseitig in metres. */
  fassadenHoeheTraufseitig?: number;
  /** Höchstzahl der Dachgeschosse (`dachgeschosse_max`). */
  dachgeschosse?: number;
  /** Höchstzahl der Attikageschosse (`attikageschosse`). */
  attikageschosse?: number;
  /** Anrechenbare Untergeschosse (`untergeschosse_max`), in Normalgeschossflächen; may be a fraction (0.5). */
  untergeschosse?: number;
}

export interface ZoneInfo {
  /** Municipal zone code, e.g. `W40`. */
  code: string;
  /** Municipal zone name, e.g. `Wohnzone W 40`. */
  bezeichnung: string;
  /** Cantonal category code, e.g. `W2`. */
  kategorie?: string;
  gemeinde?: string;
  /** BFS number of the municipality (`typ_bfsnr`). */
  bfs?: number;
  limits: ZoneLimits;
  /** Link to the legal document (BZO). */
  dokument?: string;
}

export interface ParcelZone extends ZoneInfo {
  /** Share of the parcel area in this zone, 0…1. */
  anteil: number;
  flaecheM2: number;
}

export interface ParcelZones {
  /** Zones the parcel touches, largest share first. */
  zonen: ParcelZone[];
  /** Area of the parcel from its geometry, m². */
  parzellenFlaecheM2: number;
}

/** A zone polygon as the WFS delivers it: GeoJSON rings, outer first. */
export interface ZoneFeature {
  info: ZoneInfo;
  polygons: Pt[][][];
}

export interface ZoneQueryOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  noCache?: boolean;
}

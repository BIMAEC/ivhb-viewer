/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.K1 (D17): der Code liegt im Prüfkern (pakete/baurecht/src/kontext/umgebung.ts, unverändert), gleich für Viewer und CLI;
 * hier bleiben die Typen, die Funktionen werden weitergereicht.
 *
 * TS.V4: Geodienste für den Prüfkern wie kontext_py (pakete/baurecht/test/kette/kontext_py.py im Repo pruefung). kontext_py liest
 * die Umgebungsdatei PARZELLE_<gemeinde>_umgebung.json; diese Datei schreiben
 *   - tools/gis/umgebung-wfs.js (D.6): WFS GIS-ZH OGDZHWFS, Kasten = eigene Liegenschaft ± 60 m, Liegenschaften, Bodenbedeckung,
 *     Strassenachsen; Strassengebiet = Anteil Bodenbedeckung «Strasse|Trottoir|Verkehrsinsel» auf dem 0.5-m-Raster ab 50 %;
 *   - tools/gis/abstandslinien_d8.py (D.8): die Abstandslinien-Ebenen im selben Kasten.
 * Die Umwandlung in WKT ist die von tools/dispatcher/messwerte_sparql.py (verkehrsbaulinien_, waldabstandslinien_,
 * gewaesserabstandslinien_, waldgrenzen_, strassengebiet_, av_bodenflaechen_aus_umgebung; av_gebaeude_aus_lauf).
 * Abgefragt wird genau dieser Dienst mit genau diesen Ebenen, ohne Zuschnitt (alle Objekte, die den Kasten berühren).
 * Anders als D.6: die eigene Liegenschaft kommt nicht über die EGRID, sondern als die Liegenschaft, die den Parzellenring des
 * Laufs enthält (der Kasten ist danach derselbe).
 */

import type { Geodienst, GeodienstSchluessel, EBENEN } from '@pruefung/baurecht';

export { WFS_GISZH, RAND_M, EBENEN, EBENE_NAME, wfsAbfrage, anteilStrasse, innererPunkt, umgebungHolen, avGebaeudeEintraege, nachbarnAusUmrissen } from '@pruefung/baurecht';
export type { NachbarAntwort } from '@pruefung/baurecht';

type Pt = readonly [number, number];
type Box = readonly [number, number, number, number];

export type Ebene = keyof typeof EBENEN;

export interface WfsFeature { geometry?: { type?: string; coordinates?: unknown } | null; properties?: Record<string, unknown> | null }

/** Eine GetFeature-Abfrage einer Ebene im Kasten; für Tests ersetzbar. */
export type WfsAbfrage = (ebene: Ebene, kasten: Box) => Promise<WfsFeature[]>;

export interface Nachbar { bezeichnung?: string; umriss: readonly Pt[] }

export interface Umgebung {
  geodienste: Partial<Record<GeodienstSchluessel, Geodienst[]>>;
  ohneWaldabstandslinie?: boolean;
  ohneGewaesserabstandslinie?: boolean;
  kasten?: Box;
  /** Geodienste, die ohne Bodenbedeckung blieben (auch nach der Wiederholung), je Schlüssel der Grund */
  leer?: Partial<Record<GeodienstSchluessel, string>>;
  /** API.1: Stand je Ebene (ok, Fehler, Zeitüberschreitung) */
  status?: import('@pruefung/baurecht').QuellenStatus[];
  fehler: string[];
}

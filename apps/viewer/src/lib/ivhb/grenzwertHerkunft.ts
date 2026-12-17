/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where the limit of a point of the feedback comes from. ALT.1/D42: with the Prüfkern it is the Soll of the run (e.g.
 * «Zonendatei Bassersdorf W2L 1.5», `baueIvhbAusPaket`); the reading of the viewer's own check (level, article, links per
 * Prüfgrösse) is gone with that check.
 */

export interface Dokumentlink {
  titel: string;
  url: string;
}

export interface Herkunft {
  /** E.g. «Zonendatei Bassersdorf W2L 1.5». */
  text: string;
  links: Dokumentlink[];
}

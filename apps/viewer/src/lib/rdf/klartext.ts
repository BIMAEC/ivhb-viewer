/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The verdict words of the feedback «Ergebnis nach IVHB» (panel and HTML/PDF export). ALT.1/D42: the plain-language view of
 * the viewer's own check (`baueKlartext`) is gone with that check; only the verdict type and its text remain.
 */

export type Urteil = 'ok' | 'verletzt' | 'knapp' | 'offen';

export const URTEIL_TEXT: Record<Urteil, string> = {
  ok: '✓ eingehalten',
  verletzt: '✗ nicht eingehalten',
  knapp: '≈ knapp, nicht entscheidbar',
  offen: '– kein Grenzwert',
};

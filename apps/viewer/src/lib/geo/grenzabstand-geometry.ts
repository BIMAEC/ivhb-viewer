/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Pure 2D geometry primitives for the Grenzabstand (boundary/setback distance) check.
 * TS.K1 (D17): the functions live in the Prüfkern (pakete/baurecht/src/kontext/geometrie2d.ts, unchanged), so viewer and CLI use the
 * same code; this module keeps the type and passes them on.
 */

export type Pt = [number, number];

export { closestPointOnSegment2D, pointSegmentDistance, pointSegmentOrthogonalDistance, ringToSegments } from '@pruefung/baurecht';

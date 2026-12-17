/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** TS.V4: eigene Datei, damit der Test ohne Comunica und Kern läuft (comunicaMessen.ts nutzt sie). */

/** module.exports eines CommonJS-Moduls: in Vite der Default-Export (geprüft 27.11. im Dev-Bündel: bei allen acht Modulen das ganze
 *  module.exports, die Marken der Angleichungen sitzen danach auf dieser Instanz; Errors.js seit TS.V4). Fehlt er, scheitert das Laden laut: ein
 *  Rückfall auf den Namensraum träfe nicht die Instanz von Comunica, und die Angleichungen wirkten still nicht. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function modul(ns: unknown, name: string): any {
  const d = (ns as { default?: unknown }).default;
  if (d === null || (typeof d !== 'object' && typeof d !== 'function')) throw new Error(`Comunica für das Messen: ${name} ohne module.exports (Default-Export)`);
  return d;
}

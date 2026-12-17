/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.K1 (D17): welche Zonendatei (Variante A, ontologie/zonen) zur Zone der Parzelle gehört. Der Schlüssel
 * ist der des Viewers (apps/viewer/src/lib/messweise/zonendatei.ts zonenSchluessel, zielbildPruefung.ts zielbildZonendatei):
 * Gemeinde und Zonencode ohne Akzente, klein, nur a-z, 0-9 und Punkt. Gemeinde und Code einer Datei stehen in ihr selbst
 * (rd:gemeinde, ivhb:zonenCode), so wie der Viewer sie in ZIELBILD_ZONEN führt.
 */

const norm = (s: string | undefined): string =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '');

/** The key of the file for a municipality and zone code, as the viewer knows them (GIS-ZH: `gemeinde`, `code`). */
export function zonenSchluessel(gemeinde: string | undefined, code: string | undefined): string {
  return `${norm(gemeinde)}|${norm(code)}`;
}

/** Gemeinde und Zonencode einer Zonendatei (erste Angabe von rd:gemeinde und ivhb:zonenCode). */
export function zoneDerDatei(text: string): { gemeinde?: string; code?: string } {
  return { gemeinde: /rd:gemeinde\s+"([^"]*)"/.exec(text)?.[1], code: /ivhb:zonenCode\s+"([^"]*)"/.exec(text)?.[1] };
}

/** Die Datei zu Gemeinde und Code aus `dateien` ([Gemeinde, Code, Text] oder Texte, deren Zone in ihnen steht); undefined ohne Treffer. */
export function zonendateiFuer(dateien: ReadonlyArray<readonly [string, string, string] | string>, gemeinde: string | undefined, code: string | undefined):
  { gemeinde: string; code: string; text: string } | undefined {
  if (!gemeinde || !code) return undefined;
  const k = zonenSchluessel(gemeinde, code);
  for (const d of dateien) {
    const [g, c, text] = typeof d === 'string' ? [zoneDerDatei(d).gemeinde, zoneDerDatei(d).code, d] : d;
    if (g && c && zonenSchluessel(g, c) === k) return { gemeinde: g, code: c, text };
  }
  return undefined;
}

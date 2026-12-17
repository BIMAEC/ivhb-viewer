/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.1 (David 11.12.2026): texts as the reader (and Atlas) gets them: no numbers of Seiten or Baukörper (they are the kern's own
 * counting, the 3D view shows the place), numbers with at most two decimals. Display only; the Prüfpaket stays as it is.
 */
const NR = String.raw`\d+(?: \(Baukörper \d+\))?`;
const LISTE = String.raw`${NR}(?:(?:, | und )(?:Seite )?${NR})*`;

export function ohneNummern(text: string): string {
  return text
    .replace(new RegExp(String.raw`\bSeiten ${LISTE}`, 'g'), 'Fassaden')
    .replace(new RegExp(String.raw`\b([Aa]n|[Bb]ei) Seite ${NR}`, 'g'), '$1 einer Fassade')
    .replace(new RegExp(String.raw`\bSeite ${NR}`, 'g'), 'Fassade')
    .replace(/ ?\(Baukörper \d+\)/g, '')
    .replace(/\bBaukörper \d+/g, 'Baukörper')
    // 9.708 → 9.71; not inside a longer chain of digits and dots, nor in a name
    .replace(/(?<![\w.,])(\d+)([.,])(\d{3,})(?![\w]|[.,]\d)/g, (_m, g: string, z: string, n: string) => Number(`${g}.${n}`).toFixed(2).replace('.', z));
}

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ATL.7 (David 16.12.: «mit Links, damit die Bauteile im 3D markiert werden»): the viewer links the names it knows in an
 * Atlas answer itself (`[Name](#fokus:Name)`), whatever links Atlas wrote or did not write.
 */
export interface FokusZiel { /** Fassadenseite («1:seite:4») */ seite?: string; guids?: string[] }

export const FOKUS = '#fokus:';

export function verlinke(text: string, ziele: ReadonlyMap<string, FokusZiel>): string {
  if (ziele.size === 0) return text;
  const frei = text.replace(/\[([^\]]*)\]\(#fokus:[^)]*\)/g, '$1');
  const namen = [...ziele.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return frei.replace(new RegExp(`(\\[[^\\]]*\\]\\([^)]*\\)|\`[^\`]*\`)|(?<![\\p{L}\\p{N}])(${namen})(?![\\p{L}\\p{N}])`, 'gu'),
    (alles, fertig: string | undefined, name: string | undefined) => (fertig || !name ? alles : `[${name}](${FOKUS}${encodeURIComponent(name)})`));
}

/** Facades as sent («Westfassade 2»); the name without number means the first of them. */
export function fassadenZiele(fassaden: ReadonlyMap<string, string> | undefined): Map<string, FokusZiel> {
  const ziele = new Map<string, FokusZiel>();
  for (const [seite, name] of fassaden ?? []) {
    ziele.set(name, { seite });
    const ohne = name.replace(/ \d+$/, '');
    if (!ziele.has(ohne)) ziele.set(ohne, { seite });
  }
  return ziele;
}

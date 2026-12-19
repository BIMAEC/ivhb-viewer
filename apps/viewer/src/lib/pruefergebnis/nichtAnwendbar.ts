/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** David 16.12.: «nicht anwendbar» steht nicht als eigene Liste, sondern je Abschnitt zusammengefasst (Panel und Bericht). */
import { massName } from '@/lib/ivhb/massNamen';
import { nichtAnwendbarSichtbar, zeilen, type Pruefergebnis } from './pruefergebnis';

/** Der Abschnitt der Gliederung (IVHB 4 bis 8, sonst 9) zu einem Mass. */
export function abschnittVon(mass: string): '4' | '5' | '6' | '7' | '8' | '9' {
  if (/abstand|baulinie|gewaesser|waldab/i.test(mass)) return '7';
  if (/ziffer/i.test(mass)) return '8';
  if (/geschoss.*zahl|kniestock|attika/i.test(mass)) return '6';
  if (/hoehe/i.test(mass)) return '5';
  if (/laenge|breite/i.test(mass)) return '4';
  return '9';
}

/** Der Grund des Kerns in Lesesprache, ohne «der Fokus liegt …». */
function grundText(grund: string): string {
  let m = /^ersetzt durch «(.+?)»/.exec(grund);
  if (m) return `ersetzt durch «${m[1]}»`;
  m = /^gilt nur in «(.+?)»/.exec(grund);
  if (m) return `gilt nur in «${m[1]}»`;
  m = /^gilt nicht in «(.+?)»/.exec(grund);
  if (m) return `gilt nicht in «${m[1]}»`;
  if (/Verkehrsbaulinie vor der Seite/.test(grund)) return 'Verkehrsbaulinie davor, dort gilt die Baulinie (§ 264 Abs. 1 PBG)';
  m = /^gilt nicht, wo «(.+?)»/.exec(grund);
  if (m) return `gilt nicht, wo «${m[1]}» zutrifft`;
  return grund.replace(/; der Fokus .*$/, '');
}

export interface NichtAnwendbar { abschnitt: string; titel: string; grund: string; anzahl: number; text: string }

/** Gleiche Prüfgrösse und gleicher Grund = eine Zeile mit Anzahl. */
export function nichtAnwendbarZeilen(p: Pruefergebnis): NichtAnwendbar[] {
  const gruppen = new Map<string, { mass: string; grund: string; fokus: string[] }>();
  const sichtbar = new Set(nichtAnwendbarSichtbar(p).map((z) => `${z.mass}|${z.fokus}`));
  for (const z of zeilen(p)) {
    if (z.urteil !== 'nicht anwendbar' || !sichtbar.has(`${z.mass}|${z.fokus}`)) continue;
    const grund = grundText(z.grund ?? ''), k = `${z.mass}|${grund}`;
    (gruppen.get(k) ?? gruppen.set(k, { mass: z.mass, grund, fokus: [] }).get(k)!).fokus.push(z.fokus);
  }
  return [...gruppen.values()].map(({ mass, grund, fokus }) => {
    const n = new Set(fokus).size;
    const wo = p.fokus[fokus[0]!]?.art === 'seite' ? `${n} ${n === 1 ? 'Fassade' : 'Fassaden'}`
      : /^lichteHoehe/.test(mass) ? `${n} ${n === 1 ? 'Raum' : 'Räume'}` : n > 1 ? `${n} Fälle` : '';
    const titel = massName(mass);
    return { abschnitt: abschnittVon(mass), titel, grund, anzahl: n, text: `${titel}: ${grund}${wo ? ` – ${wo}` : ''}` };
  });
}

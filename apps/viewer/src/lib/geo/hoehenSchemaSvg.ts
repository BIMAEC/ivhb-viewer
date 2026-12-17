/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Side view of the heights as SVG text: the building from the ground up with its storeys, the Gesamthöhe and the Fassadenhöhe
 * as marks against their limits, and the Kniestockhöhe at the floor of the Dachgeschoss. Green: limit kept, red: exceeded.
 * Heights are metres above the massgebendes Terrain; where the model cannot be tied to the terrain they are metres above the
 * model's ±0.00 (`bezug`).
 *
 * One drawing for two uses, as `planAlsSvg` is: the viewer (`HoehenSchema.tsx`, theme classes) and the export of the comparison
 * (fixed colours). A pure function of the data.
 */

const RED = '#ef4444';
const GREEN = '#22c55e';
const NEUTRAL = '#818cf8';

export interface HoehenMarke {
  ist: number;
  soll?: number;
  conforming?: boolean;
}

export interface HoehenschemaDaten {
  gesamt?: HoehenMarke;
  fassade?: HoehenMarke;
  /** Kniestockhöhe of a Dachgeschoss, drawn from `boden` (floor of that storey) upward. */
  kniestock?: HoehenMarke & { boden: number };
  /** Floors of the storeys, metres, bottom to top. */
  geschosse: { name: string; boden: number; art: string; zaehlt: boolean }[];
  bezug: 'terrain' | 'modell';
}

const BREITE = 460;
const HOEHE_PX = 300;
const RAND_OBEN = 14;
const RAND_UNTEN = 10;
const HAUS_X0 = 150;
const HAUS_X1 = 270;

/** The metres the drawing spans: lowest storey floor (or 0) up to the highest mark, plus a little air. */
export function schemaBereich(daten: HoehenschemaDaten): { min: number; max: number } {
  const oben = [daten.gesamt?.ist, daten.gesamt?.soll, daten.fassade?.ist, daten.fassade?.soll, ...daten.geschosse.map((g) => g.boden)].filter(
    (v): v is number => v !== undefined && Number.isFinite(v),
  );
  const unten = daten.geschosse.map((g) => g.boden);
  return { min: Math.min(0, ...unten) - 0.3, max: Math.max(1, ...oben) + 0.8 };
}

const farbe = (m: HoehenMarke): string => (m.conforming === undefined ? NEUTRAL : m.conforming ? GREEN : RED);
const meter = (v: number): string => `${v.toFixed(2)} m`;
const maskiere = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface HoehenSvgOptionen {
  /** `app`: theme classes of the viewer; `fest`: fixed colours for a stand-alone file. */
  darstellung?: 'app' | 'fest';
}

/** The height schema as SVG text; `''` where there is neither a Gesamthöhe nor a Fassadenhöhe. */
export function hoehenSchemaAlsSvg(daten: HoehenschemaDaten, optionen: HoehenSvgOptionen = {}): string {
  if (!daten.gesamt && !daten.fassade) return '';
  const fest = optionen.darstellung === 'fest';
  const { min, max } = schemaBereich(daten);
  const nutz = HOEHE_PX - RAND_OBEN - RAND_UNTEN;
  const y = (m: number) => RAND_OBEN + (max - m) * (nutz / (max - min));
  const dach = daten.gesamt?.ist ?? daten.fassade?.ist ?? 0;
  const boeden = [...daten.geschosse].sort((a, b) => a.boden - b.boden);

  const terrainLinie = fest ? 'stroke="#111827"' : 'class="stroke-foreground"';
  const terrainFlaeche = fest ? 'fill="#e5e7eb"' : 'class="fill-muted"';
  const grauText = fest ? 'fill="#6b7280"' : 'class="fill-muted-foreground"';
  const dunkelText = fest ? 'fill="#111827"' : 'class="fill-foreground"';

  const marke = (m: HoehenMarke, label: string, seite: 'links' | 'rechts'): string => {
    const c = farbe(m);
    const x0 = seite === 'links' ? 8 : HAUS_X1 + 6;
    const x1 = seite === 'links' ? HAUS_X0 - 6 : BREITE - 8;
    const anker = seite === 'links' ? 'start' : 'end';
    const xText = seite === 'links' ? x0 : x1;
    const teile: string[] = ['<g>'];
    if (m.soll !== undefined) {
      teile.push(
        `<line x1="${x0}" x2="${x1}" y1="${y(m.soll)}" y2="${y(m.soll)}" stroke="${c}" stroke-width="1.5" stroke-dasharray="5 3"/>`,
        `<text x="${xText}" y="${y(m.soll) - 4}" text-anchor="${anker}" font-size="10" fill="${c}">zulässig ${meter(m.soll)}</text>`,
      );
    }
    teile.push(
      `<line x1="${x0}" x2="${x1}" y1="${y(m.ist)}" y2="${y(m.ist)}" stroke="${c}" stroke-width="2.5"/>`,
      `<circle cx="${seite === 'links' ? x1 : x0}" cy="${y(m.ist)}" r="3" fill="${c}"/>`,
      `<text x="${xText}" y="${y(m.ist) + (m.soll !== undefined && m.soll > m.ist ? 13 : -4)}" text-anchor="${anker}" font-size="11" font-weight="600" fill="${c}">${maskiere(`${label} ${meter(m.ist)} ${m.conforming === undefined ? '' : m.conforming ? '✓' : '✗'}`)}</text>`,
      '</g>',
    );
    return teile.join('');
  };

  const teile: string[] = [];
  // terrain
  teile.push(
    `<line x1="0" x2="${BREITE}" y1="${y(0)}" y2="${y(0)}" ${terrainLinie} stroke-width="2"/>`,
    `<rect x="0" y="${y(0)}" width="${BREITE}" height="${Math.max(0, HOEHE_PX - y(0))}" ${terrainFlaeche} fill-opacity="0.5"/>`,
    `<text x="${BREITE / 2}" y="${y(0) + 12}" text-anchor="middle" font-size="10" ${grauText}>${daten.bezug === 'terrain' ? 'massgebendes Terrain' : '±0.00 des Modells (Terrain nicht bestimmbar)'}</text>`,
  );
  // building
  teile.push(
    `<rect x="${HAUS_X0}" y="${y(dach)}" width="${HAUS_X1 - HAUS_X0}" height="${Math.max(0, y(Math.min(0, boeden[0]?.boden ?? 0)) - y(dach))}" fill="${NEUTRAL}" fill-opacity="0.25" stroke="${NEUTRAL}" stroke-width="1.5"/>`,
  );
  for (const g of boeden) {
    teile.push(
      `<g><line x1="${HAUS_X0}" x2="${HAUS_X1}" y1="${y(g.boden)}" y2="${y(g.boden)}" stroke="${NEUTRAL}" stroke-width="1"/>` +
        `<text x="${(HAUS_X0 + HAUS_X1) / 2}" y="${y(g.boden) - 4}" text-anchor="middle" font-size="10" ${g.zaehlt ? dunkelText : grauText}>${maskiere(`${g.name} (${g.art}${g.zaehlt ? '' : ', kein Vollgeschoss'})`)}</text></g>`,
    );
  }
  // Kniestock: bracket at the floor of the Dachgeschoss
  const k = daten.kniestock;
  if (k) {
    const kf = farbe(k);
    teile.push(
      '<g>',
      `<line x1="${HAUS_X1 - 14}" x2="${HAUS_X1 - 14}" y1="${y(k.boden)}" y2="${y(k.boden + k.ist)}" stroke="${kf}" stroke-width="4"/>`,
    );
    if (k.soll !== undefined) {
      teile.push(`<line x1="${HAUS_X1 - 22}" x2="${HAUS_X1 - 6}" y1="${y(k.boden + k.soll)}" y2="${y(k.boden + k.soll)}" stroke="${kf}" stroke-width="1.5" stroke-dasharray="3 2"/>`);
    }
    teile.push(
      `<text x="${HAUS_X1 + 6}" y="${y(k.boden + k.ist / 2) + 3}" font-size="10" font-weight="600" fill="${kf}">${maskiere(`Kniestock ${meter(k.ist)}${k.soll !== undefined ? ` (≤ ${k.soll.toFixed(2)})` : ''}${k.conforming === undefined ? '' : k.conforming ? ' ✓' : ' ✗'}`)}</text>`,
      '</g>',
    );
  }
  if (daten.fassade) teile.push(marke(daten.fassade, 'Fassadenhöhe', 'links'));
  if (daten.gesamt) teile.push(marke(daten.gesamt, 'Gesamthöhe', 'rechts'));

  const rahmen = fest ? ' style="background:#ffffff;max-width:36rem;width:100%;height:auto"' : ' class="w-full max-w-xl rounded-md border bg-background"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BREITE} ${HOEHE_PX}"${rahmen} role="img" aria-label="Höhenschema">${teile.join('')}</svg>`;
}

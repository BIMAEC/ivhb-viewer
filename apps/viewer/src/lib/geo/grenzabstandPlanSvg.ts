/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Site plan of the Grenzabstand as SVG text: target parcel, the neighbours that touch it, the building footprint and one
 * measuring line per neighbour (green: limit kept, red: too small), each with its distance and limit. North is up.
 *
 * One drawing for two uses: the viewer (`GrenzabstandPlan.tsx`, theme classes of the app) and the export of the comparison
 * (fixed colours, so the file opens anywhere without a stylesheet). A pure function of the plan data, no React, no model.
 */

import type { Pt } from './grenzabstand-geometry';

const RED = '#ef4444';
const GREEN = '#22c55e';
const ORANGE = '#f97316';

export interface GrenzabstandPlanDaten {
  /** Building footprint (convex hull), LV95. */
  gebaeude: Pt[];
  /** Outline of the target parcel, LV95. */
  eigene: Pt[];
  nachbarn: { id: string; label: string; ring: Pt[] }[];
  linien: { neighborId: string; von: Pt; nach: Pt; laenge: number; soll: number; ok: boolean; haupt: boolean }[];
  /** Baulinien near the building (orange; red where the building reaches over them). */
  baulinien?: { punkte: Pt[]; verletzt: boolean; abstand: number; kategorie?: string }[];
}

const BREITE = 640;
/** Metres around the target parcel shown in the plan. */
const RAND_M = 8;
/** Vertices of a Baulinie this near (m) to the parcel and building widen the map. */
const BAULINIE_REICHWEITE_M = 25;
/** Colours of the lines by category; a violated one is red. Baulinie orange, forest violet, water cyan. */
const LINIENFARBE: Record<string, string> = {
  baulinie: ORANGE,
  wald: '#a855f7',
  waldgrenze: '#7e22ce',
  gewaesser: '#06b6d4',
  gewaesserraum: '#0891b2',
};

/** The part of the map shown: the target parcel (and what the lines reach) plus a margin. */
export function planAusschnitt(daten: GrenzabstandPlanDaten): { minE: number; maxE: number; minN: number; maxN: number } {
  const kern: Pt[] = [...daten.eigene, ...daten.gebaeude];
  const kernE = kern.map((p) => p[0]);
  const kernN = kern.map((p) => p[1]);
  const nah = (p: Pt) =>
    p[0] >= Math.min(...kernE) - BAULINIE_REICHWEITE_M &&
    p[0] <= Math.max(...kernE) + BAULINIE_REICHWEITE_M &&
    p[1] >= Math.min(...kernN) - BAULINIE_REICHWEITE_M &&
    p[1] <= Math.max(...kernN) + BAULINIE_REICHWEITE_M;
  const punkte: Pt[] = [
    ...kern,
    ...daten.linien.flatMap((l) => [l.von, l.nach]),
    ...(daten.baulinien ?? []).flatMap((b) => b.punkte.filter(nah)),
  ];
  const es = punkte.map((p) => p[0]);
  const ns = punkte.map((p) => p[1]);
  return { minE: Math.min(...es) - RAND_M, maxE: Math.max(...es) + RAND_M, minN: Math.min(...ns) - RAND_M, maxN: Math.max(...ns) + RAND_M };
}

function schwerpunkt(ring: Pt[]): Pt {
  return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
}

const maskiere = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface PlanSvgOptionen {
  /** `app`: theme classes of the viewer (dark mode follows the app); `fest`: fixed colours for a stand-alone file. */
  darstellung?: 'app' | 'fest';
  /** Id of the clip path; must differ between drawings that stand in one page. */
  clipId?: string;
}

/** The plan as SVG text; `''` where there is no footprint to draw. */
export function planAlsSvg(daten: GrenzabstandPlanDaten, optionen: PlanSvgOptionen = {}): string {
  if (daten.gebaeude.length < 3) return '';
  const fest = optionen.darstellung === 'fest';
  const clipId = optionen.clipId ?? 'grenzabstand-plan-clip';
  const a = planAusschnitt(daten);
  const massstab = BREITE / (a.maxE - a.minE);
  const hoehe = Math.max(80, (a.maxN - a.minN) * massstab);
  const x = (e: number) => (e - a.minE) * massstab;
  const y = (n: number) => (a.maxN - n) * massstab;
  const f1 = (v: number) => v.toFixed(1);
  const pfad = (ring: Pt[]) => `${ring.map((p, i) => `${i === 0 ? 'M' : 'L'}${f1(x(p[0]))},${f1(y(p[1]))}`).join(' ')} Z`;
  const innen = (p: Pt) => p[0] >= a.minE && p[0] <= a.maxE && p[1] >= a.minN && p[1] <= a.maxN;

  // Colours of what the theme decides: neighbours, own parcel, label text, halo of the label.
  const nachbarFlaeche = fest ? 'fill="#e5e7eb" stroke="#6b7280"' : 'class="fill-muted stroke-muted-foreground"';
  const nachbarText = fest ? 'fill="#6b7280"' : 'class="fill-muted-foreground"';
  const eigeneLinie = fest ? 'stroke="#111827"' : 'class="stroke-foreground"';
  const halo = fest ? '#ffffff' : 'var(--background, #fff)';

  const teile: string[] = [];
  teile.push(`<defs><clipPath id="${maskiere(clipId)}"><rect x="0" y="0" width="${BREITE}" height="${hoehe}"/></clipPath></defs>`);
  teile.push(`<g clip-path="url(#${maskiere(clipId)})">`);
  for (const nb of daten.nachbarn) {
    const mitte = schwerpunkt(nb.ring);
    teile.push(`<g><path d="${pfad(nb.ring)}" ${nachbarFlaeche} stroke-width="1" fill-opacity="0.5"/>`);
    if (innen(mitte)) teile.push(`<text x="${x(mitte[0])}" y="${y(mitte[1])}" text-anchor="middle" ${nachbarText} font-size="11">${maskiere(nb.label)}</text>`);
    teile.push('</g>');
  }
  for (const b of daten.baulinien ?? []) {
    const farbe = b.verletzt ? RED : (LINIENFARBE[b.kategorie ?? ''] ?? ORANGE);
    teile.push(
      `<polyline points="${b.punkte.map((p) => `${f1(x(p[0]))},${f1(y(p[1]))}`).join(' ')}" fill="none" stroke="${farbe}" stroke-width="${b.verletzt ? 3 : 2}" stroke-dasharray="10 4 2 4"/>`,
    );
  }
  if (daten.eigene.length >= 3) teile.push(`<path d="${pfad(daten.eigene)}" fill="none" ${eigeneLinie} stroke-width="2" stroke-dasharray="6 3"/>`);
  teile.push(`<path d="${pfad(daten.gebaeude)}" fill="#818cf8" fill-opacity="0.35" stroke="#818cf8" stroke-width="1.5"/>`);
  for (const l of daten.linien) {
    const farbe = l.ok ? GREEN : RED;
    const mx = (x(l.von[0]) + x(l.nach[0])) / 2;
    const my = (y(l.von[1]) + y(l.nach[1])) / 2;
    const text = `${l.haupt ? 'Hauptwohnseite ' : ''}${l.laenge.toFixed(2)} m ${l.ok ? `(≥ ${l.soll.toFixed(2)})` : `✗ (< ${l.soll.toFixed(2)})`}`;
    teile.push(
      `<g><line x1="${x(l.von[0])}" y1="${y(l.von[1])}" x2="${x(l.nach[0])}" y2="${y(l.nach[1])}" stroke="${farbe}" stroke-width="${l.ok ? 2 : 3}"/>` +
        `<circle cx="${x(l.von[0])}" cy="${y(l.von[1])}" r="3" fill="${farbe}"/><circle cx="${x(l.nach[0])}" cy="${y(l.nach[1])}" r="3" fill="${farbe}"/>` +
        `<text x="${mx}" y="${my - 4}" text-anchor="middle" font-size="12" font-weight="${l.ok ? 500 : 700}" fill="${farbe}" stroke="${halo}" stroke-width="3" paint-order="stroke">${maskiere(text)}</text></g>`,
    );
  }
  teile.push('</g>');

  const rahmen = fest ? ' style="background:#ffffff;max-width:100%;height:auto"' : ' class="w-full rounded-md border bg-background"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BREITE} ${hoehe.toFixed(0)}"${rahmen} role="img" aria-label="Lageplan Grenzabstand">${teile.join('')}</svg>`;
}

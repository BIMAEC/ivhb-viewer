/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.5 (David 15.12.2026): der Lageplan im Prüfbericht (HTML und PDF) als SVG, schwarz-weiss, ohne Titel im Bild. Gezeichnet werden
 * die Parzelle, die Baulinien, das Gebäude (Fassadenlinien) und die Abstände zu den Grenzen: eine Linie je Grenzteilstück (die Linien
 * des Kerns mit ihrem Wert, sonst die kürzeste, an der Baulinie gekappt), verletzte dick und gestrichelt, dazu der Streifen der
 * Hauptwohnseite. Nur Anzeige, keine Messung: alles kommt aus dem Prüfpaket und aus `grenzLinien.ts`.
 */

import type { IvhbKapitel, PunktMesslinie } from './ivhbGliederung';
import type { KernLauf } from '@/lib/baurecht-kern/paket';
import { kuerzesteGrenzLinien, type Pt } from '@/lib/baurecht-kern/grenzLinien';

export interface LageLinie { von: Pt; nach: Pt; text: string; verletzt: boolean; grau?: boolean }
export interface LageDaten {
  parzelle: Pt[];
  baulinien: Pt[][];
  fassaden: Array<{ von: Pt; nach: Pt }>;
  linien: LageLinie[];
  /** Streifen über die ganze Fassade (Hauptwohnseite): Ring, Text, verletzt */
  streifen: Array<{ ring: Pt[]; text: string; verletzt: boolean }>;
}

const z2 = (v: number) => v.toFixed(2).replace('.', ',');
const maskiere = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Die Daten des Lageplans aus dem Lauf des Kerns und der Gliederung; `undefined`, wo es keine Parzelle oder keine Fassade gibt. */
export function lageDaten(kapitel: readonly IvhbKapitel[], lauf: KernLauf | undefined): LageDaten | undefined {
  const parzelle = lauf?.parzelle as Pt[] | undefined;
  const seiten = lauf?.darstellung?.seiten ?? [];
  const fassaden = seiten.flatMap((s) => (s.von && s.nach ? [{ von: [s.von[0], s.von[1]] as Pt, nach: [s.nach[0], s.nach[1]] as Pt }] : []));
  if (!parzelle || parzelle.length < 3 || fassaden.length === 0) return undefined;
  const punkt = kapitel.flatMap((k) => k.punkte).find((p) => p.nr === '7.1');
  const kern: PunktMesslinie[] = punkt?.messlinien ?? [];
  const linien: LageLinie[] = kern.map((l) => ({
    von: [l.von[0]!, l.von[1]!], nach: [l.nach[0]!, l.nach[1]!], verletzt: !l.ok,
    text: `${z2(l.laenge)} m${l.soll !== undefined ? ` (min ${z2(l.soll)} m)` : ''}`,
  }));
  const kernPunkte = kern.flatMap((l) => [l.von, l.nach, ...(l.lotrecht ? [l.lotrecht.von, l.lotrecht.nach] : [])].map((q): Pt => [q[0]!, q[1]!]));
  const baulinien = (lauf?.baulinien ?? []) as Pt[][];
  for (const g of kuerzesteGrenzLinien(parzelle, fassaden, kernPunkte, baulinien)) {
    linien.push({ von: g.von, nach: g.nach, verletzt: false, grau: true, text: `${z2(g.laenge)} m${g.baulinie ? ' → Baulinie' : ''}` });
  }
  // Hauptwohnseite: Streifen mit der Tiefe des grossen Grundabstands (Soll der Linie dieser Seite)
  const alle = fassaden.flatMap((f) => [f.von, f.nach]);
  const mx = alle.reduce((a, q) => a + q[0] / alle.length, 0), my = alle.reduce((a, q) => a + q[1] / alle.length, 0);
  const streifen: LageDaten['streifen'] = [];
  for (const s of seiten) {
    if (!s.hauptwohnseite || !s.von || !s.nach) continue;
    const nr = s.fokus.match(/(\d+:seite:\d+)$/)?.[1];
    const u = nr ? kern.find((l) => l.fokus.endsWith(nr) && l.soll !== undefined) : undefined;
    if (!u) continue;
    const dx = s.nach[0] - s.von[0], dy = s.nach[1] - s.von[1], n = Math.hypot(dx, dy) || 1;
    let nx = -dy / n, ny = dx / n;
    if ((s.von[0] - mx) * nx + (s.von[1] - my) * ny < 0) { nx = -nx; ny = -ny; }
    const d = u.soll!;
    streifen.push({ ring: [[s.von[0], s.von[1]], [s.nach[0], s.nach[1]], [s.nach[0] + nx * d, s.nach[1] + ny * d], [s.von[0] + nx * d, s.von[1] + ny * d]], text: `Hauptwohnseite, grosser Grundabstand ${z2(d)} m`, verletzt: !u.ok });
  }
  return { parzelle, baulinien, fassaden, linien, streifen };
}

const BREITE = 640;

/** Der Lageplan als SVG-Text (schwarz-weiss, kein Titel). */
export function lageplanAlsSvg(d: LageDaten): string {
  // der Ausschnitt reicht um das Gebäude und seine Linien; die Parzelle wird am Rand abgeschnitten
  const pts: Pt[] = [...d.fassaden.flatMap((f) => [f.von, f.nach]), ...d.linien.flatMap((l) => [l.von, l.nach]), ...d.streifen.flatMap((s) => s.ring)];
  const rand = 5;
  const minE = Math.min(...pts.map((p) => p[0])) - rand, maxE = Math.max(...pts.map((p) => p[0])) + rand;
  const minN = Math.min(...pts.map((p) => p[1])) - rand, maxN = Math.max(...pts.map((p) => p[1])) + rand;
  const m = BREITE / (maxE - minE), hoehe = Math.max(160, Math.round((maxN - minN) * m));
  const x = (e: number) => ((e - minE) * m).toFixed(1), y = (n: number) => ((maxN - n) * m).toFixed(1);
  const ring = (r: readonly Pt[]) => r.map((p) => `${x(p[0])},${y(p[1])}`).join(' ');
  const t: string[] = [];
  t.push(`<rect width="${BREITE}" height="${hoehe}" fill="#fff"/>`);
  for (const s of d.streifen) t.push(`<polygon points="${ring(s.ring)}" fill="${s.verletzt ? '#bbb' : '#e5e5e5'}" stroke="#555" stroke-width="0.8" stroke-dasharray="2 2"/>`);
  t.push(`<polygon points="${ring(d.parzelle)}" fill="none" stroke="#000" stroke-width="1.6"/>`);
  for (const b of d.baulinien) t.push(`<polyline points="${ring(b)}" fill="none" stroke="#000" stroke-width="1.2" stroke-dasharray="10 3 2 3"/>`);
  // das Gebäude: die Fassadenlinien
  for (const f of d.fassaden) t.push(`<line x1="${x(f.von[0])}" y1="${y(f.von[1])}" x2="${x(f.nach[0])}" y2="${y(f.nach[1])}" stroke="#000" stroke-width="3.2" stroke-linecap="round"/>`);
  const marke = (p: Pt) => `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="2" fill="#000"/>`;
  const gesetzt: Array<[number, number]> = [];
  const versatz = (px: string, py: string) => { const a = Number(px), b = Number(py); const n = gesetzt.filter(([u, v]) => Math.abs(u - a) < 70 && Math.abs(v - b) < 12).length; gesetzt.push([a, b]); return n; };
  for (const l of d.linien) {
    const dash = l.verletzt ? ' stroke-dasharray="5 3"' : l.grau ? ' stroke-dasharray="1 3"' : '';
    t.push(`<line x1="${x(l.von[0])}" y1="${y(l.von[1])}" x2="${x(l.nach[0])}" y2="${y(l.nach[1])}" stroke="${l.grau ? '#777' : '#000'}" stroke-width="${l.verletzt ? 2.6 : 1.2}"${dash}/>${marke(l.von)}${marke(l.nach)}`);
    const mx = (l.von[0] + l.nach[0]) / 2, my = (l.von[1] + l.nach[1]) / 2;
    t.push(`<text x="${x(mx)}" y="${y(my)}" dy="${-3 - 11 * versatz(x(mx), y(my))}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="10" ${l.verletzt ? 'font-weight="bold" ' : ''}fill="${l.grau ? '#555' : '#000'}" stroke="#fff" stroke-width="3" paint-order="stroke">${maskiere(l.text)}</text>`);
  }
  for (const s of d.streifen) {
    const mx = s.ring.reduce((a, q) => a + q[0], 0) / 4, my = s.ring.reduce((a, q) => a + q[1], 0) / 4;
    t.push(`<text x="${x(mx)}" y="${y(my)}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="9" fill="#333">${maskiere(s.text)}</text>`);
  }
  // Legende (unten links)
  const ly = hoehe - 6;
  t.push(`<g font-family="Arial, Helvetica, sans-serif" font-size="9" fill="#000"><rect x="4" y="${ly - 44}" width="296" height="48" fill="#fff" stroke="#999" stroke-width="0.5"/>`
    + `<line x1="10" y1="${ly - 34}" x2="34" y2="${ly - 34}" stroke="#000" stroke-width="3.2"/><text x="42" y="${ly - 31}">Fassade des Gebäudes</text>`
    + `<polyline points="10,${ly - 22} 34,${ly - 22}" stroke="#000" stroke-width="1.6" fill="none"/><text x="42" y="${ly - 19}">Parzellengrenze</text>`
    + `<line x1="10" y1="${ly - 10}" x2="34" y2="${ly - 10}" stroke="#000" stroke-width="1.2" stroke-dasharray="10 3 2 3"/><text x="42" y="${ly - 7}">Baulinie</text>`
    + `<line x1="178" y1="${ly - 34}" x2="202" y2="${ly - 34}" stroke="#000" stroke-width="2.6" stroke-dasharray="5 3"/><text x="208" y="${ly - 31}">nicht eingehalten</text>`
    + `<line x1="178" y1="${ly - 22}" x2="202" y2="${ly - 22}" stroke="#777" stroke-width="1.2" stroke-dasharray="1 3"/><text x="208" y="${ly - 19}">nächster Abstand</text></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BREITE} ${hoehe}" width="${BREITE}" height="${hoehe}" role="img" aria-label="Lageplan mit den Abständen zu den Grenzen">${t.join('')}</svg>`;
}

/** Der Lageplan als PNG (Browser: Bild und Leinwand), für das PDF. */
export async function lageplanAlsPng(svg: string): Promise<{ daten: string; breite: number; hoehe: number } | undefined> {
  if (typeof document === 'undefined') return undefined;
  const b = Number(svg.match(/width="(\d+)"/)?.[1]), h = Number(svg.match(/height="(\d+)"/)?.[1]);
  const bild = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    await new Promise<void>((ok, nein) => { bild.onload = () => ok(); bild.onerror = () => nein(new Error('Lageplan nicht lesbar')); bild.src = url; });
    const c = document.createElement('canvas');
    c.width = Math.round(b * 1.5); c.height = Math.round(h * 1.5);
    const g = c.getContext('2d');
    if (!g) return undefined;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bild, 0, 0, c.width, c.height);
    return { daten: c.toDataURL('image/jpeg', 0.92), breite: b, hoehe: h };
  } finally { URL.revokeObjectURL(url); }
}

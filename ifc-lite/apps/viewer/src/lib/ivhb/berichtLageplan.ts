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
import { teilstueckIndex, type Pt } from '@/lib/baurecht-kern/grenzLinien';

export interface LageLinie { von: Pt; nach: Pt; text: string; verletzt: boolean; grau?: boolean; /** PDF.1: Abstand zu einem Nachbargebäude */ gebaeude?: boolean }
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

/** Die Daten des Lageplans aus dem Lauf des Kerns und der Gliederung; `undefined`, wo es keine Parzelle oder keine Fassade gibt.
 *  PDF.1 K11 (David 16.12.: «viel zu komplex für D»): nur Parzelle, Gebäudeumrisse, Baulinien, je Grenze die eine Linie des
 *  Grenzabstand-Urteils und höchstens den massgebenden Gebäudeabstand; keine «nächster Abstand»-Linien, keine Ecken, kein Streifen. */
export function lageDaten(kapitel: readonly IvhbKapitel[], lauf: KernLauf | undefined): LageDaten | undefined {
  const parzelle = lauf?.parzelle as Pt[] | undefined;
  const seiten = lauf?.darstellung?.seiten ?? [];
  const fassaden = seiten.flatMap((s) => (s.von && s.nach ? [{ von: [s.von[0], s.von[1]] as Pt, nach: [s.nach[0], s.nach[1]] as Pt }] : []));
  if (!parzelle || parzelle.length < 3 || fassaden.length === 0) return undefined;
  const allePunkte = kapitel.flatMap((k) => k.punkte);
  const text = (l: PunktMesslinie, vor = '') => `${vor}${z2(l.laenge)} m${l.soll !== undefined ? ` (min ${z2(l.soll)} m)` : ''}`;
  const rang = (l: PunktMesslinie) => (l.ok ? 1 : 0) * 1e6 + l.laenge;   // eine verletzte zuerst, sonst die kürzeste
  // je Grenze genau eine Linie (der Kern liefert seit KRZ.2/ECK.2 eine; doppelte an derselben Grenze fallen weg)
  const jeGrenze = new Map<string, PunktMesslinie>();
  for (const l of allePunkte.find((p) => p.nr === '7.1')?.messlinien ?? []) {
    const i = teilstueckIndex(parzelle, [l.von[0]!, l.von[1]!], [l.nach[0]!, l.nach[1]!]);
    const k = i < 0 ? `ohne ${l.fokus}` : String(i);
    const da = jeGrenze.get(k);
    if (!da || rang(l) < rang(da)) jeGrenze.set(k, l);
  }
  const linien: LageLinie[] = [...jeGrenze.values()].map((l) => ({ von: [l.von[0]!, l.von[1]!], nach: [l.nach[0]!, l.nach[1]!], verletzt: !l.ok, text: text(l) }));
  // höchstens der massgebende Gebäudeabstand
  const ga = [...(allePunkte.find((p) => p.titel === 'Gebäudeabstand')?.messlinien ?? [])].sort((x, y) => rang(x) - rang(y))[0];
  if (ga) linien.push({ von: [ga.von[0]!, ga.von[1]!], nach: [ga.nach[0]!, ga.nach[1]!], verletzt: !ga.ok, gebaeude: true, text: text(ga, 'Gebäudeabstand ') });
  const baulinien = (lauf?.baulinien ?? []) as Pt[][];
  return { parzelle, baulinien, fassaden, linien, streifen: [] };
}

const BREITE = 640;
const SCHRIFT = 'font-family="Arial, Helvetica, sans-serif"';

/** Der Lageplan als SVG-Text (schwarz-weiss, kein Titel). Beschriftungen ohne Überlappung; wo keine Stelle frei ist, eine Nummer an
 *  der Linie und der Wert in der Liste unter dem Plan. */
export function lageplanAlsSvg(d: LageDaten): string {
  const pts: Pt[] = [...d.fassaden.flatMap((f) => [f.von, f.nach]), ...d.linien.flatMap((l) => [l.von, l.nach]), ...d.streifen.flatMap((s) => s.ring)];
  // die ganze Parzelle, wo sie nicht viel grösser ist als das Gebäude mit seinen Linien
  const spanne = (q: Pt[]) => Math.hypot(Math.max(...q.map((p) => p[0])) - Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1])) - Math.min(...q.map((p) => p[1])));
  if (spanne(d.parzelle) < Math.max(120, 2.5 * spanne(pts))) pts.push(...d.parzelle);
  const rand = 5;
  const minE = Math.min(...pts.map((p) => p[0])) - rand, maxE = Math.max(...pts.map((p) => p[0])) + rand;
  const minN = Math.min(...pts.map((p) => p[1])) - rand, maxN = Math.max(...pts.map((p) => p[1])) + rand;
  const m = BREITE / (maxE - minE), plan = Math.max(200, Math.round((maxN - minN) * m));
  const x = (e: number) => ((e - minE) * m).toFixed(1), y = (n: number) => ((maxN - n) * m).toFixed(1);
  const ring = (r: readonly Pt[]) => r.map((p) => `${x(p[0])},${y(p[1])}`).join(' ');
  const t: string[] = [];
  t.push(`<polygon points="${ring(d.parzelle)}" fill="none" stroke="#000" stroke-width="1.6"/>`);
  for (const b of d.baulinien) t.push(`<polyline points="${ring(b)}" fill="none" stroke="#000" stroke-width="1.2" stroke-dasharray="10 3 2 3"/>`);
  for (const f of d.fassaden) t.push(`<line x1="${x(f.von[0])}" y1="${y(f.von[1])}" x2="${x(f.nach[0])}" y2="${y(f.nach[1])}" stroke="#000" stroke-width="3.2" stroke-linecap="round"/>`);
  const marke = (p: Pt) => `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="2" fill="#000"/>`;
  // freie Stellen: die Legende unten links ist belegt
  const belegt: Array<[number, number, number, number]> = [[0, plan - 60, 410, 60]];
  const frei = (r: [number, number, number, number]) => r[0] >= 1 && r[1] >= 1 && r[0] + r[2] <= BREITE - 1 && r[1] + r[3] <= plan - 1
    && belegt.every((q) => r[0] > q[0] + q[2] || q[0] > r[0] + r[2] || r[1] > q[1] + q[3] || q[1] > r[1] + r[3]);
  const stelle = (x1: number, y1: number, x2: number, y2: number, b: number, h: number): [number, number] | undefined => {
    const lx = x2 - x1, ly = y2 - y1, ln = Math.hypot(lx, ly) || 1, qx = -ly / ln, qy = lx / ln;
    for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      for (const q of [0, 14, -14, 28, -28, 42, -42]) {
        const cx = x1 + lx * f + qx * q, cy = y1 + ly * f + qy * q;
        if (frei([cx - b / 2, cy - h / 2, b, h])) return [cx, cy];
      }
    }
    return undefined;
  };
  // zuerst alle Linien, damit keine Beschriftung eine spätere Linie verdeckt; dann die Beschriftungen
  for (const l of d.linien) {
    const dash = l.verletzt ? ' stroke-dasharray="5 3"' : l.gebaeude ? ' stroke-dasharray="8 2 2 2"' : '';
    t.push(`<line x1="${x(l.von[0])}" y1="${y(l.von[1])}" x2="${x(l.nach[0])}" y2="${y(l.nach[1])}" stroke="#000" stroke-width="${l.verletzt ? 2.6 : 1.2}"${dash}/>${marke(l.von)}${marke(l.nach)}`);
  }
  const etiketten: string[] = [];
  const liste: Array<{ nr: number; text: string; verletzt: boolean }> = [];
  for (const l of d.linien) {
    const x1 = Number(x(l.von[0])), y1 = Number(y(l.von[1])), x2 = Number(x(l.nach[0])), y2 = Number(y(l.nach[1]));
    const b = l.text.length * 7.3 + 8, h = 17;
    const ganz = stelle(x1, y1, x2, y2, b, h);
    const fett = l.verletzt ? 'font-weight="bold" ' : '';
    if (ganz) {
      const [cx, cy] = ganz;
      belegt.push([cx - b / 2, cy - h / 2, b, h]);
      etiketten.push(`<rect x="${(cx - b / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${b.toFixed(1)}" height="${h}" fill="#fff" stroke="${l.verletzt ? '#000' : 'none'}" stroke-width="0.6"/>`
        + `<text x="${cx.toFixed(1)}" y="${(cy + 4.6).toFixed(1)}" text-anchor="middle" ${SCHRIFT} font-size="13" ${fett}fill="#000">${maskiere(l.text)}</text>`);
      continue;
    }
    // kein Platz: Nummer an der Linie, Wert in der Liste
    const nr = liste.length + 1;
    liste.push({ nr, text: l.text, verletzt: l.verletzt });
    const [cx, cy] = stelle(x1, y1, x2, y2, 18, 17) ?? [x1 + (x2 - x1) / 2, y1 + (y2 - y1) / 2];
    belegt.push([cx - 9, cy - 8.5, 18, 17]);
    etiketten.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8.5" fill="#fff" stroke="#000" stroke-width="0.8"/>`
      + `<text x="${cx.toFixed(1)}" y="${(cy + 4.3).toFixed(1)}" text-anchor="middle" ${SCHRIFT} font-size="12" ${fett}fill="#000">${nr}</text>`);
  }
  t.push(...etiketten);
  // Legende (unten links im Plan)
  const ly = plan - 6, zl = (i: number) => ly - 34 + i * 17;
  const eintrag = (sx: number, i: number, linie: string, text: string) => `<line x1="${sx}" y1="${zl(i) - 4}" x2="${sx + 26}" y2="${zl(i) - 4}" ${linie}/><text x="${sx + 32}" y="${zl(i)}">${text}</text>`;
  t.push(`<g ${SCHRIFT} font-size="12" fill="#000"><rect x="4" y="${ly - 50}" width="400" height="54" fill="#fff" stroke="#999" stroke-width="0.5"/>`
    + eintrag(10, 0, 'stroke="#000" stroke-width="3.2"', 'Fassade des Gebäudes')
    + eintrag(10, 1, 'stroke="#000" stroke-width="1.6"', 'Parzellengrenze')
    + eintrag(10, 2, 'stroke="#000" stroke-width="1.2" stroke-dasharray="10 3 2 3"', 'Baulinie')
    + eintrag(210, 0, 'stroke="#000" stroke-width="1.2"', 'Grenzabstand')
    + eintrag(210, 1, 'stroke="#000" stroke-width="2.6" stroke-dasharray="5 3"', 'nicht eingehalten')
    + eintrag(210, 2, 'stroke="#000" stroke-width="1.2" stroke-dasharray="8 2 2 2"', 'Gebäudeabstand') + '</g>');
  // die Werte ohne Platz im Plan als Liste darunter
  const zeile = 18, hoehe = plan + (liste.length ? 10 + liste.length * zeile : 0);
  // der Plan bleibt in seinem Feld (Baulinien und Parzelle reichen sonst in die Liste)
  const imPlan = `<defs><clipPath id="lageplan-feld"><rect width="${BREITE}" height="${plan}"/></clipPath></defs><g clip-path="url(#lageplan-feld)">${t.splice(0).join('')}</g>`;
  t.push(imPlan);
  liste.forEach((e, i) => t.push(`<text x="8" y="${plan + 10 + (i + 1) * zeile - 5}" ${SCHRIFT} font-size="13" ${e.verletzt ? 'font-weight="bold" ' : ''}fill="#000">${e.nr}: ${maskiere(e.text)}</text>`));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BREITE} ${hoehe}" width="${BREITE}" height="${hoehe}" role="img" aria-label="Lageplan mit den Abständen zu den Grenzen"><rect width="${BREITE}" height="${hoehe}" fill="#fff"/>${t.join('')}</svg>`;
}

/** Ein SVG (Lageplan, Schnitt, Skizze, Logo) als Bild (Browser: Bild und Leinwand, JPEG auf weiss), für das PDF. */
export async function svgAlsPng(svg: string): Promise<{ daten: string; breite: number; hoehe: number } | undefined> {
  if (typeof document === 'undefined') return undefined;
  const b = Number(svg.match(/width="([\d.]+)"/)?.[1]), h = Number(svg.match(/height="([\d.]+)"/)?.[1]);
  const bild = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    await new Promise<void>((ok, nein) => { bild.onload = () => ok(); bild.onerror = () => nein(new Error('Lageplan nicht lesbar')); bild.src = url; });
    const c = document.createElement('canvas');
    c.width = Math.round(b * 2); c.height = Math.round(h * 2);
    const g = c.getContext('2d');
    if (!g) return undefined;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bild, 0, 0, c.width, c.height);
    return { daten: c.toDataURL('image/jpeg', 0.92), breite: b, hoehe: h };
  } finally { URL.revokeObjectURL(url); }
}

/** UI.5: der frühere Name. */
export const lageplanAlsPng = svgAlsPng;

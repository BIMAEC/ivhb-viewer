/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DAR.2b: the lines, areas and Seiten of the kern in the viewer, once their points are in viewer space (IvhbRueckmeldung,
 * `zeigeKernLinien`). Points the kern gave a height keep it; points without one lie on the terrain (kernGelaende.ts), and where
 * there is none on ±0.00 (`y`). Kept apart from the drawing, so it can be tested and done again when the terrain changes.
 */

import { ohneNummern } from '../pruefergebnis/klartext';
import type { KernFlaeche, KernOrt } from './darstellung';
import { gelaendeY, type KernGelaende } from './kernGelaende';

export type Punkt3 = { x: number; y: number; z: number };
/** A point in viewer space; `y` only where the kern gave a height. */
export type ViewerPunkt = { x: number; z: number; y?: number };

export interface KernLinieRoh { fokus: string; laenge: number; soll?: number; op?: 'max' | 'min'; ok: boolean; text?: string; /** LEN.2: hervorgehobene Seite des Rechtecks */ dick?: true; duenn?: true; farbe?: string; /** DAR.8: no Urteil: grey */ zustand?: string; /** UI.26: lotrechte Messung der Seite (Grenzabstand), gezeichnet, wo die Linie des Urteils mit der einer anderen zusammenfällt */ lotrecht?: { von: ViewerPunkt; bis: ViewerPunkt; laenge: number } }

/** The points of a Prüfpunkt in viewer space (reprojection done; points that could not be reprojected are left out). */
export interface VorbereiteteLinien {
  linien: Array<{ von: ViewerPunkt; bis: ViewerPunkt; l: KernLinieRoh }>;
  flaechen: Array<{ ringe: ViewerPunkt[][]; f: Pick<KernFlaeche, 'wert' | 'einheit' | 'flaeche' | 'zustand' | 'koerper' | 'deckRinge'> & { ok: boolean; mass?: string; farbe?: string; satt?: true; text?: string } }>;
  /** UI.4: Streifen des grossen Grundabstands über die ganze Fassade der Hauptwohnseite (Rechteck, senkrecht zur Fassade) */
  streifen?: Array<{ ring: ViewerPunkt[]; text: string; ok: boolean; key: string; /** LEN.2: dünner Umriss */ duenn?: true; dick?: true; farbe?: string }>;
  orte: Array<{ von: ViewerPunkt; bis: ViewerPunkt; o: Pick<KernOrt, 'fokus' | 'seite'> & { ok: boolean; text: string; zustand?: string } }>;
}

/** David 16.12.: die Fläche im Gewässerraum blau wie Wasser; das Urteil steht rot in der Zeile. */
const WASSER_FARBE = '#2563eb';

/** One drawn item, as the 3D labels of IvhbRueckmeldung take it. */
export interface GelegteLinie {
  dick?: true; duenn?: true; satt?: true; textFarbe?: string;
  key: string; von: Punkt3; bis: Punkt3; mass: number; verletzt: boolean;
  soll?: number; op?: 'max' | 'min'; text?: string; einheit?: string; ringe?: Punkt3[][]; nurText?: boolean; gestrichelt?: boolean;
  /** DAR.4: shown before the value, for lines that lie on one another (the Seite of each Urteil). */
  name?: string;
  /** DAR.7: own colour (grey for a Seite without Urteil, `ZUSTAND_FARBE`). */
  farbe?: string;
  /** DAR.9: a body (Deckfläche and Terrainschnitt): its rings filled as one (nonzero), not with holes (evenodd). */
  koerper?: true;
  /** UI.26: Fokusse der Urteile, deren deckungsgleiche Linie nicht noch einmal gezeichnet ist (ein Klick auf ihre Seite hebt diese Linie hervor). */
  auch?: string[];
}

/** DAR.7: the colour of what has no Urteil (Zustand, R3): grey, the label dark on it. */
export const ZUSTAND_FARBE = '#9ca3af';

export interface GelegteKernLinien {
  liste: GelegteLinie[];
  nLinien: number; nFlaechen: number; nOrte: number;
  /** points without a height: on the terrain, on ±0.00 */
  aufGelaende: number; aufNull: number;
}

/** DAR.4: two lines are the same when their ends lie within this (m), in either direction. */
export const GLEICHE_LINIE_M = 0.01;
const gleichePunkte = (p: ViewerPunkt, q: ViewerPunkt) => Math.abs(p.x - q.x) <= GLEICHE_LINIE_M && Math.abs(p.z - q.z) <= GLEICHE_LINIE_M && Math.abs((p.y ?? 0) - (q.y ?? 0)) <= GLEICHE_LINIE_M;
const gleicheLinie = (a: { von: ViewerPunkt; bis: ViewerPunkt }, b: { von: ViewerPunkt; bis: ViewerPunkt }) =>
  (gleichePunkte(a.von, b.von) && gleichePunkte(a.bis, b.bis)) || (gleichePunkte(a.von, b.bis) && gleichePunkte(a.bis, b.von));
/** DAR.4: the name of the fokus of a line («1:seite:2» → «Seite 2»), the fokus itself if it is no Seite. */
export const fokusName = (fokus: string) => { const m = /(?:^|:)seite:(\d+)$/.exec(fokus); return m ? `Seite ${m[1]}` : fokus; };
const zahlText = (v: number) => v.toFixed(1).replace('.', ',');
/**
 * DAR.4: the label of a Teil of the Bauvolumen, as the kern wrote it (nothing computed here). DAR.9 (David 04.12.: «ich möchte
 * einfach das volumen eingefärbt sehen, keine grundfläche/höhe»): only the Volumen; the Grundriss of the Teil is the coloured area.
 */
export const teilText = (f: Pick<KernFlaeche, 'wert' | 'einheit' | 'flaeche'>): string | undefined =>
  f.einheit === 'm³' && f.wert !== undefined ? `Volumen ${zahlText(f.wert)} m³` : undefined;

/** Fläche der Dachaufbauten: Der Kern gibt sie als Grundriss ohne Höhe. Ohne Höhe läge sie auf dem Gelände vor der Fassade; sie
 *  liegt darum knapp über dem höchsten Punkt der Bauteile über ihrem Grundriss (Rechteck um die Ringe, Viewer-Koordinaten, y oben). */
export const istDachaufbauFlaeche = (mass: string) => /(dachaufbautenAnteil|flachdachAufbautenAnteil)$/.test(mass);
export function hebeAufBauteile(
  ringe: ViewerPunkt[][],
  meshes: ReadonlyArray<{ ifcType?: string; positions: ArrayLike<number>; origin?: ArrayLike<number> }>,
  ohne: ReadonlySet<string> = new Set(),
  heben = 0.05,
): ViewerPunkt[][] {
  const alle = ringe.flat();
  if (alle.length === 0 || alle.some((q) => q.y !== undefined)) return ringe;
  const x0 = Math.min(...alle.map((q) => q.x)), x1 = Math.max(...alle.map((q) => q.x));
  const z0 = Math.min(...alle.map((q) => q.z)), z1 = Math.max(...alle.map((q) => q.z));
  let oben = -Infinity;
  for (const m of meshes) {
    if (m.ifcType && ohne.has(m.ifcType)) continue;
    const o = m.origin ?? [0, 0, 0];
    for (let i = 0; i + 2 < m.positions.length; i += 3) {
      const x = m.positions[i] + o[0], y = m.positions[i + 1] + o[1], z = m.positions[i + 2] + o[2];
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && y > oben) oben = y;
    }
  }
  if (!Number.isFinite(oben)) return ringe;
  return ringe.map((r) => r.map((q) => ({ x: q.x, y: oben + heben, z: q.z })));
}

/**
 * DAR.9: the columns of a body: for each ring of the Deckfläche its points and the same points down at the height of the nearest
 * point of the Terrainschnitt (both as the kern wrote them). The picture draws the outline (convex hull) of each column, so that
 * together they fill the body. Only drawn, nothing measured.
 */
export function saeulen(deck: Punkt3[][], boden: Punkt3[][]): Punkt3[][] {
  const fach = new Map<string, Punkt3[]>();
  const schl = (x: number, z: number) => `${Math.round(x)}|${Math.round(z)}`;
  for (const q of boden.flat()) { const k = schl(q.x, q.z); (fach.get(k) ?? fach.set(k, []).get(k)!).push(q); }
  const unten = (p: Punkt3): Punkt3 => {
    let best: Punkt3 | undefined, d = Infinity;
    for (let r = 1; r <= 64 && !best; r *= 2) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const q of fach.get(schl(p.x + i, p.z + j)) ?? []) {
        const e = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
        if (e < d) { d = e; best = q; }
      }
    }
    return { x: p.x, y: best?.y ?? p.y, z: p.z };
  };
  return deck.map((ring) => { const oben = ring.slice(0, -1); return [...oben, ...oben.map(unten)]; });
}

/** Lays the points: with a height as they are, without one on the terrain, else on `y` (±0.00 + 5 cm). */
export function legeKernLinien(v: VorbereiteteLinien, art: string, gelaende: KernGelaende | undefined, y: number): GelegteKernLinien {
  let aufGelaende = 0, aufNull = 0;
  const lege = (q: ViewerPunkt): Punkt3 => {
    if (q.y !== undefined) return { x: q.x, y: q.y, z: q.z };
    const g = gelaendeY(gelaende, q.x, q.z);
    if (g === undefined) aufNull++; else aufGelaende++;
    return { x: q.x, y: g ?? y, z: q.z };
  };
  const liste: GelegteLinie[] = [];
  const gezeichnet = new Map<number, GelegteLinie>();
  /** nur, wenn sie mehr als 30° von der Urteilslinie abweicht (sonst endet sie an derselben Grenze, die Urteilslinie gilt) */
  const lotLinie = (l: KernLinieRoh, von: ViewerPunkt, bis: ViewerPunkt) => {
    if (!l.lotrecht) return;
    const a = [bis.x - von.x, bis.z - von.z], b = [l.lotrecht.bis.x - l.lotrecht.von.x, l.lotrecht.bis.z - l.lotrecht.von.z];
    const cos = (a[0]! * b[0]! + a[1]! * b[1]!) / ((Math.hypot(a[0]!, a[1]!) * Math.hypot(b[0]!, b[1]!)) || 1);
    if (Math.acos(Math.min(1, Math.max(-1, cos))) * (180 / Math.PI) <= 30) return;
    const verletzt = l.soll !== undefined && l.op !== 'max' ? l.lotrecht.laenge < l.soll : !l.ok;
    liste.push({ key: `${art}-${liste.length}-${l.fokus}`, von: lege(l.lotrecht.von), bis: lege(l.lotrecht.bis), mass: l.lotrecht.laenge, ...(l.soll !== undefined ? { soll: l.soll } : {}), ...(l.op ? { op: l.op } : {}), verletzt });
  };
  for (const [i, { von, bis, l }] of v.linien.entries()) {
    // UI.26 (David 12.12.): beim Grenzabstand eine Linie, die auf einer früheren liegt (zwei Seiten von derselben Ecke, bis 1 cm), nur einmal
    // Jede Seite mit Urteil behält ihre Linie zur Grenze vor ihr: fällt ihre Urteilslinie mit einer anderen zusammen, kommt ihre lotrechte Linie dazu
    if (art === 'grenzabstand' && !l.zustand) {
      const frueher = v.linien.slice(0, i).findIndex((x) => !x.l.zustand && gleicheLinie(x, { von, bis }));
      const zusammen = frueher >= 0 || v.linien.slice(i + 1).some((x) => !x.l.zustand && gleicheLinie(x, { von, bis }));
      if (frueher >= 0) { const g = gezeichnet.get(frueher); if (g) g.auch = [...(g.auch ?? []), l.fokus]; lotLinie(l, von, bis); continue; }
      if (zusammen) { const n0 = liste.length; liste.push({ key: `${art}-${liste.length}-${l.fokus}`, von: lege(von), bis: lege(bis), mass: l.laenge, ...(l.soll !== undefined ? { soll: l.soll } : {}), ...(l.op ? { op: l.op } : {}), ...(l.text !== undefined ? { text: ohneNummern(l.text) } : {}), verletzt: !l.ok }); gezeichnet.set(i, liste[n0]!); lotLinie(l, von, bis); continue; }
    }
    liste.push({ key: `${art}-${liste.length}-${l.fokus}`, von: lege(von), bis: lege(bis), mass: l.laenge, ...(l.soll !== undefined ? { soll: l.soll } : {}), ...(l.op ? { op: l.op } : {}), ...(l.text !== undefined ? { text: ohneNummern(l.text) } : {}), verletzt: !l.ok, ...(l.dick ? { dick: true as const, textFarbe: 'white' } : {}), ...(l.duenn ? { duenn: true as const } : {}), ...(l.farbe ? { farbe: l.farbe } : {}), ...(l.zustand ? { farbe: ZUSTAND_FARBE } : {}) });
    gezeichnet.set(i, liste[liste.length - 1]!);
  }
  const nLinien = liste.length;
  for (const { ringe: roh, f } of v.flaechen) {
    if ((roh[0]?.length ?? 0) < 3) continue;
    const gelegt = roh.map((r) => r.map(lege));
    // DAR.9: a body is drawn as the columns under its Deckfläche (see saeulen)
    const ringe = f.koerper && f.deckRinge ? saeulen(gelegt.slice(0, f.deckRinge), gelegt.slice(f.deckRinge)) : gelegt;
    // DAR.9: a body has its label in the middle of all its points
    const aussen = f.koerper ? ringe.flat() : ringe[0];
    // the label at the middle of the outer ring, at its mean height (on a slope between the lowest and highest point)
    const mitte = aussen.reduce((s, q) => ({ x: s.x + q.x / aussen.length, y: s.y + q.y / aussen.length, z: s.z + q.z / aussen.length }), { x: 0, y: 0, z: 0 });
    // DAR.8: an area of a Zustand «nicht geregelt»: grey, the Zustand before the value
    const ng = f.zustand && f.wert !== undefined ? `nicht geregelt: ${teilText(f) ?? `${zahlText(f.wert)} ${f.einheit}`}` : undefined;
    liste.push({ key: `flaeche-${liste.length}`, von: mitte, bis: mitte, ringe, mass: f.wert ?? 0, einheit: f.einheit, ...(f.text !== undefined ? { text: f.text } : ng ? { text: ng } : f.wert === undefined ? { text: '' } : teilText(f) ? { text: teilText(f) } : {}), verletzt: !f.ok, nurText: true, ...(f.farbe ? { farbe: f.farbe } : f.zustand ? { farbe: ZUSTAND_FARBE } : f.mass === 'gewaesserraumUeberschneidung' ? { farbe: WASSER_FARBE } : {}), ...(f.koerper ? { koerper: true as const } : {}), ...(f.satt || /^grenzAbstand/.test(f.mass ?? '') ? { satt: true as const } : {}), ...(art === 'laenge' || art === 'breite' ? { kante: true as const } : {}) });
  }
  for (const s of v.streifen ?? []) {
    const ring = s.ring.map(lege);
    const mitte = ring.reduce((m, q) => ({ x: m.x + q.x / ring.length, y: m.y + q.y / ring.length, z: m.z + q.z / ring.length }), { x: 0, y: 0, z: 0 });
    liste.push({ key: `streifen-${s.key}`, von: mitte, bis: mitte, ringe: [ring], mass: 0, text: s.text, verletzt: !s.ok, nurText: true, ...(s.duenn ? { duenn: true as const } : {}), ...(s.dick ? { dick: true as const } : {}), ...(s.farbe ? { farbe: s.farbe } : {}) });
  }
  const nFlaechen = liste.length - nLinien;
  const beschriftet = new Set<string>();
  for (const { von, bis, o } of v.orte) {
    // the value once per Urteil (a Baumasse is about all Seiten of the building)
    liste.push({ key: `ort-${liste.length}-${o.seite}`, von: lege(von), bis: lege(bis), mass: 0, text: beschriftet.has(o.fokus) ? '' : o.text, gestrichelt: true, verletzt: !o.ok, ...(o.zustand ? { farbe: ZUSTAND_FARBE } : {}) });
    beschriftet.add(o.fokus);
  }
  return { liste, nLinien, nFlaechen, nOrte: liste.length - nLinien - nFlaechen, aufGelaende, aufNull };
}
